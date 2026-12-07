import "server-only";
import prisma from "./prisma";
import { publishedMissionWhere } from "./worker-data";
import { closeCompletedMission } from "./mission-financial-closure";
import { missionInterval } from "./schedule-time";
import { expirePendingApplications } from "./application-expiration";
import { scheduleConflict } from "./schedule-service";
import { appendContractAudit } from "./contract-security";

export class WorkerError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function withdrawApplication(workerId: number, id: number) {
  return prisma.$transaction(async tx => {
    const application = await tx.application.findFirst({ where: { id, workerId }, select: { missionId: true, status: true } });
    if (!application) throw new WorkerError(404, "Candidature introuvable");
    // Same mission write lock as acceptance and capacity changes.
    const locked = await tx.mission.updateMany({ where: { id: application.missionId, status: { in: ["PUBLISHED", "FULL", "CLOSED"] } }, data: { id: application.missionId } });
    if (!locked.count) throw new WorkerError(409, "Cette mission ne permet plus de retirer une candidature");
    const engagement = await tx.engagement.findUnique({ where: { applicationId: id } });
    if (engagement) {
      if (engagement.status !== "AWAITING_CONTRACTS" && (engagement.status !== "CONFIRMED" || engagement.startAt <= new Date())) {
        throw new WorkerError(409, "Cet engagement ne peut plus être annulé.");
      }
      await tx.engagement.update({ where: { id: engagement.id }, data: { status: "CANCELLED" } });
      const contracts = await tx.engagementContract.findMany({ where: { engagementId: engagement.id }, select: { reference: true, contentHash: true } });
      for (const contract of contracts) await appendContractAudit(tx, { contractReference: contract.reference, eventType: "CONTRACT_CANCELLED", actorUserId: workerId, actorRole: "TRAVAILLEUR", documentHash: contract.contentHash });
    }
    const changed = await tx.application.updateMany({ where: { id, workerId, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "CANCELLED", cancelledBy: "WORKER", cancelledAt: new Date(), cancelledFromStatus: application.status } });
    if (!changed.count) throw new WorkerError(409, "Cette candidature ne peut plus être retirée");
    const mission = await tx.mission.findUniqueOrThrow({ where: { id: application.missionId } });
    const occupied = await tx.application.count({ where: { missionId: mission.id, status: "ACCEPTED" } });
    if (mission.status === "FULL" && occupied < mission.capacity) await tx.mission.update({ where: { id: mission.id }, data: { status: "PUBLISHED" } });
    if (engagement) await closeCompletedMission(tx, mission.id);
    await tx.notification.create({ data: { userId: mission.recruiterId, kind: "APPLICATION", applicationId: id, missionId: mission.id, message: `Une candidature pour « ${mission.title} » a été retirée par le travailleur.` } });
    await tx.notification.create({ data: { userId: workerId, kind: "APPLICATION", applicationId: id, missionId: mission.id, message: `Votre candidature pour « ${mission.title} » a été retirée.` } });
    return { ok: true, status: "CANCELLED" };
  });
}
export async function applyToMission(workerId: number, missionId: number, message?: string) {
  return prisma.$transaction(async tx => {
    await expirePendingApplications(tx);
    // Lock the same mission row used by recruiter decisions BEFORE reading places.
    const locked = await tx.mission.updateMany({ where: { id: missionId, ...publishedMissionWhere }, data: { status: "PUBLISHED" } });
    if (!locked.count) throw new WorkerError(404, "Cette mission n’est plus ouverte aux candidatures");
    const mission = await tx.mission.findUniqueOrThrow({ where: { id: missionId }, select: { capacity: true, date: true, startTime: true, endTime: true } });
    const range = missionInterval(mission);
    if (!range || range.startAt <= new Date()) throw new WorkerError(409, "Cette mission a déjà commencé");
    const conflict = await scheduleConflict(tx, workerId, range, missionId);
    if (conflict) throw new WorkerError(409, conflict);
    const occupied = await tx.application.count({ where: { missionId, status: "ACCEPTED" } });
    if (occupied >= mission.capacity) throw new WorkerError(409, "Toutes les places de cette mission sont occupées");
    if (await tx.application.findFirst({ where: { missionId, workerId }, select: { id: true } })) throw new WorkerError(409, "Vous avez déjà postulé à cette mission");
    const application = await tx.application.create({ data: { missionId, workerId, message: message || null, status: "PENDING", recruitmentOrigin: "CLASSIC" } });
    const target = await tx.mission.findUniqueOrThrow({ where: { id: missionId }, select: { recruiterId: true, title: true } });
    await tx.notification.create({ data: { userId: target.recruiterId, kind: "APPLICATION", applicationId: application.id, missionId, message: `Nouvelle candidature pour « ${target.title} ».` } });
    return application;
  });
}
