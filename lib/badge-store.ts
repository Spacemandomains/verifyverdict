// Badge persistence in Vercel Blob: one JSON record per host.
// If BLOB_READ_WRITE_TOKEN is not configured, badge writes FAIL (502,
// never charged) rather than pretending a badge was recorded.
import { put, list } from "@vercel/blob";

export type BadgeTier = "basic" | "verified" | "watch";
export interface BadgeRecord {
  host: string; tier: BadgeTier; wallet: string | null;
  issuedAt: string; expiresAt: string; renewals: number;
  examination: Record<string, unknown>;
  watch: { lastProbeAt: string; lastPriceUsd: number | null; lastPayTo: string | null; changes: string[] } | null;
}

export function badgeStoreConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}
function pathFor(host: string): string {
  return `badges/${host.toLowerCase().replace(/[^a-z0-9.-]/g, "_")}.json`;
}
export async function readBadge(host: string): Promise<BadgeRecord | null> {
  if (!badgeStoreConfigured()) return null;
  const { blobs } = await list({ prefix: pathFor(host), limit: 1 });
  const blob = blobs.find((b) => b.pathname === pathFor(host));
  if (!blob) return null;
  const res = await fetch(`${blob.url}?v=${Date.now()}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  return (await res.json()) as BadgeRecord;
}
export async function writeBadge(record: BadgeRecord): Promise<void> {
  if (!badgeStoreConfigured()) throw new Error("badge persistence is not configured on this deployment");
  await put(pathFor(record.host), JSON.stringify(record, null, 2), {
    access: "public", addRandomSuffix: false, allowOverwrite: true,
    contentType: "application/json", cacheControlMaxAge: 0,
  });
}
export function badgeActive(record: BadgeRecord | null): boolean {
  return Boolean(record && new Date(record.expiresAt).getTime() > Date.now());
}
