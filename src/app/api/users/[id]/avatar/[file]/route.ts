import { protectedRoute, fail, idSchema } from "@/lib/api";
import prisma from "@/lib/prisma";
import { downloadPrivate } from "@/lib/private-storage";

export const GET = protectedRoute<{ id: string; file: string }>(["ADMIN", "RECRUTEUR", "TRAVAILLEUR"], async (_request, context) => {
  const { id: rawId, file } = await context.params, id = idSchema.safeParse(rawId);
  if (!id.success || !/^[a-f0-9]{64}\.(png|jpg|webp)$/.test(file)) return fail(404, "Avatar introuvable");
  const expected = `/api/users/${id.data}/avatar/${file}`;
  const user = await prisma.user.findFirst({ where: { id: id.data, avatarUrl: expected, suspended: false }, select: { id: true } });
  if (!user) return fail(404, "Avatar introuvable");
  const data = await downloadPrivate("avatars", `${id.data}/${file}`).catch(() => null);
  if (!data) return fail(404, "Avatar introuvable");
  const type = file.endsWith(".png") ? "image/png" : file.endsWith(".jpg") ? "image/jpeg" : "image/webp";
  return new Response(data, { headers: { "Content-Type": type, "Content-Length": String(data.byteLength), "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" } });
});
