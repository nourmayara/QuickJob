import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { fail, idSchema, protectedRoute } from "@/lib/api";
import { publicReviews, publishedReviewWhere } from "@/lib/review-service";
export const GET = protectedRoute(["TRAVAILLEUR", "RECRUTEUR"], async (request, context, user) => {
  const recipient = idSchema.safeParse((await context.params).id), query = new URL(request.url).searchParams;
  const page = Number(query.get("page") || 1), applicationId = Number(query.get("applicationId")), missionId = Number(query.get("missionId"));
  if (!recipient.success || !Number.isSafeInteger(page) || page < 1) return fail(400, "Paramètres invalides");
  const allowed = user.role === "RECRUTEUR"
    ? Number.isSafeInteger(applicationId) && !!await prisma.application.findFirst({ where: { id: applicationId, workerId: recipient.data, mission: { recruiterId: user.id } }, select: { id: true } })
    : Number.isSafeInteger(missionId) && !!await prisma.mission.findFirst({ where: { id: missionId, recruiterId: recipient.data, status: { not: "MODERATED" } }, select: { id: true } });
  if (!allowed) return fail(404, "Réputation inaccessible");
  const [items, count] = await Promise.all([publicReviews(recipient.data, 10, (page - 1) * 10), prisma.review.count({ where: { recipientId: recipient.data, ...publishedReviewWhere } })]);
  return NextResponse.json({ items, count, page });
});
