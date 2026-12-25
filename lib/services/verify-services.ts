import { NextRequest, NextResponse } from "next/server";
import { readJson, fail } from "../x402";
import {
  assertPublicHttpsUrl, probeTarget, catalogCheck, scoreVerdict, discoverHostEndpoint,
  SHELF_MEDIAN_USD, PROBE_CAP_USD,
} from "../verify";
import { testPurchase } from "../probe-buy";
import {
  readBadge, writeBadge, badgeActive, badgeStoreConfigured, type BadgeTier,
} from "../badge-store";

async function parseTarget(request: NextRequest): Promise<{ error: NextResponse } | { url: URL; input: Record<string, unknown> }> {
  const parsed = await readJson(request);
  if ("error" in parsed) return { error: parsed.error };
  const rawUrl = parsed.body.url;
  if (typeof rawUrl !== "string" || !rawUrl.trim())
    return { error: NextResponse.json({ error: "Missing required field: url" }, { status: 400 }) };
  let input: Record<string, unknown> = {};
  if (parsed.body.input && typeof parsed.body.input === "object" && !Array.isArray(parsed.body.input))
    input = parsed.body.input as Record<string, unknown>;
  else if (typeof parsed.body.inputJson === "string" && parsed.body.inputJson.trim()) {
    try { const j = JSON.parse(parsed.body.inputJson); if (j && typeof j === "object" && !Array.isArray(j)) input = j; } catch { /* ignore bad inputJson */ }
  }
  try {
    const url = await assertPublicHttpsUrl(rawUrl.trim());
    return { url, input };
  } catch (e) {
    return { error: NextResponse.json({ error: e instanceof Error ? e.message : "invalid url" }, { status: 400 }) };
  }
}

async function runVerify(url: URL, input: Record<string, unknown>) {
  const probe = await probeTarget(url, input);
  const catalog = await catalogCheck(url);
  const verdict = scoreVerdict(probe, catalog);
  return { probe, catalog, verdict };
}

export async function verifyHandler(request: NextRequest): Promise<NextResponse> {
  const t = await parseTarget(request);
  if ("error" in t) return t.error;
  try {
    const { verdict } = await runVerify(t.url, t.input);
    return NextResponse.json({ service: "verify", priceUsd: 0.1, ...verdict });
  } catch (e) { return fail(e instanceof Error ? e.message : "verify failed"); }
}

export async function checkHandler(request: NextRequest): Promise<NextResponse> {
  const t = await parseTarget(request);
  if ("error" in t) return t.error;
  try {
    const { probe, verdict } = await runVerify(t.url, t.input);
    const purchase = await testPurchase(t.url, probe, t.input);
    let { score } = verdict;
    const reasons = [...verdict.reasons];
    if (purchase.delivered) { score = Math.min(100, score + 10); reasons.push("real test purchase delivered"); }
    if (purchase.attempted && purchase.delivered === false) { score = Math.max(0, score - 30); reasons.push(`test purchase failed at step: ${purchase.failingStep}`); }
    return NextResponse.json({
      service: "check", priceUsd: 0.25, depth: purchase.depth,
      verdict: score >= 80 ? "pay" : score >= 50 ? "caution" : "avoid",
      score, reasons, evidence: verdict.evidence,
      testPurchase: purchase, probeCapUsd: PROBE_CAP_USD,
      limitations: verdict.limitations,
    });
  } catch (e) { return fail(e instanceof Error ? e.message : "check failed"); }
}

export async function diagnoseHandler(request: NextRequest): Promise<NextResponse> {
  const t = await parseTarget(request);
  if ("error" in t) return t.error;
  try {
    const { probe, catalog, verdict } = await runVerify(t.url, t.input);
    const purchase = await testPurchase(t.url, probe, t.input);
    const price = probe.option?.priceUsd ?? null;
    const blockers: string[] = [];
    if (!probe.live402) blockers.push("endpoint_not_returning_402");
    if (!catalog.indexed) blockers.push("not_indexed_in_bazaar_catalog");
    if (catalog.indexed && verdict.evidence.priceMatchesCatalog === false) blockers.push("catalog_price_lag_live_price_differs");
    if (!probe.serviceName || !probe.tags.length) blockers.push("missing_servicename_or_tags");
    if (!probe.description || probe.description.length < 80) blockers.push("description_too_thin_to_rank");
    if (price !== null && price > SHELF_MEDIAN_USD * 10) blockers.push("price_far_above_shelf_median");
    if (purchase.attempted && purchase.delivered === false) blockers.push("paid_delivery_failed");
    const primaryBlocker = blockers[0] ?? "no_blocker_found_distribution_is_the_constraint";
    let badge: Record<string, unknown> | null = null;
    if (badgeStoreConfigured()) {
      try {
        badge = await issueBadge(probe.host, "basic", probe.option?.payTo ?? null, verdict.evidence);
      } catch { badge = { error: "badge issuance failed; diagnosis still delivered" }; }
    } else {
      badge = { error: "badge persistence not configured; badge not issued" };
    }
    return NextResponse.json({
      service: "diagnose", priceUsd: 1.0, depth: purchase.depth,
      verdict: verdict.verdict, score: verdict.score, reasons: verdict.reasons,
      evidence: verdict.evidence, testPurchase: purchase,
      shelfMedianUsd: SHELF_MEDIAN_USD,
      priceVsShelfMedian: price !== null ? Math.round((price / SHELF_MEDIAN_USD) * 10) / 10 : null,
      blockers, primaryBlocker, badge,
      limitations: verdict.limitations,
    });
  } catch (e) { return fail(e instanceof Error ? e.message : "diagnose failed"); }
}

