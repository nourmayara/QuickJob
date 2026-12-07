import "server-only";
import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { WorkerError } from "./worker-service";
import { missionInterval } from "./schedule-time";
import { generateEngagement } from "./engagement-contracts";
import { scheduleConflict } from "./schedule-service";
import { recommendReplacementCandidates } from "./matching-service";
import { expirePendingApplications } from "./application-expiration";

const invitationLifetimeMs = 48 * 60 * 60 * 1000;
const splitSkills = (value: string | null | undefined) => (value || "").split(/[,;\n•]+/).map(item => item.trim()).filter(Boolean);
const normalizeSkill = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr-FR");

async function assertReplacementEligibility(tx: Prisma.TransactionClient, missionId: number, workerId: number, now: Date) {
  const [mission, worker] = await Promise.all([
    tx.mission.findUniqueOrThrow({ where: { id: missionId }, include: { requiredSkills: { include: { skill: true } }, _count: { select: { applications: { where: { status: "ACCEPTED" } } } } } }),
    tx.user.findFirst({ where: { id: workerId, role: "TRAVAILLEUR", suspended: false }, include: { workerSkills: { include: { skill: true } }, availabilities: true } }),
  ]);
  if (!worker) throw new WorkerError(409, "Le compte du travailleur n’est plus actif ou éligible");
  if (mission.status !== "PUBLISHED") throw new WorkerError(409, mission.status === "FULL" ? "Toutes les places de la mission sont occupées" : "La mission n’est plus ouverte au remplacement");
  const range = missionInterval(mission);
  if (!range) throw new WorkerError(409, "Le créneau de la mission est incomplet");
  if (range.startAt <= now) throw new WorkerError(409, "La mission a déjà commencé");
  if (mission._count.applications >= mission.capacity) throw new WorkerError(409, "Toutes les places de la mission sont occupées");

  const structuredRequired = mission.requiredSkills.filter(item => item.required);
  const requiredIds = new Set(structuredRequired.map(item => item.skillId));
  const workerIds = new Set(worker.workerSkills.map(item => item.skillId));
  const requiredNames = structuredRequired.length ? structuredRequired.map(item => item.skill.name) : splitSkills(mission.skills);
  const workerNames = new Set((worker.workerSkills.length ? worker.workerSkills.map(item => item.skill.name) : splitSkills(worker.skills)).map(normalizeSkill));
  const missing = requiredIds.size && workerIds.size
    ? structuredRequired.filter(item => !workerIds.has(item.skillId)).map(item => item.skill.name)
    : requiredNames.filter(name => !workerNames.has(normalizeSkill(name)));
  if (missing.length) throw new WorkerError(409, `Compétences obligatoires manquantes : ${missing.join(", ")}`);

  if (worker.availabilities.some(slot => slot.kind === "UNAVAILABLE" && slot.startAt < range.endAt && slot.endAt > range.startAt)) throw new WorkerError(409, "Le travailleur a déclaré une indisponibilité sur ce créneau");
  const conflict = await scheduleConflict(tx, workerId, range, missionId);
  if (conflict) throw new WorkerError(409, conflict);
  if (await tx.engagement.findFirst({ where: { status: { notIn: ["CANCELLED", "COMPLETED"] }, application: { workerId, missionId: { not: missionId } }, startAt: { lt: range.endAt }, endAt: { gt: range.startAt } }, select: { id: true } })) throw new WorkerError(409, "Ce travailleur possède déjà un engagement sur ce créneau");
  if (await tx.application.findFirst({ where: { missionId, workerId, status: "ACCEPTED" }, select: { id: true } })) throw new WorkerError(409, "Ce travailleur participe déjà à la mission");
  return { mission, range, occupied: mission._count.applications };
}

async function closePendingOffersForFullMission(tx: Prisma.TransactionClient, missionId: number, exceptId: number, title: string, now: Date) {
  const pending = await tx.replacementOffer.findMany({ where: { missionId, id: { not: exceptId }, status: "PENDING" }, select: { id: true, workerId: true, applicationId: true } });
  for (const offer of pending) {
    const changed = await tx.replacementOffer.updateMany({ where: { id: offer.id, status: "PENDING" }, data: { status: "CANCELLED", respondedAt: now } });
    if (changed.count) await tx.notification.create({ data: { userId: offer.workerId, kind: "REPLACEMENT", missionId, applicationId: offer.applicationId, message: `L’invitation de remplacement pour « ${title} » est fermée : toutes les places disponibles sont désormais occupées.` } });
  }
}

