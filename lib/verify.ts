// Deterministic seller-endpoint verification engine. No LLM, no guessing:
// every score point comes from an observed fact in the evidence block.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const BASE_MAINNET = "eip155:8453";
export const SHELF_MEDIAN_USD = 0.006;
export const PROBE_CAP_USD = 0.05;

function isPrivateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const l = ip.toLowerCase();
    return l === "::1" || l.startsWith("fe80") || l.startsWith("fc") || l.startsWith("fd");
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4) return true;
  const [a, b] = p;
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 169 && b === 254) || a >= 224;
}

/** SSRF guard: public HTTPS only, no IP literals to private space, DNS checked. */
export async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("url is not a valid URL"); }
  if (url.protocol !== "https:") throw new Error("url must be public HTTPS");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal"))
    throw new Error("url host is not public");
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("url host is a private IP");
  } else {
    try {
      const records = await lookup(host, { all: true });
      if (!records.length || records.some((r) => isPrivateIp(r.address)))
        throw new Error("url host resolves to a non-public address");
    } catch (e) {
      if (e instanceof Error && e.message.includes("non-public")) throw e;
      throw new Error("url host could not be resolved");
    }
  }
  return url;
}

export interface ChallengeOption {
  payTo: string; amountAtomic: string; priceUsd: number;
  network: string; asset: string; scheme: string;
}
export interface ProbeResult {
  target: string; host: string; method: string; httpStatus: number;
  live402: boolean; option: ChallengeOption | null;
  serviceName: string | null; tags: string[]; description: string | null;
  exampleInput: Record<string, unknown> | null; declaredMethod: string | null;
  latencyMs: number; error: string | null;
}

function parseChallenge(res: Response, bodyText: string): Record<string, unknown> | null {
  const header = res.headers.get("payment-required");
  if (header) {
    try { return JSON.parse(Buffer.from(header, "base64").toString("utf8")); } catch { /* fall through */ }
  }
  try { const j = JSON.parse(bodyText); return j && typeof j === "object" ? j : null; } catch { return null; }
}

