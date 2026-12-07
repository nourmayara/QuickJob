import type { Metadata } from "next";
import { requirePageRole } from "@/lib/authorization";
import WorkerShell from "@/components/worker/WorkerShell";
import prisma from "@/lib/prisma";
import { expirePendingApplications } from "@/lib/application-expiration";
import "@/app/recruteur/recruiter.css";
import "./worker.css";
import "@/app/premium-dashboard.css";
import "@/app/floating-shell.css";
export const metadata: Metadata = { title: "Mon espace travailleur | QuickJob", robots: { index: false, follow: false } };
export default async function WorkerLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole(["TRAVAILLEUR"]);
  await expirePendingApplications();
  const replacementInvitationCount = await prisma.replacementOffer.count({ where: { workerId: user.id, status: "PENDING" } });
  return <WorkerShell name={`${user.firstName} ${user.name}`.trim()} replacementInvitationCount={replacementInvitationCount}>{children}</WorkerShell>;
}
