import { z } from "zod";

const identifier = z.string().min(1).max(128);
const intervalSchema = z.object({ start_at: z.string().datetime({ offset: true }), end_at: z.string().datetime({ offset: true }) }).strict();
export const mlWorkerSchema = z.object({
  id: identifier, city: z.string().max(200), suspended: z.boolean(), recommendation_opt_in: z.boolean(),
  skills: z.array(z.string().min(1).max(200)).max(100), skill_ids: z.array(z.string().min(1).max(500)).max(100), preferences: z.array(z.string().min(1).max(200)).max(50),
  experiences: z.array(z.object({ title: z.string().min(1).max(200), category: z.string().max(200), description: z.string().max(4000) }).strict()).max(50),
  availabilities: z.array(intervalSchema.extend({ kind: z.enum(["AVAILABLE", "UNAVAILABLE"]) })).max(200),
  engagements: z.array(intervalSchema.extend({ status: z.string().min(1).max(200) })).max(200),
}).strict();
export const mlMissionSchema = z.object({
  id: identifier, title: z.string().min(1).max(200), description: z.string().min(1).max(10_000),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED", "CANCELLED", "COMPLETED"]), category: z.string().max(200), city: z.string().max(200),
  start_at: z.string().datetime({ offset: true }), end_at: z.string().datetime({ offset: true }), capacity: z.number().int().min(1).max(10_000),
  accepted_count: z.number().int().min(0).max(10_000), required_skills: z.array(z.string().min(1).max(200)).max(100), required_skill_ids: z.array(z.string().min(1).max(500)).max(100), optional_skills: z.array(z.string().min(1).max(200)).max(100), optional_skill_ids: z.array(z.string().min(1).max(500)).max(100),
}).strict();
const explanationSchema = z.object({
  semantic_similarity: z.number(), score_semantics: z.string(), ranking_factors: z.array(z.string()), common_skills: z.array(z.string()),
  missing_required_skills: z.array(z.string()), availability_compatible: z.boolean(),
  relevant_experiences: z.array(z.object({ title: z.string(), category: z.string() }).strict()),
  geography: z.object({ worker_city: z.string().nullable(), mission_city: z.string().nullable(), distance: z.null() }).strict(), facts: z.array(z.string()),
}).strict();
const rankedMatchSchema = z.object({ rank: z.number().int().positive(), item_id: identifier, similarity_score: z.number(), explanation: explanationSchema }).strict();
export const matchingResponseSchema = z.object({
  scenario: z.enum(["missions", "candidates", "replacements"]), model: z.string(), score_semantics: z.string(),
  results: z.array(rankedMatchSchema), excluded: z.array(z.object({ item_id: identifier, reasons: z.array(z.string()) }).strict()), automatic_assignment: z.literal(false),
}).strict();
export const skillResponseSchema = z.object({
  threshold: z.number(), skills: z.array(z.object({ skill_id: z.string(), name: z.string(), suggestion_score: z.number(), above_threshold: z.boolean() }).strict()),
  top_candidates: z.array(z.object({ skill_id: z.string(), name: z.string(), suggestion_score: z.number(), above_threshold: z.boolean() }).strict()),
  catalog_version: z.string(), score_semantics: z.string(), human_confirmation_required: z.literal(true), warning: z.string(),
}).strict();
export const readyResponseSchema = z.object({
  ready: z.boolean(), status: z.enum(["starting", "loading", "ready", "error"]),
  models: z.record(z.string(), z.boolean()), startup_ms: z.number().nullable(), load_error: z.string().nullable(),
}).strict();

export type MlWorker = z.infer<typeof mlWorkerSchema>;
export type MlMission = z.infer<typeof mlMissionSchema>;
export type MlMatchingResponse = z.infer<typeof matchingResponseSchema>;
export type MlSkillResponse = z.infer<typeof skillResponseSchema>;
