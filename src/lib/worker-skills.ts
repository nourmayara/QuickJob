import { escoSkillsById, normalizeSkill } from "./esco-skills.ts";

export type SelectedWorkerSkill = { name: string; skillId?: string; source: "manual" | "ml" | "structured"; evidence?: string };

export function resolveWorkerSkills(selectedSkills: SelectedWorkerSkill[], existingSkillNames: Iterable<string>) {
  const existingNames = new Set([...existingSkillNames].map(normalizeSkill).filter(Boolean));
  const uniqueByName = new Map<string, SelectedWorkerSkill>();
  for (const selected of selectedSkills) {
    const key = normalizeSkill(selected.name), current = uniqueByName.get(key);
    if (!current || (!current.skillId && selected.skillId)) uniqueByName.set(key, selected);
  }
  return [...uniqueByName.values()].map(selected => {
    if (!selected.skillId) {
      if (!existingNames.has(normalizeSkill(selected.name))) throw new Error("INVALID_LEGACY_SKILL");
      return selected;
    }
    const catalogSkill = escoSkillsById.get(selected.skillId);
    if (!catalogSkill || normalizeSkill(catalogSkill.name) !== normalizeSkill(selected.name)) throw new Error("INVALID_ESCO_SKILL");
    return { ...selected, name: catalogSkill.name };
  });
}
