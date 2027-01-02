import { z } from "zod";
import { profileImageSchema } from "./profile-validation.ts";
import { isFutureMissionInput } from "./schedule-time.ts";
import { escoSkillsById, normalizeSkill } from "./esco-skills.ts";

export const missionStatuses = { DRAFT: "Brouillon", PUBLISHED: "Publiée", FULL: "Complète", IN_PROGRESS: "En cours", CLOSED: "Clôturée", COMPLETED: "Terminée", CANCELLED: "Annulée", MODERATED: "Masquée" } as const;
export const applicationStatuses = { PENDING: "En attente", ACCEPTED: "Acceptée", REJECTED: "Refusée", CANCELLED: "Retirée", EXPIRED: "Expirée" } as const;
export const categories = ["Restauration", "Événementiel", "Commerce", "Logistique", "Administration", "Services", "Autre"];
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide").refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, "Date invalide");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horaire invalide");
const escoSkillIds = z.array(z.string().url().max(300)).max(100);
function validateMissionSkills(value: { skills?: string; requiredSkillIds?: string[]; optionalSkillIds?: string[] }, ctx: z.RefinementCtx) {
  const required = value.requiredSkillIds ?? [];
  const optional = value.optionalSkillIds ?? [];
  const allIds = [...required, ...optional];
  if (allIds.some(id => !escoSkillsById.has(id))) ctx.addIssue({ code: "custom", path: ["requiredSkillIds"], message: "Une compétence sélectionnée ne correspond pas au référentiel ESCO." });
  if (new Set(allIds).size !== allIds.length) ctx.addIssue({ code: "custom", path: ["optionalSkillIds"], message: "Une compétence ne peut apparaître qu’une seule fois, même dans les deux listes." });
  if (allIds.length && value.skills?.trim()) {
    const expected = allIds.map(id => escoSkillsById.get(id)?.name).filter(Boolean).map(name => normalizeSkill(name!));
    const submitted = value.skills.split(/[,;\n]+/).map(name => normalizeSkill(name)).filter(Boolean);
    if (expected.length !== submitted.length || expected.some((name, index) => name !== submitted[index])) ctx.addIssue({ code: "custom", path: ["skills"], message: "Les compétences doivent correspondre exactement aux sélections ESCO." });
  }
  if (value.skills?.trim() && !allIds.length) {
    const names = value.skills.split(/[,;\n]+/).map(name => normalizeSkill(name)).filter(Boolean);
    const catalogNames = new Map([...escoSkillsById.values()].map(skill => [normalizeSkill(skill.name), skill.id]));
    if (names.some(name => !catalogNames.has(name)) || new Set(names).size !== names.length) ctx.addIssue({ code: "custom", path: ["skills"], message: "Sélectionnez uniquement des compétences ESCO, sans doublon." });
  }
}
export const missionFields = z.object({
  title: z.string().trim().min(3, "Le titre doit contenir au moins 3 caractères").max(160),
  description: z.string().trim().min(10, "Décrivez la mission en au moins 10 caractères").max(10000),
  category: z.string().trim().min(1, "Choisissez une catégorie").max(100),
  city: z.string().trim().min(1, "Ville requise").max(100),
  address: z.string().trim().min(3, "Adresse requise").max(250),
  date, startTime: time, endTime: time,
  pay: z.number().finite().min(0, "Rémunération invalide").max(1000000),
  capacity: z.number().int().min(1, "Une place minimum").max(1000),
  skills: z.string().trim().max(1000).default(""),
  requiredSkillIds: escoSkillIds.optional(),
  optionalSkillIds: escoSkillIds.optional(),
  experience: z.string().trim().max(2000).optional(),
}).strict();
export const missionFormSchema = missionFields.extend({ status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED") }).superRefine((v, ctx) => {
  validateMissionSkills(v, ctx);
  if (v.endTime <= v.startTime) ctx.addIssue({ code: "custom", path: ["endTime"], message: "L’heure de fin doit suivre l’heure de début (même journée)" });
  if (v.status === "PUBLISHED" && !isFutureMissionInput(v.date, v.startTime, v.endTime)) ctx.addIssue({ code: "custom", path: ["date"], message: "Le début de la mission doit être futur (heure de Tunisie)" });
});
// Incomplete missions may be saved only as explicit drafts.
export const missionCreateSchema = missionFields.partial().required({ title: true, description: true }).extend({ status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED") }).strict().superRefine((value, ctx) => {
  validateMissionSkills(value, ctx);
  if (value.startTime && value.endTime && value.endTime <= value.startTime) ctx.addIssue({ code: "custom", path: ["endTime"], message: "L’heure de fin doit suivre l’heure de début" });
  if (value.status === "PUBLISHED") {
    const parsed = missionFormSchema.safeParse(value);
    if (!parsed.success) for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
});
export const missionPatchSchema = missionFields.partial().extend({ status: z.enum(["DRAFT", "PUBLISHED", "CLOSED", "CANCELLED", "IN_PROGRESS", "COMPLETED"]).optional() }).strict().superRefine(validateMissionSkills).refine(v => Object.keys(v).length > 0);
export const recruiterProfileSchema = z.object({
  name: z.string().trim().min(2).max(80), firstName: z.string().trim().min(1).max(80),
  companyName: z.string().trim().max(160), sector: z.string().trim().min(1, "Renseignez votre secteur").max(100), bio: z.string().trim().min(1, "Présentez votre activité").max(3000),
  address: z.string().trim().min(3, "Renseignez votre adresse").max(250),
  city: z.string().trim().max(100), phone: z.string().trim().regex(/^\+?[\d\s().-]{8,20}$/, "Téléphone invalide"),
  avatarUrl: profileImageSchema,
}).strict();
