import { requireActiveCategory } from "./category-service";
import "server-only";
import prisma from "./prisma";
import { missionCreateSchema, missionPatchSchema, missionFormSchema } from "./recruiter-validation";
import type { z } from "zod";
import { missionInterval } from "./schedule-time";
import { scheduleConflict } from "./schedule-service";
import { generateEngagement } from "./engagement-contracts";
import { overduePaymentWhere } from "./financial-overdue";
import { expirePendingApplications } from "./application-expiration";
import { appendContractAudit } from "./contract-security";
import { escoSkillsById, normalizeSkill } from "./esco-skills";
import type { Prisma } from "@prisma/client";

export class RecruiterError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const transitions: Record<string, string[]> = {
  DRAFT: ["PUBLISHED", "CANCELLED"], PUBLISHED: ["CLOSED", "CANCELLED", "IN_PROGRESS"],
  FULL: ["CLOSED", "CANCELLED", "IN_PROGRESS"], CLOSED: ["IN_PROGRESS", "CANCELLED", "COMPLETED"], IN_PROGRESS: ["COMPLETED", "CANCELLED"],
};
function missionSkillSelection(input: { skills?: string; requiredSkillIds?: string[]; optionalSkillIds?: string[] }) {
  const requiredSkillIds = input.requiredSkillIds ?? [];
  const optionalSkillIds = input.optionalSkillIds ?? [];
  if (requiredSkillIds.length || optionalSkillIds.length) return { requiredSkillIds, optionalSkillIds };
  const byName = new Map([...escoSkillsById.values()].map(skill => [normalizeSkill(skill.name), skill.id]));
  return { requiredSkillIds: (input.skills || "").split(/[,;\n]+/).map(name => byName.get(normalizeSkill(name))).filter((id): id is string => Boolean(id)), optionalSkillIds: [] };
}
async function persistMissionSkills(tx: Prisma.TransactionClient, missionId: number, selection: { requiredSkillIds: string[]; optionalSkillIds: string[] }) {
  const allIds = [...selection.requiredSkillIds, ...selection.optionalSkillIds];
  const rows = allIds.map(id => escoSkillsById.get(id)).filter((skill): skill is NonNullable<typeof skill> => Boolean(skill));
  const skillRows = await Promise.all(rows.map(skill => tx.skill.upsert({ where: { key: normalizeSkill(skill.name) }, update: { name: skill.name, aliases: skill.id }, create: { key: normalizeSkill(skill.name), name: skill.name, aliases: skill.id } })));
  const idsByEscoId = new Map(rows.map((skill, index) => [skill.id, skillRows[index].id]));
  await tx.missionSkill.deleteMany({ where: { missionId } });
  if (allIds.length) await tx.missionSkill.createMany({ data: [
    ...selection.requiredSkillIds.map(id => ({ missionId, skillId: idsByEscoId.get(id)!, required: true, weight: 1 })),
    ...selection.optionalSkillIds.map(id => ({ missionId, skillId: idsByEscoId.get(id)!, required: false, weight: 0.5 })),
  ] });
}
function validateTimes(start?: string | null, end?: string | null) {
  if (start && end && end <= start) throw new RecruiterError(400, "L’heure de fin doit suivre l’heure de début");
}
export async function createMission(recruiterId: number, input: z.infer<typeof missionCreateSchema>) {
  validateTimes(input.startTime, input.endTime);
  return prisma.$transaction(async tx => {
    if (input.status === "PUBLISHED" && await tx.engagement.count({ where: overduePaymentWhere(recruiterId, new Date()) })) {
      throw new RecruiterError(409, "Réglez vos paiements en retard avant de publier une mission.");
    }
    const category = input.category ? await requireActiveCategory(tx, input.category) : undefined;
    const selection = missionSkillSelection(input);
    const skills = [...selection.requiredSkillIds, ...selection.optionalSkillIds].map(id => escoSkillsById.get(id)!.name).join(", ");
    const { requiredSkillIds: _requiredSkillIds, optionalSkillIds: _optionalSkillIds, ...fields } = input;
    const mission = await tx.mission.create({ data: { ...fields, skills, category, date: input.date ? new Date(`${input.date}T00:00:00Z`) : undefined, recruiterId } });
    await persistMissionSkills(tx, mission.id, selection);
    return mission;
  });
}
export async function updateMission(recruiterId: number, id: number, input: z.infer<typeof missionPatchSchema>) {
  return prisma.$transaction(async tx => {
    // Acquire SQLite's write lock before reading capacity or changing decisions.
    const locked = await tx.mission.updateMany({ where: { id, recruiterId, status: { notIn: ["MODERATED", "COMPLETED", "CANCELLED"] } }, data: { recruiterId } });
    if (!locked.count) throw new RecruiterError(404, "Mission introuvable ou non modifiable");
    const mission = await tx.mission.findUniqueOrThrow({ where: { id } });
    const { status, requiredSkillIds, optionalSkillIds, ...details } = input;
    const skillSelectionChanged = requiredSkillIds !== undefined || optionalSkillIds !== undefined || input.skills !== undefined;
    const selection = skillSelectionChanged ? missionSkillSelection({ skills: input.skills, requiredSkillIds, optionalSkillIds }) : null;
    if (selection) details.skills = [...selection.requiredSkillIds, ...selection.optionalSkillIds].map(skillId => escoSkillsById.get(skillId)!.name).join(", ");
    const acceptedCount = await tx.application.count({ where: { missionId: id, status: "ACCEPTED" } });
    if (acceptedCount && (input.date !== undefined || input.startTime !== undefined || input.endTime !== undefined)) {
      throw new RecruiterError(409, "Les horaires sont figés dès qu’un travailleur est accepté");
    }
    if (mission.status === "DRAFT" && status === "PUBLISHED" && await tx.engagement.count({ where: overduePaymentWhere(recruiterId, new Date()) })) {
      throw new RecruiterError(409, "Réglez vos paiements en retard avant de publier une mission.");
    }
    const engagements = { application: { missionId: id }, status: { not: "CANCELLED" } };
    if (status === "IN_PROGRESS" && await tx.engagement.count({ where: engagements })) {
      throw new RecruiterError(409, "Confirmez le Check-in depuis les contrats pour démarrer la mission.");
    }
    if ((Object.keys(details).length || status === "COMPLETED") && await tx.engagement.count({ where: engagements })) {
      throw new RecruiterError(409, "Les conditions de cette mission sont figées par ses contrats.");
    }
    if (status === "CANCELLED") {
      if (await tx.engagement.count({ where: { ...engagements, OR: [{ status: { notIn: ["AWAITING_CONTRACTS", "CONFIRMED"] } }, { status: "CONFIRMED", startAt: { lte: new Date() } }] } })) {
        throw new RecruiterError(409, "Un engagement a commencé. Ouvrez un litige en cas de désaccord.");
      }
      await tx.engagement.updateMany({ where: engagements, data: { status: "CANCELLED" } });
      const contracts = await tx.engagementContract.findMany({ where: { engagement: engagements }, select: { reference: true, contentHash: true } });
      for (const contract of contracts) await appendContractAudit(tx, { contractReference: contract.reference, eventType: "CONTRACT_CANCELLED", actorUserId: recruiterId, actorRole: "RECRUTEUR", documentHash: contract.contentHash });
    }
    if (input.category && (input.category !== mission.category || (mission.status === "DRAFT" && status === "PUBLISHED"))) details.category = await requireActiveCategory(tx, input.category);
    if (mission.status === "DRAFT" && status === "PUBLISHED" && !input.category && mission.category) await requireActiveCategory(tx, mission.category);
    if (Object.keys(details).length && !["DRAFT", "PUBLISHED", "FULL"].includes(mission.status)) throw new RecruiterError(409, "Cette mission ne peut plus être modifiée");
    if (status && status !== mission.status && !transitions[mission.status]?.includes(status)) throw new RecruiterError(409, "Changement de statut impossible");
    validateTimes(input.startTime ?? mission.startTime, input.endTime ?? mission.endTime);
    const count = acceptedCount;
    const capacity = input.capacity ?? mission.capacity;
    if (capacity < count) throw new RecruiterError(409, "La capacité ne peut pas être inférieure au nombre de travailleurs sélectionnés");
    let nextStatus = status ?? mission.status;
    if (["PUBLISHED", "FULL"].includes(nextStatus)) nextStatus = count >= capacity ? "FULL" : "PUBLISHED";
    // Validate the resulting record, including legacy drafts and partial PATCHes.
    // Status-only closure/cancellation must remain possible for old missions.
    if (["PUBLISHED", "FULL"].includes(nextStatus) && (mission.status === "DRAFT" || Object.keys(details).length > 0)) {
      const parsed = missionFormSchema.safeParse({
        title: input.title ?? mission.title, description: input.description ?? mission.description,
        category: input.category ?? mission.category, city: input.city ?? mission.city,
        address: input.address ?? mission.address,
        date: input.date ?? mission.date?.toISOString().slice(0, 10),
        startTime: input.startTime ?? mission.startTime, endTime: input.endTime ?? mission.endTime,
        pay: input.pay ?? mission.pay, capacity, skills: selection ? details.skills : "",
        experience: input.experience ?? mission.experience ?? undefined, status: "PUBLISHED",
      });
      if (!parsed.success) throw new RecruiterError(400, parsed.error.issues[0].message);
    }
    if (input.date !== undefined || input.startTime !== undefined || input.endTime !== undefined) {
      const range = missionInterval({ date: input.date ? new Date(`${input.date}T00:00:00Z`) : mission.date, startTime: input.startTime ?? mission.startTime, endTime: input.endTime ?? mission.endTime });
      const accepted = await tx.application.findMany({ where: { missionId: id, status: "ACCEPTED" }, select: { workerId: true } });
      if (accepted.length && !range) throw new RecruiterError(409, "Les horaires des missions confirmées doivent être complets");
      if (range) for (const application of accepted) {
        const conflict = await scheduleConflict(tx, application.workerId, range, id);
        if (conflict) throw new RecruiterError(409, conflict);
      }
    }
    const updated = await tx.mission.update({ where: { id }, data: { ...details, date: input.date ? new Date(`${input.date}T00:00:00Z`) : undefined, status: nextStatus } });
    if (selection) await persistMissionSkills(tx, id, selection);
    const changed = nextStatus !== mission.status || Object.entries(details).some(([key, value]) => key === "date" ? value !== mission.date?.toISOString().slice(0, 10) : value !== mission[key as keyof typeof mission]);
    if (changed) {
      const recipients = await tx.application.findMany({ where: { missionId: id, status: { in: ["PENDING", "ACCEPTED"] } }, select: { workerId: true } });
      const message = nextStatus === "CANCELLED" ? `La mission « ${updated.title} » a été annulée.` : nextStatus === "COMPLETED" ? `La mission « ${updated.title} » est terminée. Vous pouvez consulter votre suivi et laisser une évaluation si vous avez participé.` : `La mission « ${updated.title} » a été modifiée. Consultez ses informations et son statut actualisés.`;
      if (recipients.length) await tx.notification.createMany({ data: recipients.map(a => ({ userId: a.workerId, kind: "MISSION", missionId: id, message })) });
    }
    return updated;
  });
}
export async function decideApplication(recruiterId: number, id: number, status: "ACCEPTED" | "REJECTED") {
  return prisma.$transaction(async tx => {
    await expirePendingApplications(tx);
    // Ownership is checked before returning any worker data.
    const application = await tx.application.findFirst({ where: { id, mission: { recruiterId } }, select: { missionId: true, workerId: true, status: true } });
    if (!application) throw new RecruiterError(404, "Candidature introuvable");
    if (application.status === "EXPIRED") throw new RecruiterError(409, "Cette candidature a expiré avec la fin de la mission");
    const locked = await tx.mission.updateMany({ where: { id: application.missionId, recruiterId, status: { in: ["PUBLISHED", "FULL", "CLOSED"] } }, data: { recruiterId } });
    if (!locked.count) throw new RecruiterError(409, "Cette mission ne permet plus de traiter les candidatures");
    const mission = await tx.mission.findUniqueOrThrow({ where: { id: application.missionId } });
    if (status === "ACCEPTED") {
      const range = missionInterval(mission);
      if (!range) throw new RecruiterError(409, "Renseignez la date et les horaires de la mission avant de confirmer une candidature");
      if (range.startAt <= new Date()) throw new RecruiterError(409, "La mission a déjà commencé");
      const conflict = await scheduleConflict(tx, application.workerId, range, mission.id);
      if (conflict) throw new RecruiterError(409, conflict);
      const count = await tx.application.count({ where: { missionId: mission.id, status: "ACCEPTED" } });
      if (mission.status !== "PUBLISHED" || count >= mission.capacity) throw new RecruiterError(409, "Aucune place disponible ou candidatures clôturées");
    }
    const changed = await tx.application.updateMany({ where: { id, status: "PENDING", mission: { recruiterId } }, data: { status } });
    if (!changed.count) throw new RecruiterError(409, "Cette candidature a déjà été traitée");
    if (status === "ACCEPTED") {
      if (!await generateEngagement(tx, id)) throw new RecruiterError(409, "Cette mission doit avoir une rémunération et une date de début future.");
      const count = await tx.application.count({ where: { missionId: mission.id, status: "ACCEPTED" } });
      if (count >= mission.capacity) await tx.mission.update({ where: { id: mission.id }, data: { status: "FULL" } });
    }
    await tx.notification.create({ data: { userId: application.workerId, kind: "APPLICATION", applicationId: id, missionId: mission.id, message: status === "ACCEPTED"
      ? `Vous avez été sélectionné pour « ${mission.title} ». Consultez votre contrat dans Mes gains et contrats.`
      : `Votre candidature pour « ${mission.title} » a été refusée.` } });
    return { ok: true, status };
  });
}
