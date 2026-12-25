export async function GET() {
  const body = `# Verify Verdict
> Before your agent pays a seller, verify the seller. Evidence, not reviews.

- Verify $0.10: POST https://verifyverdict.vercel.app/api/verify {url, input?}
- Check $0.25: POST https://verifyverdict.vercel.app/api/check - real capped test purchase at target price $0.05 or less
- Diagnose $1.00: POST https://verifyverdict.vercel.app/api/diagnose - one named blocker, badge included
- Badge 30 days: POST /api/badge-basic $1, /api/badge-verified $5, /api/badge-watch $25 {host}
- Free badge status: GET /api/badge/status?host=example.com
- Skill: https://verifyverdict.vercel.app/skill.md
- OpenAPI: https://verifyverdict.vercel.app/openapi.json
- Discovery: https://verifyverdict.vercel.app/.well-known/x402
- MCP: https://verifyverdict.vercel.app/api/mcp
Payment: x402, USDC on Base (eip155:8453), no API key. Failed calls never charged.
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
