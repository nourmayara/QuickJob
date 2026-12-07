import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import env from "@next/env";
env.loadEnvConfig(process.cwd());
const base = process.env.SUPABASE_URL?.replace(/\/$/, ""), key = process.env.SUPABASE_SECRET_KEY;
assert.ok(base && key, "configuration Supabase serveur requise");
const headers = { apikey: key, Authorization: `Bearer ${key}` }, stamp = randomUUID();
const fixtures = [
  ["contracts", `${stamp}/fixture.pdf`, "application/pdf", Buffer.from("%PDF-1.4\n% fictive\n")],
  ["signatures", `${stamp}/fixture.png`, "image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ["attachments", `${stamp}/fixture.png`, "image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ["avatars", `${stamp}/fixture.webp`, "image/webp", Buffer.from("RIFF0000WEBP")],
];
const remaining = new Set(fixtures.map(([bucket, path]) => `${bucket}/${path}`));
try {
  for (const [bucket, path, type, bytes] of fixtures) {
    const object = `${base}/storage/v1/object/${bucket}/${path}`;
    const upload = await fetch(object, { method: "POST", headers: { ...headers, "Content-Type": type, "x-upsert": "false" }, body: bytes });
    assert.ok(upload.ok, `${bucket}: upload ${upload.status}`);
    const authenticated = await fetch(`${base}/storage/v1/object/authenticated/${bucket}/${path}`, { headers });
    assert.ok(authenticated.ok, `${bucket}: download ${authenticated.status}`);
    const downloaded = Buffer.from(await authenticated.arrayBuffer());
    assert.equal(createHash("sha256").update(downloaded).digest("hex"), createHash("sha256").update(bytes).digest("hex"), `${bucket}: hash`);
    const anonymous = await fetch(`${base}/storage/v1/object/public/${bucket}/${path}`);
    assert.ok(!anonymous.ok, `${bucket}: bucket privé accessible anonymement`);
    const removal = await fetch(object, { method: "DELETE", headers });
    assert.ok(removal.ok, `${bucket}: suppression ${removal.status}`);
    remaining.delete(`${bucket}/${path}`);
    const missing = await fetch(`${base}/storage/v1/object/authenticated/${bucket}/${path}`, { headers });
    const missingBody = await missing.json().catch(() => null);
    assert.ok(
      missing.status === 404 || (missing.status === 400 && String(missingBody?.statusCode) === "404" && missingBody?.error === "not_found" && missingBody?.message === "Object not found"),
      `${bucket}: objet encore accessible après suppression (${missing.status})`,
    );
  }
  console.log("Supabase Storage: 4 buckets privés, upload/download, octets-hash, refus anonyme et suppression validés.");
} finally {
  for (const [bucket, path] of fixtures) if (remaining.has(`${bucket}/${path}`)) await fetch(`${base}/storage/v1/object/${bucket}/${path}`, { method: "DELETE", headers }).catch(() => undefined);
}
