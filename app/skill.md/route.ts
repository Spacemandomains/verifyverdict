export async function GET() {
  const body = `# Verify Verdict - skill

Before your agent pays an x402 seller, verify the seller. Evidence, not reviews.

## Doors (USDC on Base via x402, no API key)
- POST https://verifyverdict.vercel.app/api/verify - $0.10
  Input { url, inputJson? }. Live 402 probe, price/payTo, Bazaar catalog
  presence and price match, schema/tags lint. Verdict pay/caution/avoid
  with score and evidence.
- POST https://verifyverdict.vercel.app/api/check - $0.25
  Verify plus a real capped test purchase when the target price is $0.05
  or less, proving delivery or naming the failing step. Above the cap:
  disclosed quote-only verdict.
- POST https://verifyverdict.vercel.app/api/diagnose - $1.00
  Check plus catalog/price/description diagnosis, one named primary
  blocker, 30-day basic badge included.
- POST /api/badge-basic $1, /api/badge-verified $5, /api/badge-watch $25
  30-day seller badge tiers. Input { host, url?, wallet? } - url names the endpoint to examine; otherwise discovered via /.well-known/x402, Bazaar, llms.txt. Pay to be examined
  and watched, never for rank or a passing verdict. Renew by paying again.
- GET /api/badge/status?host=example.com - free badge status check.
- MCP: https://verifyverdict.vercel.app/api/mcp (info tool; paid work
  runs through the x402 endpoints above).

## Example
POST /api/verify { "url": "https://planetweather.vercel.app/api/weather-0005", "inputJson": "{\"city\":\"Tokyo\"}" }
Unpaid call returns the 402 challenge; sign, retry, get the verdict.
Failed calls are never charged.

## Honest boundary
Point-in-time evidence from live probes and public catalog state.
Not a guarantee, not human identity verification.
`;
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
