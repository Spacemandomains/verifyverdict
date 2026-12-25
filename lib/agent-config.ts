// Verify Verdict service catalog. Homepage, OpenAPI, and /.well-known/x402
// are generated from this list. Descriptions under 440 chars, ASCII only.
export interface ServiceDef {
  slug: string; name: string; serviceName: string; tags: string[];
  description: string; priceEnv: string; defaultPrice: string;
  inputExample: Record<string, unknown>;
  inputSchema: Record<string, { type: string; description: string }>;
  inputRequired: string[]; outputExample: Record<string, unknown>;
}
const targetInput = {
  inputExample: { url: "https://planetweather.vercel.app/api/weather-0005", inputJson: "{\"city\":\"Tokyo\"}" },
  inputSchema: {
    url: { type: "string", description: "Public HTTPS URL of the x402 seller endpoint to verify." },
    inputJson: { type: "string", description: "Optional example JSON input for the target endpoint, as a JSON string." },
  },
  inputRequired: ["url"],
};
const badgeInput = {
  inputExample: { host: "planetweather.vercel.app" },
  inputSchema: {
    host: { type: "string", description: "Seller host or endpoint URL for the badge." },
    wallet: { type: "string", description: "Optional seller payout wallet to record on the badge." },
  },
  inputRequired: ["host"],
};
export const SERVICES: ServiceDef[] = [
  { slug: "verify", name: "Verify Seller Endpoint", serviceName: "Verify Verdict Seller Check",
    tags: ["agent verification", "seller trust", "x402 verification", "endpoint trust score", "pre-pay check"],
    description: "Before your agent pays an x402 seller, verify it: live 402 probe, price and payTo parsed, Bazaar catalog presence and price match, schema and tags lint. Returns pay, caution or avoid with score and evidence. $0.10 USDC on Base, no API key. Failed calls never charged.",
    priceEnv: "PRICE_VERIFY", defaultPrice: "$0.10", ...targetInput,
    outputExample: { verdict: "pay", score: 100, target: "https://planetweather.vercel.app/api/weather-0005", evidence: { live402: true, priceUsd: 0.005, catalogIndexed: true } } },
  { slug: "check", name: "Check Seller Delivery", serviceName: "Verify Verdict Delivery Check",
    tags: ["agent verification", "test purchase", "seller delivery check", "x402 check", "proof of delivery"],
    description: "Verify an x402 seller plus a real capped test purchase (target price $0.05 or less) proving it delivers when paid, or the exact failing step named. Above the cap you get a disclosed quote-only verdict. $0.25 USDC on Base, no API key. Failed calls never charged.",
    priceEnv: "PRICE_CHECK", defaultPrice: "$0.25", ...targetInput,
    outputExample: { verdict: "pay", score: 100, depth: "test_purchase", testPurchase: { delivered: true, paidUsd: 0.005, status: 200 } } },
  { slug: "diagnose", name: "Diagnose Seller Listing", serviceName: "Verify Verdict Seller Diagnose",
    tags: ["agent verification", "seller diagnose", "listing audit", "why not selling", "x402 audit"],
    description: "Full seller diagnosis: delivery check, catalog presence, price versus the $0.006 verification shelf median, description and tags quality, and one named primary blocker. Includes a 30-day basic badge. $1.00 USDC on Base, no API key. Failed calls never charged.",
    priceEnv: "PRICE_DIAGNOSE", defaultPrice: "$1.00", ...targetInput,
    outputExample: { verdict: "caution", score: 70, primaryBlocker: "not_indexed_in_bazaar_catalog", badge: { tier: "basic", days: 30 } } },
  { slug: "badge-basic", name: "Badge Basic 30 Days", serviceName: "Verify Verdict Badge Basic",
    tags: ["verified badge", "seller badge", "agent verification", "30 day badge"],
    description: "30-day basic verified badge for an x402 seller host, recorded after an examination probe. Pay to be examined, never for rank or a passing verdict. Renew by paying again; badge expires if not renewed. Free status check. $1.00 USDC on Base, no API key.",
    priceEnv: "PRICE_BADGE_BASIC", defaultPrice: "$1.00", ...badgeInput,
    outputExample: { badge: { host: "planetweather.vercel.app", tier: "basic", active: true } } },
  { slug: "badge-verified", name: "Badge Verified 30 Days", serviceName: "Verify Verdict Badge Verified",
    tags: ["verified badge", "seller badge", "weekly re-probe", "agent verification", "30 day badge"],
    description: "30-day verified badge for an x402 seller host with weekly re-probe of the live 402, price and payTo. Pay to be examined and watched, never for rank or a passing verdict. Renew by paying again. Free status check. $5.00 USDC on Base, no API key.",
    priceEnv: "PRICE_BADGE_VERIFIED", defaultPrice: "$5.00", ...badgeInput,
    outputExample: { badge: { host: "planetweather.vercel.app", tier: "verified", active: true } } },
  { slug: "badge-watch", name: "Badge Watch 30 Days", serviceName: "Verify Verdict Badge Watch",
    tags: ["verified badge", "payTo watch", "price change alerts", "seller monitoring", "30 day badge"],
    description: "30-day watch badge for an x402 seller host: daily probe with payTo and price change detection recorded on the badge status. Pay to be watched, never for rank or a passing verdict. Renew by paying again. Free status check. $25.00 USDC on Base, no API key.",
    priceEnv: "PRICE_BADGE_WATCH", defaultPrice: "$25.00", ...badgeInput,
    outputExample: { badge: { host: "planetweather.vercel.app", tier: "watch", active: true } } },
];
export function getService(slug: string): ServiceDef {
  const svc = SERVICES.find((s) => s.slug === slug);
  if (!svc) throw new Error(`Unknown service slug in agent-config: ${slug}`);
  return svc;
}
export function priceFor(svc: ServiceDef): string { return process.env[svc.priceEnv] ?? svc.defaultPrice; }
export function serviceOrigin(): string {
  return (process.env.SERVICE_ORIGIN ?? "https://verifyverdict.vercel.app").replace(/\/$/, "");
}
export const BRAND = {
  name: process.env.SERVICE_NAME ?? "Verify Verdict",
  tagline: process.env.SERVICE_TAGLINE ?? "Before your agent pays a seller, verify the seller. Evidence, not reviews.",
};
