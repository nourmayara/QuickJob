import "server-only";
import { z, type ZodType } from "zod";
import { matchingResponseSchema, mlMissionSchema, mlWorkerSchema, readyResponseSchema, skillResponseSchema, type MlMission, type MlWorker } from "./ml-service-types";
import { ml1Enabled, ml2Enabled } from "./ml-features";

export class MlServiceError extends Error {
  constructor(public readonly kind: "configuration" | "authentication" | "invalid-request" | "loading" | "unavailable" | "timeout" | "invalid-response", message: string) { super(message); this.name = "MlServiceError"; }
}

const inflight = new Map<string, Promise<unknown>>();
const serviceUrl = () => (process.env.ML_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const retryDelays = [0, 350, 900] as const;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const matchingTimeoutMs = () => {
  const configured = Number(process.env.ML_REQUEST_TIMEOUT_MS || "60000");
  return Number.isFinite(configured) ? Math.min(Math.max(Math.trunc(configured), 15_000), 120_000) : 60_000;
};

async function request<T>(path: string, schema: ZodType<T>, init: RequestInit = {}, timeoutMs = 8_000): Promise<T> {
  const apiKey = process.env.ML_INTERNAL_API_KEY?.trim();
  if (!apiKey) throw new MlServiceError("configuration", "ML_INTERNAL_API_KEY absente");
  const body = typeof init.body === "string" ? init.body : "";
  const key = `${init.method || "GET"}:${path}:${body}`;
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const pending = (async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
      if (retryDelays[attempt]) await sleep(retryDelays[attempt]);
      try {
        const response = await fetch(`${serviceUrl()}${path}`, { ...init, headers: { "Content-Type": "application/json", "X-Internal-API-Key": apiKey, ...init.headers }, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
        if (!response.ok) {
          const detail = (await response.text()).slice(0, 300).replace(/\s+/g, " ").trim();
          const requestId = response.headers.get("x-request-id");
          const loading = response.status === 503 && /models are not ready/i.test(detail);
          const kind = loading ? "loading" : [401, 403].includes(response.status) ? "authentication" : response.status < 500 ? "invalid-request" : "unavailable";
          const error = new MlServiceError(kind, `Service ML ${path} HTTP ${response.status}${requestId ? ` [${requestId}]` : ""}${detail ? `: ${detail}` : ""}`);
          if (response.status < 500) throw error;
          lastError = error;
          continue;
        }
        const parsed = schema.safeParse(await response.json());
        if (!parsed.success) throw new MlServiceError("invalid-response", "Contrat de réponse ML invalide");
        return parsed.data;
      } catch (error) {
        if (error instanceof MlServiceError && ["configuration", "authentication", "invalid-request", "invalid-response"].includes(error.kind)) throw error;
        if (error instanceof DOMException && error.name === "TimeoutError") throw new MlServiceError("timeout", `Délai dépassé pour ${serviceUrl()}${path} (${timeoutMs} ms)`);
        lastError = error;
      }
    }
    if (lastError instanceof MlServiceError) throw lastError;
    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    throw new MlServiceError("unavailable", `Service ML injoignable sur ${serviceUrl()}${path}: ${detail}`);
  })();
  inflight.set(key, pending);
  try { return await pending; } finally { if (inflight.get(key) === pending) inflight.delete(key); }
}

export async function mlReady() { return request("/ready", readyResponseSchema, {}, 2_000); }
export async function mlServiceStatus(): Promise<"ready" | "loading" | "unavailable" | "disabled"> {
  if (!ml2Enabled()) return "disabled";
  try {
    const state = await mlReady();
    return state.ready ? "ready" : state.status === "error" ? "unavailable" : "loading";
  } catch {
    return "unavailable";
  }
}
export async function extractSkills(text: string, topK = 12) {
  if (!ml1Enabled()) throw new MlServiceError("configuration", "ML 1 désactivé par configuration");
  return request("/api/v1/skills/extract", skillResponseSchema, { method: "POST", body: JSON.stringify({ text, top_k: Math.min(Math.max(topK, 1), 20) }) }, 8_000);
}
export async function matchMissions(worker: MlWorker, missions: MlMission[], topK: number) {
  if (!ml2Enabled()) throw new MlServiceError("configuration", "ML 2 désactivé par configuration");
  const payload = z.object({ worker: mlWorkerSchema, missions: z.array(mlMissionSchema).max(500), top_k: z.number().int().min(1).max(20) }).parse({ worker, missions, top_k: Math.min(Math.max(topK, 1), 20) });
  return request("/api/v1/matching/missions", matchingResponseSchema, { method: "POST", body: JSON.stringify(payload) }, matchingTimeoutMs());
}
export async function matchCandidates(mission: MlMission, candidates: MlWorker[], topK: number) {
  if (!ml2Enabled()) throw new MlServiceError("configuration", "ML 2 désactivé par configuration");
  const payload = z.object({ mission: mlMissionSchema, candidates: z.array(mlWorkerSchema).max(500), top_k: z.number().int().min(1).max(20) }).parse({ mission, candidates, top_k: Math.min(Math.max(topK, 1), 20) });
  return request("/api/v1/matching/candidates", matchingResponseSchema, { method: "POST", body: JSON.stringify(payload) }, matchingTimeoutMs());
}
export async function matchReplacements(mission: MlMission, candidates: MlWorker[], cancelledWorkerId: string, topK: number) {
  if (!ml2Enabled()) throw new MlServiceError("configuration", "ML 2 désactivé par configuration");
  const payload = z.object({ mission: mlMissionSchema, candidates: z.array(mlWorkerSchema).max(500), cancelled_worker_id: z.string().min(1).max(128), top_k: z.number().int().min(1).max(20) }).parse({ mission, candidates, cancelled_worker_id: cancelledWorkerId, top_k: Math.min(Math.max(topK, 1), 20) });
  return request("/api/v1/matching/replacements", matchingResponseSchema, { method: "POST", body: JSON.stringify(payload) }, matchingTimeoutMs());
}

export function logMlFailure(scope: string, error: unknown) {
  console.warn("Service ML indisponible", { scope, kind: error instanceof MlServiceError ? error.kind : "unexpected", message: error instanceof Error ? error.message : String(error) });
}
