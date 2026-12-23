import assert from "node:assert/strict";
import { escoSkills, normalizeSkill } from "../src/lib/esco-skills.ts";
import { resolveWorkerSkills } from "../src/lib/worker-skills.ts";

const accueil = escoSkills.find(skill => skill.name === "Accueil client")!;
assert.equal(normalizeSkill("  ACCUEIL Cliént  "), "accueil client");
assert(escoSkills.filter(skill => normalizeSkill(`${skill.name} ${skill.category}`).includes(normalizeSkill("événement"))).length >= 3);
const resolved = resolveWorkerSkills([
  { name: "accueil client", skillId: accueil.id, source: "manual" },
  { name: "Accueil Client", skillId: accueil.id, source: "manual" },
  { name: "Ancienne compétence", source: "structured" },
], ["Ancienne compétence"]);
assert.deepEqual(resolved.map(skill => skill.name), ["Accueil client", "Ancienne compétence"]);
assert.throws(() => resolveWorkerSkills([{ name: "Inconnue", skillId: "http://data.europa.eu/esco/skill/inconnue", source: "manual" }], []), /INVALID_ESCO_SKILL/);
assert.throws(() => resolveWorkerSkills([{ name: "Nouvelle libre", source: "manual" }], []), /INVALID_LEGACY_SKILL/);
console.log("Recherche accent/casse, ajout multiple, déduplication, conservation legacy et validation ESCO : OK");
