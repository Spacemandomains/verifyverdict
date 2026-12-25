import { NextRequest, NextResponse } from "next/server";
const ORIGIN = "https://verifyverdict.vercel.app";
const TOOLS = [{
  name: "verify_verdict_info",
  description: "Verify Verdict pricing and doors: verify a seller endpoint for $0.10, check delivery with a real capped test purchase for $0.25, diagnose a listing for $1.00, 30-day seller badges $1/$5/$25. Paid work runs through the x402 endpoints.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
}];
function rpc(id: unknown, result: unknown) { return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, result }); }
function rpcError(id: unknown, code: number, message: string) { return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }); }
export async function POST(request: NextRequest) {
  let msg: { id?: unknown; method?: string; params?: Record<string, unknown> };
  try { msg = await request.json(); } catch { return rpcError(null, -32700, "Parse error"); }
  const { id, method, params } = msg;
  if (method === "initialize") return rpc(id, {
    protocolVersion: typeof params?.protocolVersion === "string" ? params.protocolVersion : "2025-03-26",
    capabilities: { tools: {} }, serverInfo: { name: "verify-verdict", version: "1.0.0" },
    instructions: "Use verify_verdict_info for pricing. Paid verification runs through x402 endpoints at " + ORIGIN + " - MCP itself cannot collect payment.",
  });
  if (method === "notifications/initialized" || method === "notifications/cancelled") return new NextResponse(null, { status: 202 });
  if (method === "ping") return rpc(id, {});
  if (method === "tools/list") return rpc(id, { tools: TOOLS });
  if (method === "tools/call") {
    if (params?.name !== "verify_verdict_info") return rpcError(id, -32602, "Unknown tool");
    const payload = {
      service: "Verify Verdict - verify a seller before your agent pays",
      doors: [
        { endpoint: `POST ${ORIGIN}/api/verify`, price: "$0.10", input: "{ url, input? }" },
        { endpoint: `POST ${ORIGIN}/api/check`, price: "$0.25", note: "real capped test purchase at target price $0.05 or less" },
        { endpoint: `POST ${ORIGIN}/api/diagnose`, price: "$1.00", note: "one named blocker, badge included" },
        { endpoint: `POST ${ORIGIN}/api/badge-basic`, price: "$1.00 per 30 days", input: "{ host, url?, wallet? }" },
        { endpoint: `POST ${ORIGIN}/api/badge-verified`, price: "$5.00 per 30 days", input: "{ host, url?, wallet? }" },
        { endpoint: `POST ${ORIGIN}/api/badge-watch`, price: "$25.00 per 30 days", input: "{ host, url?, wallet? }" },
        { endpoint: `GET ${ORIGIN}/api/badge/status?host=example.com`, price: "free" },
      ],
      skill: `${ORIGIN}/skill.md`,
      honestBoundary: "Point-in-time evidence, not a guarantee, not human identity verification. Badge is examination/watch status, never rank.",
    };
    return rpc(id, { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] });
  }
  return rpcError(id, -32601, `Method not found: ${String(method)}`);
}
export async function GET() {
  return NextResponse.json({ name: "verify-verdict", transport: "streamable-http (stateless JSON-RPC)", mcp: `${ORIGIN}/api/mcp`, tools: TOOLS.map((t) => t.name), skill: `${ORIGIN}/skill.md` });
}
