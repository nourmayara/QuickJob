import { spawn } from "node:child_process";
import { resolve } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const node = process.execPath;
const mlUrl = (process.env.ML_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const children = new Set();
let ml;
let next;
let maintenance;
let closing = false;
let restartTimer;

const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
function spawnProcess(command, args) {
  const child = spawn(command, args, { stdio: "inherit", env: process.env });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}
function spawnMl() {
  console.log(`[dev:all] Démarrage FastAPI (${mlUrl})…`);
  const child = spawnProcess(node, [resolve("scripts/start-ml-service.mjs")]);
  ml = child;
  child.once("exit", code => {
    if (closing || ml !== child) return;
    console.error(`[dev:all] FastAPI arrêté (code ${code ?? "inconnu"}). Redémarrage dans 2 s…`);
    restartTimer = setTimeout(() => { if (!closing) spawnMl(); }, 2_000);
  });
  return child;
}
async function waitForModels(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = "injoignable";
  while (!closing && Date.now() < deadline) {
    try {
      const response = await fetch(`${mlUrl}/ready`, { cache: "no-store", signal: AbortSignal.timeout(2_000) });
      if (response.ok) {
        const state = await response.json();
        lastStatus = state.status || (state.ready ? "ready" : "loading");
        if (state.ready && state.models?.skill_extractor && state.models?.semantic_matcher) {
          console.log(`[dev:all] FastAPI prêt, modèles chargés en ${state.startup_ms ?? "?"} ms.`);
          return;
        }
        if (state.status === "error") throw new Error(`échec du chargement (${state.load_error || "inconnu"})`);
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("échec du chargement")) throw error;
    }
    await delay(500);
  }
  throw new Error(`FastAPI non prêt après ${timeoutMs / 1000} s (dernier état: ${lastStatus}).`);
}
function stop(code = 0) {
  if (closing) return;
  closing = true;
  if (restartTimer) clearTimeout(restartTimer);
  for (const child of children) {
    if (process.platform === "win32" && child.pid) spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    else child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 1_000).unref();
}

try {
  spawnMl();
  await waitForModels();
  next = spawnProcess(node, [resolve("node_modules/next/dist/bin/next"), "dev", "--turbopack"]);
  next.once("exit", code => { if (!closing) stop(code ?? 0); });
  if ((process.env.CRON_SECRET || "").length >= 32) {
    maintenance = spawnProcess(node, [resolve("scripts/temporal-maintenance-worker.mjs")]);
    maintenance.once("exit", code => { if (!closing) stop(code ?? 1); });
  } else {
    console.warn("[dev:all] Maintenance temporelle non démarrée : CRON_SECRET local absent ou trop court.");
  }
} catch (error) {
  console.error(`[dev:all] ${error instanceof Error ? error.message : String(error)}`);
  stop(1);
}

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
