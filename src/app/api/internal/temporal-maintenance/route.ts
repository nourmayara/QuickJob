import { refreshTemporalStatuses } from "@/lib/application-expiration";

export const dynamic = "force-dynamic";

async function run(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Accès interdit" }, { status: 403 });
  }
  const result = await refreshTemporalStatuses();
  return Response.json({ ok: true, expiredApplications: result.applications.count, closedMissions: result.missions.count, publishedReviews: result.reviews.published, reviewInvitations: result.reviews.invited, executedAt: new Date().toISOString() });
}

export const GET = run;
export const POST = run;