export async function proposeReplacement(recruiterId: number, cancelledApplicationId: number, candidateId: number) {
  await expirePendingApplications();
  const eligible = await recommendReplacementCandidates(recruiterId, cancelledApplicationId, 20);
  if (!eligible) throw new WorkerError(404, "Annulation éligible introuvable");
  if (!eligible.some(candidate => candidate.worker.id === candidateId)) throw new WorkerError(409, "Ce candidat n’est plus disponible ou éligible");
  return prisma.$transaction(async tx => {
    const now = new Date();
    const cancelled = await tx.application.findFirst({ where: { id: cancelledApplicationId, status: "CANCELLED", cancelledBy: "WORKER", cancelledFromStatus: "ACCEPTED", mission: { recruiterId } }, select: { missionId: true, mission: { select: { title: true } } } });
    if (!cancelled) throw new WorkerError(404, "Annulation introuvable");
    const locked = await tx.mission.updateMany({ where: { id: cancelled.missionId, recruiterId, status: "PUBLISHED" }, data: { id: cancelled.missionId } });
    if (!locked.count) throw new WorkerError(409, "La mission n’est plus ouverte au remplacement");
    const { range } = await assertReplacementEligibility(tx, cancelled.missionId, candidateId, now);
    if (await tx.replacementOffer.findFirst({ where: { cancelledApplicationId, status: "PENDING" }, select: { id: true } })) throw new WorkerError(409, "Une proposition de remplacement est déjà en attente");
    if (await tx.replacementOffer.findFirst({ where: { missionId: cancelled.missionId, workerId: candidateId, status: "PENDING" }, select: { id: true } })) throw new WorkerError(409, "Une proposition existe déjà pour ce travailleur");
    const expiresAt = new Date(Math.min(now.getTime() + invitationLifetimeMs, range.startAt.getTime()));
    const offer = await tx.replacementOffer.create({ data: { missionId: cancelled.missionId, cancelledApplicationId, workerId: candidateId, applicationId: null, createdApplication: false, expiresAt } });
    await tx.notification.create({ data: { userId: candidateId, kind: "REPLACEMENT", applicationId: null, missionId: cancelled.missionId, message: `Un recruteur vous propose de remplacer un travailleur pour « ${cancelled.mission.title} ». Répondez sous 48 heures.` } });
    return offer;
  });
}

export async function respondToReplacement(workerId: number, offerId: number, decision: "ACCEPTED" | "DECLINED") {
  await expirePendingApplications();
  const current = await prisma.replacementOffer.findFirst({ where: { id: offerId, workerId }, select: { status: true } });
  if (!current) throw new WorkerError(404, "Proposition introuvable");
  if (current.status === "EXPIRED") throw new WorkerError(409, "Cette proposition a expiré");
  if (current.status === "CANCELLED") throw new WorkerError(409, "Cette proposition est fermée car la mission n’a plus de place disponible");
  if (current.status !== "PENDING") throw new WorkerError(409, "Cette proposition a déjà été traitée");
  const result = await prisma.$transaction(async tx => {
    const now = new Date();
    const offer = await tx.replacementOffer.findFirst({ where: { id: offerId, status: "PENDING", workerId }, include: { application: true, mission: true } });
    if (!offer) throw new WorkerError(404, "Proposition introuvable");
    if (offer.expiresAt <= now) { await tx.replacementOffer.update({ where: { id: offer.id }, data: { status: "EXPIRED", respondedAt: now } }); return { status: "EXPIRED" as const }; }
    if (decision === "DECLINED") {
      await tx.replacementOffer.update({ where: { id: offer.id }, data: { status: "DECLINED", respondedAt: now } });
      await tx.notification.create({ data: { userId: offer.mission.recruiterId, kind: "REPLACEMENT", applicationId: offer.applicationId, missionId: offer.missionId, message: `La proposition de remplacement pour « ${offer.mission.title} » a été refusée.` } });
      return { status: decision };
    }
    const locked = await tx.mission.updateMany({ where: { id: offer.missionId, status: "PUBLISHED" }, data: { id: offer.missionId } });
    if (!locked.count) throw new WorkerError(409, "La mission n’est plus ouverte au remplacement");
    const { occupied } = await assertReplacementEligibility(tx, offer.missionId, workerId, now);
    let application = offer.application;
    if (application && (application.workerId !== workerId || application.missionId !== offer.missionId)) throw new WorkerError(409, "L’historique de cette invitation est incohérent");
    if (application) {
      if (application.status !== "PENDING") throw new WorkerError(409, "La candidature associée ne peut plus être confirmée");
      application = await tx.application.update({ where: { id: application.id }, data: { status: "ACCEPTED", recruitmentOrigin: "REPLACEMENT" } });
    } else {
      const classicPending = await tx.application.findFirst({ where: { missionId: offer.missionId, workerId, status: "PENDING", recruitmentOrigin: "CLASSIC" } });
      application = classicPending
        ? await tx.application.update({ where: { id: classicPending.id }, data: { status: "ACCEPTED", recruitmentOrigin: "REPLACEMENT" } })
        : await tx.application.create({ data: { missionId: offer.missionId, workerId, status: "ACCEPTED", recruitmentOrigin: "REPLACEMENT", message: "Sélection directe à la suite d’une invitation de remplacement." } });
    }
    if (!await generateEngagement(tx, application.id)) throw new WorkerError(409, "Impossible de générer les contrats pour ce remplacement.");
    await tx.replacementOffer.update({ where: { id: offer.id }, data: { status: "ACCEPTED", respondedAt: now, applicationId: application.id } });
    if (occupied + 1 >= offer.mission.capacity) {
      await tx.mission.update({ where: { id: offer.missionId }, data: { status: "FULL" } });
      await closePendingOffersForFullMission(tx, offer.missionId, offer.id, offer.mission.title, now);
    }
    await tx.notification.createMany({ data: [
      { userId: workerId, kind: "REPLACEMENT", applicationId: application.id, missionId: offer.missionId, message: `Votre contrat pour le remplacement « ${offer.mission.title} » est disponible dans Mes gains et contrats.` },
      { userId: offer.mission.recruiterId, kind: "REPLACEMENT", applicationId: application.id, missionId: offer.missionId, message: `Votre contrat pour le remplacement « ${offer.mission.title} » est disponible dans Paiements et contrats.` },
    ] });
    return { status: decision };
  });
  if (result.status === "EXPIRED") throw new WorkerError(409, "Cette proposition a expiré");
  return result;
}
