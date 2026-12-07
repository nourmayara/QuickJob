import env from "@next/env";

env.loadEnvConfig(process.cwd());
const secret = process.env.CRON_SECRET?.trim();
const baseUrl = (process.env.TEMPORAL_MAINTENANCE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const intervalMs = Math.max(30_000, Number(process.env.TEMPORAL_MAINTENANCE_INTERVAL_MS) || 60_000);
if (!secret || secret.length < 32) throw new Error("CRON_SECRET doit contenir au moins 32 caractères.");

let running = false;
async function execute() {
  if (running) return;
  running = true;
  try {
    const response = await fetch(`${baseUrl}/api/internal/temporal-maintenance`, { headers: { authorization: `Bearer ${secret}` } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    console.log(`[maintenance temporelle] candidatures=${result.expiredApplications ?? 0}, missions=${result.closedMissions ?? 0}, avis publiés=${result.publishedReviews ?? 0}, invitations avis=${result.reviewInvitations ?? 0}, exécution=${result.executedAt ?? "inconnue"}`);
  } catch (error) {
    console.error(`[maintenance temporelle] échec: ${error instanceof Error ? error.message : "erreur inconnue"}`);
  } finally { running = false; }
}

const initial = setTimeout(() => void execute(), 5_000);
const timer = setInterval(() => void execute(), intervalMs);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { clearTimeout(initial); clearInterval(timer); process.exit(0); });
