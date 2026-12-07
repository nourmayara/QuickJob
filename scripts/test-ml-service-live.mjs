import assert from "node:assert/strict";
import env from "@next/env";

env.loadEnvConfig(process.cwd());
const base = (process.env.ML_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const key = process.env.ML_INTERNAL_API_KEY;
assert(key, "ML_INTERNAL_API_KEY absente");
const headers = { "Content-Type": "application/json", "X-Internal-API-Key": key };
async function post(path, payload) {
  const response = await fetch(base + path, { method: "POST", headers, body: JSON.stringify(payload) });
  const body = await response.json();
  assert.equal(response.status, 200, `${path}: ${response.status} ${JSON.stringify(body)}`);
  return body;
}
const readyResponse = await fetch(base + "/ready");
assert.equal(readyResponse.status, 200);
const ready = await readyResponse.json();
assert.equal(ready.ready, true);
assert.equal(ready.models.skill_extractor, true);
assert.equal(ready.models.semantic_matcher, true);

const start = new Date(Date.now() + 3 * 86_400_000).toISOString();
const end = new Date(Date.now() + 3 * 86_400_000 + 4 * 3_600_000).toISOString();
const worker = id => ({ id, city: "Tunis", suspended: false, recommendation_opt_in: true, skills: ["Support informatique", "Service client"], preferences: ["Informatique"], experiences: [{ title: "Technicien support", category: "Informatique", description: "Support utilisateurs et gestion de tickets" }], availabilities: [{ start_at: start, end_at: end, kind: "AVAILABLE" }], engagements: [] });
const mission = { id: "mission-live", title: "Support informatique", description: "Assurer le support utilisateurs et gérer les tickets", status: "PUBLISHED", category: "Informatique", city: "Tunis", start_at: start, end_at: end, capacity: 2, accepted_count: 0, required_skills: ["Support informatique"], optional_skills: ["Service client"] };

const extraction = await post("/api/v1/skills/extract", { text: "Technicien support informatique, gestion de tickets et assistance aux utilisateurs.", top_k: 5 });
assert.equal(extraction.human_confirmation_required, true);
assert(extraction.top_candidates.length > 0);
const missions = await post("/api/v1/matching/missions", { worker: worker("worker-live"), missions: [mission], top_k: 5 });
assert.equal(missions.scenario, "missions"); assert.equal(missions.results[0]?.item_id, mission.id);
const candidates = await post("/api/v1/matching/candidates", { mission, candidates: [worker("candidate-live")], top_k: 5 });
assert.equal(candidates.scenario, "candidates"); assert.equal(candidates.results[0]?.item_id, "candidate-live");
const replacements = await post("/api/v1/matching/replacements", { mission, candidates: [worker("cancelled-live"), worker("replacement-live")], cancelled_worker_id: "cancelled-live", top_k: 5 });
assert.equal(replacements.scenario, "replacements"); assert.equal(replacements.results[0]?.item_id, "replacement-live");

console.log(JSON.stringify({ ready, extraction: extraction.top_candidates.length, mission_recommendations: missions.results.length, candidate_rankings: candidates.results.length, replacement_recommendations: replacements.results.length, model: missions.model }, null, 2));