async function issueBadge(host: string, tier: BadgeTier, wallet: string | null, examination: Record<string, unknown>) {
  const existing = await readBadge(host).catch(() => null);
  const now = new Date();
  const base = existing && badgeActive(existing) && existing.tier === tier
    ? new Date(existing.expiresAt) : now;
  const expires = new Date(base.getTime() + 30 * 24 * 3600 * 1000);
  const record = {
    host, tier, wallet,
    issuedAt: existing?.issuedAt ?? now.toISOString(),
    expiresAt: expires.toISOString(),
    renewals: (existing?.renewals ?? 0) + (existing ? 1 : 0),
    examination,
    watch: tier === "basic" ? null : {
      lastProbeAt: now.toISOString(),
      lastPriceUsd: typeof examination.priceUsd === "number" ? examination.priceUsd : null,
      lastPayTo: typeof examination.payTo === "string" ? examination.payTo : null,
      changes: existing?.watch?.changes ?? [],
    },
  };
  await writeBadge(record);
  return { ...record, active: true, days: 30, statusUrl: `/api/badge/status?host=${encodeURIComponent(host)}` };
}

export function badgeHandler(tier: BadgeTier, priceUsd: number) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const parsed = await readJson(request);
    if ("error" in parsed) return parsed.error;
    const rawHost = parsed.body.host;
    if (typeof rawHost !== "string" || !rawHost.trim())
      return NextResponse.json({ error: "Missing required field: host" }, { status: 400 });
    if (!badgeStoreConfigured())
      return fail("badge persistence is not configured on this deployment; you were not charged");
    try {
      const hostUrl = rawHost.includes("://") ? rawHost.trim() : `https://${rawHost.trim()}`;
      const hostParsed = await assertPublicHttpsUrl(hostUrl);
      const host = hostParsed.hostname.toLowerCase();
      const bodyEndpoint = typeof parsed.body.url === "string" && parsed.body.url.trim() ? parsed.body.url.trim()
        : typeof parsed.body.endpoint === "string" && parsed.body.endpoint.trim() ? parsed.body.endpoint.trim() : null;
      // Examine a real x402 endpoint for this host, never the homepage:
      // body url/endpoint, /.well-known/x402, Bazaar catalog, llms.txt/skill.md.
      const discovered = await discoverHostEndpoint(host, bodyEndpoint);
      let verdict: { verdict: string; score: number; reasons: string[]; evidence: Record<string, unknown> };
      let examinedPayTo: string | null = null;
      if (discovered.source === "none") {
        verdict = {
          verdict: "caution", score: 40,
          reasons: ["no_endpoint_discovered: no x402 endpoint found via request body, /.well-known/x402, Bazaar catalog, llms.txt, or skill.md; homepage response alone is not scored as a failure"],
          evidence: {
            target: null, host, probedAt: new Date().toISOString(), live402: false,
            priceUsd: null, payTo: null, network: null, asset: null,
            serviceName: null, tags: [], catalogIndexed: false, catalogPriceUsd: null,
            catalogPayTo: null, priceMatchesCatalog: null,
            examinedEndpoint: null, discoverySource: "none",
            discoveryNote: discovered.note, candidatesConsidered: 0,
          },
        };
      } else {
        const probe = await probeTarget(discovered.url, {});
        const catalog = await catalogCheck(discovered.url);
        const scored = scoreVerdict(probe, catalog);
        examinedPayTo = probe.option?.payTo ?? null;
        verdict = {
          ...scored,
          evidence: {
            ...scored.evidence,
            examinedEndpoint: discovered.url.toString(),
            discoverySource: discovered.source,
            discoveryNote: discovered.note,
            candidatesConsidered: discovered.candidatesConsidered,
          },
        };
      }
      const wallet = typeof parsed.body.wallet === "string" && parsed.body.wallet.trim()
        ? parsed.body.wallet.trim() : examinedPayTo;
      const badge = await issueBadge(host, tier, wallet, verdict.evidence);
      return NextResponse.json({
        service: `badge-${tier}`, priceUsd, badge,
        examinationVerdict: verdict.verdict, examinationScore: verdict.score,
        examinationReasons: verdict.reasons,
        note: "Badge records examination and watch status. It is not rank, not a passing verdict, and not a guarantee. Renew by paying again before expiry.",
      });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "badge issuance failed");
    }
  };
}

export async function badgeStatusHandler(request: NextRequest): Promise<NextResponse> {
  const host = request.nextUrl.searchParams.get("host");
  if (!host) return NextResponse.json({ error: "Missing query param: host" }, { status: 400 });
  const clean = host.replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
  if (!badgeStoreConfigured())
    return NextResponse.json({ host: clean, badge: null, active: false, persistence: "unavailable" });
  try {
    const record = await readBadge(clean);
    return NextResponse.json({
      host: clean, badge: record, active: badgeActive(record),
      note: "Free status check. Expired badges show active:false until renewed.",
    });
  } catch (e) {
    return NextResponse.json({ host: clean, badge: null, active: false, error: e instanceof Error ? e.message : "status failed" }, { status: 502 });
  }
}
