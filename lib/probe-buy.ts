// Real capped test purchase for /api/check and /api/diagnose.
// Hard cap $0.05, exact USDC on Base only, one purchase, no retries.
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, http, erc20Abi } from "viem";
import { base } from "viem/chains";
import { x402Client, x402HTTPClient } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { USDC_BASE, PROBE_CAP_USD, type ProbeResult } from "./verify";

export interface TestPurchase {
  attempted: boolean; delivered: boolean | null; depth: "test_purchase" | "quote_only";
  paidUsd: number | null; status: number | null; failingStep: string | null;
  reason: string; settlementTx: string | null; bodyPreview: string | null;
}

export async function testPurchase(
  url: URL, probe: ProbeResult, callerInput: Record<string, unknown>,
): Promise<TestPurchase> {
  const quoteOnly = (reason: string): TestPurchase => ({
    attempted: false, delivered: null, depth: "quote_only", paidUsd: null,
    status: null, failingStep: null, reason, settlementTx: null, bodyPreview: null,
  });
  const opt = probe.option;
  if (!probe.live402 || !opt) return quoteOnly("target did not return a valid 402 challenge to buy from");
  if (!(opt.priceUsd > 0) || opt.priceUsd > PROBE_CAP_USD)
    return quoteOnly(`target price $${opt.priceUsd} is above the $${PROBE_CAP_USD} test-purchase cap`);
  const rawKey = process.env.PROBE_BUYER_PRIVATE_KEY;
  if (!rawKey || !rawKey.trim()) return quoteOnly("probe buyer wallet is not configured on this deployment");
  let key = rawKey.trim().replace(/^["']|["']$/g, "");
  if (!key.startsWith("0x")) key = `0x${key}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) return quoteOnly("probe buyer wallet is misconfigured");
  const signer = privateKeyToAccount(key as `0x${string}`);
  try {
    const client = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC_URL ?? "https://mainnet.base.org") });
    const balance = await client.readContract({
      address: USDC_BASE as `0x${string}`, abi: erc20Abi, functionName: "balanceOf", args: [signer.address],
    });
    if (balance < BigInt(opt.amountAtomic))
      return quoteOnly("probe buyer wallet balance cannot cover the target price");
  } catch { return quoteOnly("probe buyer balance check failed"); }

  const method = probe.declaredMethod === "GET" ? "GET" : "POST";
  const input = { ...(probe.exampleInput ?? {}), ...callerInput };
  const init = (headers: Record<string, string> = {}): RequestInit => ({
    method,
    headers: method === "POST" ? { "Content-Type": "application/json", ...headers } : headers,
    body: method === "POST" ? JSON.stringify(input) : undefined,
    signal: AbortSignal.timeout(45000),
  });
  try {
    const xClient = new x402Client();
    xClient.setSpendControls({ maxAmountPerPayment: `$${PROBE_CAP_USD.toFixed(2)}` });
    registerExactEvmScheme(xClient, { signer });
    const httpClient = new x402HTTPClient(xClient);
    const unpaid = await fetch(url.toString(), init());
    if (unpaid.status !== 402) {
      return { attempted: true, delivered: false, depth: "test_purchase", paidUsd: 0,
        status: unpaid.status, failingStep: "quote",
        reason: `target answered HTTP ${unpaid.status} instead of a 402 challenge on the buy attempt`,
        settlementTx: null, bodyPreview: null };
    }
    const paymentPayload = await httpClient.createPaymentPayload(
      httpClient.getPaymentRequiredResponse((n: string) => unpaid.headers.get(n), await unpaid.clone().json().catch(() => undefined)),
    );
    const paymentHeaders = httpClient.encodePaymentSignatureHeader(paymentPayload);
    const paid = await fetch(url.toString(), init(paymentHeaders));
    const text = await paid.text().catch(() => "");
    let settlementTx: string | null = null;
    try {
      const settle = httpClient.getPaymentSettleResponse((n: string) => paid.headers.get(n));
      settlementTx = (settle as { transaction?: string })?.transaction ?? null;
    } catch { /* settlement header absent */ }
    const delivered = paid.status >= 200 && paid.status < 300;
    return {
      attempted: true, delivered, depth: "test_purchase",
      paidUsd: delivered || settlementTx ? opt.priceUsd : 0,
      status: paid.status,
      failingStep: delivered ? null : "deliver",
      reason: delivered
        ? "real test purchase settled and the endpoint delivered a 2xx response"
        : `paid call returned HTTP ${paid.status}; delivery not proven`,
      settlementTx,
      bodyPreview: text.slice(0, 500) || null,
    };
  } catch (e) {
    return { attempted: true, delivered: false, depth: "test_purchase", paidUsd: 0,
      status: null, failingStep: "settle",
      reason: e instanceof Error ? `test purchase failed: ${e.message}` : "test purchase failed",
      settlementTx: null, bodyPreview: null };
  }
}
