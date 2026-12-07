import "server-only";
import { Prisma, type PrismaClient } from "@prisma/client";
import prisma from "./prisma";
import { WorkerError } from "./worker-service";
import { participantApplication, type CommunicationActor } from "./communication-service";
import { hasValidatedCheckOut } from "./engagement-attendance";

export const reviewWindowMs = 14 * 24 * 60 * 60 * 1000;
export const publishedReviewWhere = { publishedAt: { not: null }, hiddenAt: null } satisfies Prisma.ReviewWhereInput;
type ReviewClient = PrismaClient | Prisma.TransactionClient;

function deadline(validatedAt: Date) {
  return new Date(validatedAt.getTime() + reviewWindowMs);
}

function reviewableEngagement(application: Awaited<ReturnType<typeof participantApplication>>) {
  const engagement = application.engagement;
  return application.status === "ACCEPTED" && application.mission.status === "COMPLETED" && !!engagement &&
    engagement.status !== "CANCELLED" && hasValidatedCheckOut(engagement);
}

async function notifyPublished(tx: ReviewClient, review: { id: number; recipientId: number; applicationId: number | null; missionId: number }, title: string) {
  await tx.notification.upsert({
    where: { userId_reviewId_kind: { userId: review.recipientId, reviewId: review.id, kind: "REVIEW_PUBLISHED" } },
    update: {},
    create: { userId: review.recipientId, reviewId: review.id, kind: "REVIEW_PUBLISHED", applicationId: review.applicationId, missionId: review.missionId, message: `Une nouvelle évaluation concernant « ${title} » est publiée.` },
  });
}

export async function reviewData(user: CommunicationActor, id: number, now = new Date()) {
  const application = await participantApplication(prisma, user, id);
  const recipientId = user.id === application.workerId ? application.mission.recruiterId : application.workerId;
  const target = user.id === application.workerId ? application.mission.recruiter : application.worker;
  const engagement = application.engagement;
  const eligible = reviewableEngagement(application);
  const closesAt = eligible && engagement?.validatedAt ? deadline(engagement.validatedAt) : null;
  const own = await prisma.review.findFirst({
    where: { applicationId: id, authorId: user.id },
    select: { id: true, authorId: true, recipientId: true, rating: true, comment: true, createdAt: true, updatedAt: true, publishedAt: true, publishDeadlineAt: true, hiddenAt: true },
  });
  const received = await prisma.review.findFirst({
    where: { applicationId: id, recipientId: user.id, ...publishedReviewWhere },
    select: { id: true, authorId: true, recipientId: true, rating: true, comment: true, createdAt: true, updatedAt: true, publishedAt: true, publishDeadlineAt: true, hiddenAt: true },
  });
  const aggregate = await prisma.review.aggregate({ where: { recipientId, ...publishedReviewWhere }, _avg: { rating: true }, _count: { rating: true } });
  return {
    recipientId, recipientName: `${target.firstName} ${target.name}`.trim(), average: aggregate._avg.rating, count: aggregate._count.rating,
    own, received, eligible, closesAt, canReview: eligible && !own && !!closesAt && now <= closesAt,
    canEdit: !!own && !own.publishedAt && !own.hiddenAt && !!closesAt && now <= closesAt,
    unavailableReason: !eligible ? "L’évaluation est disponible uniquement après un Check-in et un Check-out validés sur une mission terminée."
      : closesAt && now > closesAt && !own ? "Le délai de 14 jours pour déposer une évaluation est expiré."
      : null,
  };
}

