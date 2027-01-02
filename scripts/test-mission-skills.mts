import assert from "node:assert/strict";
import { missionCreateSchema, missionPatchSchema } from "../src/lib/recruiter-validation.ts";
import { escoSkills } from "../src/lib/esco-skills.ts";

const first = escoSkills[0];
const second = escoSkills[1];
const base = { title: "Mission de test", description: "Description de mission pour test", status: "DRAFT" as const };

assert.equal(missionCreateSchema.safeParse({ ...base, requiredSkillIds: [first.id], optionalSkillIds: [second.id], skills: `${first.name}, ${second.name}` }).success, true);
assert.equal(missionCreateSchema.safeParse({ ...base, skills: "Compétence inventée" }).success, false);
assert.equal(missionCreateSchema.safeParse({ ...base, requiredSkillIds: ["http://data.europa.eu/esco/skill/inconnu"] }).success, false);
assert.equal(missionCreateSchema.safeParse({ ...base, requiredSkillIds: [first.id], optionalSkillIds: [first.id], skills: `${first.name}, ${first.name}` }).success, false);
assert.equal(missionCreateSchema.safeParse({ ...base, requiredSkillIds: [first.id], skills: "Compétence inventée" }).success, false);
assert.equal(missionCreateSchema.safeParse({ ...base, skills: first.name }).success, true);
assert.equal(missionPatchSchema.safeParse({ requiredSkillIds: [first.id], optionalSkillIds: [second.id], skills: `${first.name}, ${second.name}` }).success, true);
assert.equal(missionPatchSchema.safeParse({ requiredSkillIds: [first.id], optionalSkillIds: [first.id] }).success, false);
assert.equal(missionPatchSchema.safeParse({ skills: "texte libre" }).success, false);

console.log("Validation ESCO mission: création, modification, texte libre, doublons et IDs invalides OK");
