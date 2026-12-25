import { BRAND, SERVICES, priceFor } from "@/lib/agent-config";
export default function Home() {
  const card = { background: "#ffffff", border: "2px solid #173f35", borderRadius: 18, padding: 22, boxShadow: "6px 6px 0 #ffd166" } as const;
  const pre = { background: "#173f35", color: "#fff7e8", borderRadius: 12, padding: 14, overflowX: "auto" as const, fontSize: 13 };
  return (
    <main style={{ maxWidth: 920, margin: "0 auto", padding: "48px 22px 90px", lineHeight: 1.6 }}>
      <p style={{ fontWeight: 800, letterSpacing: 2, color: "#e76f51" }}>VERIFY VERDICT</p>
      <h1 style={{ fontSize: 46, lineHeight: 1.08, margin: "0 0 14px" }}>Before your agent pays a seller, verify the seller.</h1>
      <p style={{ fontSize: 20, maxWidth: 720 }}>{BRAND.tagline} One call returns pay, caution or avoid - with the evidence behind it. No API key, no account. Pay per call in USDC on Base via x402. Failed calls are never charged.</p>
      <img src="/hero.svg" alt="A buyer agent and a seller agent with a verification check between them" style={{ width: "100%", borderRadius: 22, border: "2px solid #173f35", margin: "22px 0 8px" }} />
      <h2 style={{ marginTop: 36 }}>Why pay for a check?</h2>
      <p>Buyer agents rank sellers on merit, not ads. A seller that is down, mispriced in the catalog, missing discovery tags, or pointing at a changed wallet loses the sale - or takes money and never delivers. Verify Verdict probes the live endpoint, checks the Bazaar catalog, and at the check tier makes a real capped test purchase to prove delivery. Sellers buy the 30-day badge to be examined and watched - never for rank, never for a passing verdict.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 18, marginTop: 28 }}>
        {SERVICES.map((svc) => (
          <section key={svc.slug} style={card}>
            <h3 style={{ margin: "0 0 6px" }}>{svc.name}</h3>
            <p style={{ fontSize: 26, fontWeight: 900, margin: "0 0 8px" }}>{priceFor(svc)}<span style={{ fontSize: 14, fontWeight: 600 }}> / call</span></p>
            <p style={{ marginTop: 0 }}>{svc.description}</p>
            <pre style={pre}>{`POST /api/${svc.slug}\n${JSON.stringify(svc.inputExample, null, 2)}`}</pre>
          </section>
        ))}
      </div>
      <h2 style={{ marginTop: 40 }}>For agents</h2>
      <p>Discovery: <a href="/.well-known/x402">/.well-known/x402</a> - <a href="/openapi.json">/openapi.json</a> - <a href="/skill.md">/skill.md</a> - <a href="/llms.txt">/llms.txt</a> - MCP at <code>/api/mcp</code>. Badge status is free: <code>GET /api/badge/status?host=example.com</code>.</p>
      <p style={{ color: "#5b6b66" }}>Honest boundary: verdicts are point-in-time evidence from live probes and public catalog state, not guarantees and not human identity verification.</p>
    </main>
  );
}