export async function createReview(user: CommunicationActor, id: number, input: { rating: number; comment: string }, now = new Date()) {
  try {
    return await prisma.$transaction(async tx => {
    await tx.application.updateMany({ where: { id, ...(user.role === "TRAVAILLEUR" ? { workerId: user.id } : { mission: { recruiterId: user.id } }) }, data: { id } });
    const application = await participantApplication(tx, user, id);
    if (!reviewableEngagement(application) || !application.engagement?.validatedAt) throw new WorkerError(409, "La collaboration doit être terminée avec un Check-in et un Check-out validés");
    const publishDeadlineAt = deadline(application.engagement.validatedAt);
    if (now > publishDeadlineAt) throw new WorkerError(409, "Le délai de 14 jours pour évaluer cette collaboration est expiré");
    const recipientId = user.id === application.workerId ? application.mission.recruiterId : application.workerId;
    if (await tx.review.findFirst({ where: { applicationId: id, authorId: user.id }, select: { id: true } })) throw new WorkerError(409, "Vous avez déjà évalué ce participant pour cette collaboration");
    const created = await tx.review.create({ data: { ...input, applicationId: id, authorId: user.id, recipientId, missionId: application.mission.id, publishDeadlineAt }, select: { id: true, applicationId: true, missionId: true, authorId: true, recipientId: true, rating: true, comment: true, createdAt: true, updatedAt: true, publishedAt: true } });
    const reciprocal = await tx.review.findFirst({ where: { applicationId: id, authorId: recipientId, recipientId: user.id }, select: { id: true } });
    if (!reciprocal) return created;
    await tx.review.updateMany({ where: { applicationId: id, publishedAt: null }, data: { publishedAt: now } });
    const published = await tx.review.findMany({ where: { applicationId: id, publishedAt: { not: null } }, select: { id: true, recipientId: true, applicationId: true, missionId: true } });
    for (const review of published) await notifyPublished(tx, review, application.mission.title);
    return { ...created, publishedAt: now };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new WorkerError(409, "Vous avez déjà évalué ce participant pour cette collaboration");
    }
    throw error;
  }
}

export async function updateReview(user: CommunicationActor, id: number, input: { rating: number; comment: string }, now = new Date()) {
  return prisma.$transaction(async tx => {
    await tx.application.updateMany({ where: { id, ...(user.role === "TRAVAILLEUR" ? { workerId: user.id } : { mission: { recruiterId: user.id } }) }, data: { id } });
    await participantApplication(tx, user, id);
    const review = await tx.review.findFirst({ where: { applicationId: id, authorId: user.id }, select: { id: true, publishedAt: true, publishDeadlineAt: true, hiddenAt: true } });
    if (!review) throw new WorkerError(404, "Évaluation introuvable");
    if (review.publishedAt || review.hiddenAt) throw new WorkerError(409, "Une évaluation publiée ou modérée ne peut plus être modifiée");
    if (!review.publishDeadlineAt || now > review.publishDeadlineAt) throw new WorkerError(409, "Le délai de modification est expiré");
    return tx.review.update({ where: { id: review.id }, data: input, select: { id: true, rating: true, comment: true, updatedAt: true, publishedAt: true } });
  });
}

export async function publishDueReviews(client: ReviewClient = prisma, now = new Date()) {
  const due = await client.review.findMany({ where: { publishedAt: null, hiddenAt: null, publishDeadlineAt: { lte: now } }, select: { id: true, recipientId: true, applicationId: true, missionId: true, mission: { select: { title: true } } } });
  let published = 0;
  for (const review of due) {
    const changed = await client.review.updateMany({ where: { id: review.id, publishedAt: null, hiddenAt: null }, data: { publishedAt: now } });
    if (!changed.count) continue;
    await notifyPublished(client, review, review.mission.title);
    published++;
  }
  return published;
}

export async function inviteEligibleReviews(client: ReviewClient = prisma, now = new Date()) {
  const engagements = await client.engagement.findMany({ where: { reviewInvitedAt: null, validatedAt: { gt: new Date(now.getTime() - reviewWindowMs), lte: now }, application: { status: "ACCEPTED", mission: { status: "COMPLETED" } } }, select: { id: true, checkedInAt: true, checkedOutAt: true, completedAt: true, validatedAt: true, application: { select: { id: true, workerId: true, missionId: true, mission: { select: { title: true, recruiterId: true } } } } } });
  let invited = 0;
  for (const engagement of engagements) {
    if (!hasValidatedCheckOut(engagement)) continue;
    const changed = await client.engagement.updateMany({ where: { id: engagement.id, reviewInvitedAt: null }, data: { reviewInvitedAt: now } });
    if (!changed.count) continue;
    const { application } = engagement;
    await client.notification.createMany({ data: [application.workerId, application.mission.recruiterId].map(userId => ({ userId, kind: "REVIEW_INVITE", applicationId: application.id, missionId: application.missionId, message: `La collaboration « ${application.mission.title} » est terminée. Vous avez 14 jours après sa validation pour déposer votre évaluation.` })) });
    invited += 2;
  }
  return invited;
}

export async function reviewMaintenance(client: ReviewClient = prisma, now = new Date()) {
  const [published, invited] = await Promise.all([publishDueReviews(client, now), inviteEligibleReviews(client, now)]);
  return { published, invited };
}

export async function reputationForUsers(userIds: number[]) {
  if (!userIds.length) return new Map<number, { average: number | null; count: number }>();
  const groups = await prisma.review.groupBy({ by: ["recipientId"], where: { recipientId: { in: [...new Set(userIds)] }, ...publishedReviewWhere }, _avg: { rating: true }, _count: { rating: true } });
  return new Map(groups.map(group => [group.recipientId, { average: group._avg.rating, count: group._count.rating }]));
}

export async function publicReviews(recipientId: number, take = 3, skip = 0) {
  return prisma.review.findMany({ where: { recipientId, ...publishedReviewWhere }, select: { id: true, rating: true, comment: true, publishedAt: true, mission: { select: { category: true } } }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take, skip });
}
