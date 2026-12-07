import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/api";
import { mlServiceStatus } from "@/lib/ml-service-client";

export const dynamic = "force-dynamic";

export const GET = protectedRoute(["RECRUTEUR", "TRAVAILLEUR", "ADMIN"], async () => {
  const status = await mlServiceStatus();
  return NextResponse.json({ status }, { headers: { "Cache-Control": "no-store, max-age=0" } });
});
