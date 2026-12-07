import "server-only";
import { createHash } from "node:crypto";
import { uploadPrivateImmutable } from "./private-storage";

const pattern = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
export async function archiveProfileAvatar(userId: number, value: string) {
  const match = pattern.exec(value);
  if (!match) return value;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > 262_144) throw new Error("AVATAR_SIZE");
  const mime = `image/${match[1]}`, extension = match[1] === "jpeg" ? "jpg" : match[1];
  const valid = match[1] === "png" ? bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    : match[1] === "jpeg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  if (!valid) throw new Error("AVATAR_TYPE");
  const hash = createHash("sha256").update(bytes).digest("hex"), path = `${userId}/${hash}.${extension}`;
  await uploadPrivateImmutable("avatars", path, bytes, mime);
  return `/api/users/${userId}/avatar/${hash}.${extension}`;
}
