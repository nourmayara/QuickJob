import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import prisma from "./prisma";
import { missionInterval } from "./schedule-time";
import { reviewMaintenance } from "./review-service";

type ApplicationExpirationClient = PrismaClient | Prisma.TransactionClient;

export async function expirePendingApplications(client: ApplicationExpirationClient = prisma, now = new Date()) {
  const result = await refreshTemporalStatuses(client, now);
  return result.applications;
}

export async function refreshTemporalStatuses(client: ApplicationExpirationClient = prisma, now = new Date()) {
  const openMissions = await client.mission.findMany({
    where: { status: { in: ["PUBLISHED", "FULL"] }, date: { not: null }, startTime: { not: null }, endTime: { not: null } },
    select: { id: true, date: true, startTime: true, endTime: true },
  });
  const elapsedMissionIds = openMissions.filter(mission => {
    const range = missionInterval(mission);
    return !range || range.startAt <= now;
  }).map(mission => mission.id);
  const missions = elapsedMissionIds.length
    ? await client.mission.updateMany({ where: { id: { in: elapsedMissionIds }, status: { in: ["PUBLISHED", "FULL"] } }, data: { status: "CLOSED" } })
    : { count: 0 };
  const pending = await client.application.findMany({
    where: { status: "PENDING", mission: { date: { not: null }, startTime: { not: null }, endTime: { not: null } } },
    select: { id: true, mission: { select: { date: true, startTime: true, endTime: true } } },
  });
  const ids = pending.filter(item => {
    const range = missionInterval(item.mission);
    return !range || range.startAt <= now;
  }).map(item => item.id);
  const applications = ids.length
    ? await client.application.updateMany({ where: { id: { in: ids }, status: "PENDING" }, data: { status: "EXPIRED" } })
    : { count: 0 };
  await expireReplacementOffers(client, now);
  const reviews = await reviewMaintenance(client, now);
  return { applications, missions, reviews };
}

export async function expireReplacementOffers(client: ApplicationExpirationClient = prisma, now = new Date()) {
  const offers = await client.replacementOffer.findMany({
    where: { status: "PENDING" },
    include: {
      mission: {
        select: {
          title: true, status: true, date: true, startTime: true, endTime: true, capacity: true,
          _count: { select: { applications: { where: { status: "ACCEPTED" } } } },
        },
      },
    },
  });
  let expired = 0, closed = 0;
  for (const offer of offers) {
    const range = missionInterval(offer.mission);
    const full = offer.mission.status === "FULL" || offer.mission._count.applications >= offer.mission.capacity;
    const deadlinePassed = offer.expiresAt <= now || !range || range.startAt <= now;
    const unavailableMission = offer.mission.status !== "PUBLISHED";
    if (!deadlinePassed && !full && !unavailableMission) continue;
    const status = full ? "CANCELLED" : "EXPIRED";
    const reason = full
      ? "toutes les places disponibles sont désormais occupées"
      : offer.expiresAt <= now
        ? "le délai de réponse de 48 heures est dépassé"
        : !range
          ? "le créneau de la mission n’est plus valide"
          : range.startAt <= now
            ? "la mission a déjà commencé"
            : `la mission n’est plus ouverte (${offer.mission.status})`;
    const changed = await client.replacementOffer.updateMany({ where: { id: offer.id, status: "PENDING" }, data: { status, respondedAt: now } });
    if (!changed.count) continue;
    if (status === "EXPIRED") expired++; else closed++;
    await client.notification.create({ data: { userId: offer.workerId, kind: "REPLACEMENT", missionId: offer.missionId, applicationId: offer.applicationId, message: `L’invitation de remplacement pour « ${offer.mission.title} » est fermée : ${reason}.` } });
  }
  return { expired, closed };
}