async function probeOnce(url: URL, method: "POST" | "GET", input: Record<string, unknown>): Promise<ProbeResult> {
  const started = Date.now();
  const base: ProbeResult = {
    target: url.toString(), host: url.hostname, method, httpStatus: 0, live402: false,
    option: null, serviceName: null, tags: [], description: null,
    exampleInput: null, declaredMethod: null, latencyMs: 0, error: null,
  };
  try {
    const res = await fetch(url.toString(), {
      method,
      headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: method === "POST" ? JSON.stringify(input) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    base.httpStatus = res.status;
    base.latencyMs = Date.now() - started;
    const text = await res.text().catch(() => "");
    if (res.status !== 402) { base.error = `endpoint returned HTTP ${res.status}, not an x402 402 challenge`; return base; }
    const challenge = parseChallenge(res, text);
    if (!challenge) { base.error = "402 response carried no parseable payment challenge"; return base; }
    base.live402 = true;
    const resource = (challenge.resource ?? {}) as Record<string, unknown>;
    base.serviceName = typeof resource.serviceName === "string" ? resource.serviceName : null;
    base.tags = Array.isArray(resource.tags) ? resource.tags.filter((t): t is string => typeof t === "string") : [];
    base.description = typeof resource.description === "string" ? resource.description : null;
    const ext = ((challenge.extensions as Record<string, unknown>)?.bazaar ?? {}) as Record<string, unknown>;
    const info = (ext.info ?? {}) as Record<string, unknown>;
    const extInput = (info.input ?? {}) as Record<string, unknown>;
    if (extInput.body && typeof extInput.body === "object" && !Array.isArray(extInput.body))
      base.exampleInput = extInput.body as Record<string, unknown>;
    if (typeof extInput.method === "string") base.declaredMethod = extInput.method.toUpperCase();
    const accepts = Array.isArray(challenge.accepts) ? challenge.accepts as Record<string, unknown>[] : [];
    const opt = accepts.find((a) => a.network === BASE_MAINNET) ?? accepts[0];
    if (opt) {
      const amountRaw = String(opt.amount ?? opt.maxAmountRequired ?? "");
      base.option = {
        payTo: String(opt.payTo ?? ""),
        amountAtomic: amountRaw,
        priceUsd: /^\d+$/.test(amountRaw) ? Number(BigInt(amountRaw)) / 1_000_000 : NaN,
        network: String(opt.network ?? ""),
        asset: String(opt.asset ?? ""),
        scheme: String(opt.scheme ?? ""),
      };
    }
    return base;
  } catch (e) {
    base.latencyMs = Date.now() - started;
    base.error = e instanceof Error ? `probe failed: ${e.message}` : "probe failed";
    return base;
  }
}

export async function probeTarget(url: URL, input: Record<string, unknown>): Promise<ProbeResult> {
  const post = await probeOnce(url, "POST", input);
  if (post.live402 || post.httpStatus === 402) return post;
  if (post.httpStatus === 405 || post.httpStatus === 404) {
    const get = await probeOnce(url, "GET", {});
    if (get.live402) return get;
  }
  return post;
}

export interface CatalogResult {
  indexed: boolean; catalogPriceUsd: number | null; catalogPayTo: string | null;
  catalogServiceName: string | null; matchedResource: string | null; checkedAt: string;
}

/** CDP Bazaar discovery search for this exact resource. */
export async function catalogCheck(url: URL): Promise<CatalogResult> {
  const out: CatalogResult = {
    indexed: false, catalogPriceUsd: null, catalogPayTo: null,
    catalogServiceName: null, matchedResource: null, checkedAt: new Date().toISOString(),
  };
  try {
    const q = new URLSearchParams({ query: url.hostname, limit: "20" });
    const res = await fetch(`https://api.cdp.coinbase.com/platform/v2/x402/discovery/search?${q}`, {
      headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return out;
    const data = await res.json() as { resources?: Record<string, unknown>[] };
    const target = url.toString().replace(/\/$/, "");
    for (const item of data.resources ?? []) {
      const resource = String(item.resource ?? "").replace(/\/$/, "");
      if (resource !== target) continue;
      out.indexed = true;
      out.matchedResource = resource;
      const accepts = Array.isArray(item.accepts) ? item.accepts as Record<string, unknown>[] : [];
      const opt = accepts.find((a) => a.network === BASE_MAINNET) ?? accepts[0];
      if (opt) {
        const amt = String(opt.amount ?? "");
        out.catalogPriceUsd = /^\d+$/.test(amt) ? Number(BigInt(amt)) / 1_000_000 : null;
        out.catalogPayTo = String(opt.payTo ?? "") || null;
      }
      const ext = ((item.extensions as Record<string, unknown>)?.bazaar ?? {}) as Record<string, unknown>;
      out.catalogServiceName = typeof ext.serviceName === "string" ? ext.serviceName : null;
      break;
    }
  } catch { /* catalog check is evidence, not a hard failure */ }
  return out;
}

export type DiscoverySource = "request_body" | "well_known_x402" | "bazaar_catalog" | "llms_txt" | "skill_md" | "none";
export interface DiscoveredEndpoint { url: URL; source: DiscoverySource; note: string | null; candidatesConsidered: number }

async function fetchText(url: string, timeoutMs = 10000): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: { Accept: "application/json, text/plain, */*" }, redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return (await res.text()).slice(0, 200_000);
  } catch { return null; }
}

function sameHostUrls(raw: unknown[], host: string): URL[] {
  const out: URL[] = []; const seen = new Set<string>();
  for (const item of raw) {
    const s = typeof item === "string" ? item
      : item && typeof item === "object" ? String((item as Record<string, unknown>).url ?? (item as Record<string, unknown>).resource ?? "") : "";
    if (!s) continue;
    try {
      const u = new URL(s, `https://${host}/`);
      if (u.protocol !== "https:" || u.hostname.toLowerCase() !== host) continue;
      const key = u.toString().replace(/\/$/, "");
      if (seen.has(key)) continue;
      seen.add(key); out.push(u);
    } catch { /* skip unparseable candidate */ }
  }
  return out;
}

/** Probe up to `cap` candidates unpaid; return cheapest live-402, else first. */
async function pickCandidate(candidates: URL[], source: DiscoverySource, note: string | null): Promise<DiscoveredEndpoint | null> {
  if (!candidates.length) return null;
  let best: { url: URL; price: number } | null = null;
  for (const url of candidates.slice(0, 5)) {
    try { await assertPublicHttpsUrl(url.toString()); } catch { continue; }
    const probe = await probeTarget(url, {});
    if (probe.live402 && probe.option && Number.isFinite(probe.option.priceUsd)) {
      if (!best || probe.option.priceUsd < best.price) best = { url, price: probe.option.priceUsd };
    }
  }
  return { url: best?.url ?? candidates[0], source, note, candidatesConsidered: candidates.length };
}

/**
 * Find a real x402 endpoint to examine for a badge host, in order:
 * request body url/endpoint, /.well-known/x402 manifest, Bazaar catalog
 * resources for the host, then llms.txt / skill.md endpoint mentions.
 * The homepage itself is never treated as the examined endpoint.
 */
export async function discoverHostEndpoint(host: string, bodyUrl: string | null): Promise<DiscoveredEndpoint> {
  let mismatchNote: string | null = null;
  if (bodyUrl) {
    try {
      const u = await assertPublicHttpsUrl(bodyUrl);
      if (u.hostname.toLowerCase() === host)
        return { url: u, source: "request_body", note: null, candidatesConsidered: 1 };
      mismatchNote = `request body endpoint host ${u.hostname} does not match badge host ${host}; ignored`;
    } catch (e) {
      mismatchNote = `request body endpoint rejected: ${e instanceof Error ? e.message : "invalid"}`;
    }
  }
  const manifestText = await fetchText(`https://${host}/.well-known/x402`);
  if (manifestText) {
    try {
      const j = JSON.parse(manifestText) as Record<string, unknown>;
      const raw = [...(Array.isArray(j.resources) ? j.resources : []), ...(Array.isArray(j.endpoints) ? j.endpoints : [])];
      const picked = await pickCandidate(sameHostUrls(raw, host), "well_known_x402", mismatchNote);
      if (picked) return picked;
    } catch { /* manifest not JSON; fall through */ }
  }
  try {
    const q = new URLSearchParams({ query: host, limit: "50" });
    const res = await fetch(`https://api.cdp.coinbase.com/platform/v2/x402/discovery/search?${q}`, {
      headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const data = await res.json() as { resources?: Record<string, unknown>[] };
      const rows = (data.resources ?? []).map((item) => {
        const accepts = Array.isArray(item.accepts) ? item.accepts as Record<string, unknown>[] : [];
        const opt = accepts.find((a) => a.network === BASE_MAINNET) ?? accepts[0];
        const amt = String(opt?.amount ?? "");
        return { resource: String(item.resource ?? ""), price: /^\d+$/.test(amt) ? Number(BigInt(amt)) / 1_000_000 : Infinity };
      }).filter((r) => r.resource).sort((a, b) => a.price - b.price);
      const picked = await pickCandidate(sameHostUrls(rows.map((r) => r.resource), host), "bazaar_catalog", mismatchNote);
      if (picked) return picked;
    }
  } catch { /* catalog discovery is best-effort */ }
  for (const [path, source] of [["llms.txt", "llms_txt"], ["skill.md", "skill_md"]] as const) {
    const text = await fetchText(`https://${host}/${path}`);
    if (!text) continue;
    const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const found = [...text.matchAll(new RegExp(`https://${escaped}/[^\\s)"'<>\\]]+`, "g"))].map((m) => m[0].replace(/[.,;]+$/, ""));
    const apiFirst = found.filter((u) => u.includes("/api/"));
    const picked = await pickCandidate(sameHostUrls(apiFirst.length ? apiFirst : found, host), source, mismatchNote);
    if (picked) return picked;
  }
  return { url: new URL(`https://${host}/`), source: "none", note: mismatchNote, candidatesConsidered: 0 };
}

export interface Verdict {
  verdict: "pay" | "caution" | "avoid"; score: number; reasons: string[];
  evidence: Record<string, unknown>; limitations: string[];
}

export function scoreVerdict(probe: ProbeResult, catalog: CatalogResult): Verdict {
  let score = 0; const reasons: string[] = [];
  if (probe.live402) { score += 30; reasons.push("endpoint is live and returns a valid x402 402 challenge"); }
  else reasons.push(probe.error ?? "endpoint did not return an x402 402 challenge");
  const opt = probe.option;
  if (opt && opt.network === BASE_MAINNET && opt.asset.toLowerCase() === USDC_BASE.toLowerCase() && opt.scheme === "exact") {
    score += 20; reasons.push("accepts exact USDC on Base mainnet");
  } else if (opt) reasons.push(`payment option is ${opt.network}/${opt.scheme}, not exact USDC on Base mainnet`);
  if (opt && /^0x[0-9a-fA-F]{40}$/.test(opt.payTo) && !/^0x0{40}$/.test(opt.payTo)) {
    score += 10; reasons.push("payTo is a valid non-zero wallet");
  } else if (opt) reasons.push("payTo wallet is missing or invalid");
  if (catalog.indexed) { score += 20; reasons.push("indexed in the Coinbase Bazaar catalog"); }
  else reasons.push("not found in the Coinbase Bazaar catalog for this exact resource");
  if (catalog.indexed && opt && catalog.catalogPriceUsd !== null) {
    if (Math.abs(catalog.catalogPriceUsd - opt.priceUsd) < 0.0000005) { score += 10; reasons.push("live price matches catalog price"); }
    else reasons.push(`live price $${opt.priceUsd} differs from catalog price $${catalog.catalogPriceUsd}`);
  }
  if (probe.serviceName && probe.tags.length) { score += 10; reasons.push("declares serviceName and search tags for discovery"); }
  else reasons.push("missing serviceName or search tags in its discovery declaration");
  const verdict = score >= 80 ? "pay" : score >= 50 ? "caution" : "avoid";
  return {
    verdict, score, reasons,
    evidence: {
      target: probe.target, host: probe.host, probedAt: new Date().toISOString(),
      method: probe.method, httpStatus: probe.httpStatus, latencyMs: probe.latencyMs,
      live402: probe.live402,
      priceUsd: opt ? opt.priceUsd : null, payTo: opt ? opt.payTo : null,
      network: opt ? opt.network : null, asset: opt ? opt.asset : null,
      serviceName: probe.serviceName, tags: probe.tags,
      catalogIndexed: catalog.indexed, catalogPriceUsd: catalog.catalogPriceUsd,
      catalogPayTo: catalog.catalogPayTo,
      priceMatchesCatalog: catalog.indexed && opt && catalog.catalogPriceUsd !== null
        ? Math.abs(catalog.catalogPriceUsd - opt.priceUsd) < 0.0000005 : null,
    },
    limitations: [
      "Evidence is a point-in-time probe plus public catalog state, not a guarantee of future delivery.",
      "Payer history and uptime history are not included in the verify tier.",
    ],
  };
}
