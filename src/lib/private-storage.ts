import "server-only";
import { timingSafeEqual } from "node:crypto";

export type PrivateBucket = "contracts" | "signatures" | "attachments" | "avatars";
const limits: Record<PrivateBucket, number> = { contracts: 5_000_000, signatures: 250_000, attachments: 50_000_000, avatars: 5_000_000 };

function configuration() {
  const base = process.env.SUPABASE_URL?.replace(/\/$/, ""), key = process.env.SUPABASE_SECRET_KEY;
  if (!base || !key) return null;
  return { base, headers: { apikey: key, Authorization: `Bearer ${key}` } };
}
function safePath(path: string) {
  if (!path || path.startsWith("/") || path.includes("..") || !/^[a-zA-Z0-9/_-]+(?:\.[a-zA-Z0-9]+)?$/.test(path)) throw new Error("STORAGE_PATH");
  return path.split("/").map(encodeURIComponent).join("/");
}
function equal(a: Uint8Array, b: Uint8Array) { return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b)); }

export function privateStorageConfigured() { return configuration() !== null; }
export async function downloadPrivate(bucket: PrivateBucket, path: string) {
  const config = configuration(); if (!config) throw new Error("STORAGE_NOT_CONFIGURED");
  const response = await fetch(`${config.base}/storage/v1/object/authenticated/${bucket}/${safePath(path)}`, { headers: config.headers, cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`STORAGE_DOWNLOAD_${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > limits[bucket]) throw new Error("STORAGE_SIZE");
  return bytes;
}
export async function uploadPrivateImmutable(bucket: PrivateBucket, path: string, bytes: Uint8Array, contentType: string) {
  const config = configuration(); if (!config) throw new Error("STORAGE_NOT_CONFIGURED");
  if (!bytes.length || bytes.length > limits[bucket]) throw new Error("STORAGE_SIZE");
  const response = await fetch(`${config.base}/storage/v1/object/${bucket}/${safePath(path)}`, { method: "POST", headers: { ...config.headers, "Content-Type": contentType, "x-upsert": "false", "Cache-Control": "no-store" }, body: Buffer.from(bytes) });
  if (response.ok) return { created: true };
  if (response.status === 400 || response.status === 409) {
    const existing = await downloadPrivate(bucket, path);
    if (existing && equal(existing, bytes)) return { created: false };
  }
  throw new Error(`STORAGE_UPLOAD_${response.status}`);
}
export async function removePrivate(bucket: PrivateBucket, path: string) {
  const config = configuration(); if (!config) return;
  const response = await fetch(`${config.base}/storage/v1/object/${bucket}/${safePath(path)}`, { method: "DELETE", headers: config.headers });
  if (!response.ok && response.status !== 404) throw new Error(`STORAGE_DELETE_${response.status}`);
}
