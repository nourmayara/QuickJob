import prisma from "@/lib/prisma";
import HomeExperience from "@/components/home/HomeExperience";
import "@/components/home/home-premium.css";
import { upcomingPublishedMissionWhere } from "@/lib/worker-data";

export const dynamic = "force-dynamic";

async function getHomeFacts() {
  const [missionCount, workers, recruiters, categories, missions] = await Promise.all([
    prisma.mission.count({ where: upcomingPublishedMissionWhere() }),
    prisma.user.count({ where: { role: "TRAVAILLEUR", suspended: false } }),
    prisma.user.count({ where: { role: "RECRUTEUR", suspended: false, recruiterVerification: { is: { status: "APPROUVE" } } } }),
    prisma.category.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { name: true, key: true } }),
    prisma.mission.findMany({ where: upcomingPublishedMissionWhere(), orderBy: { createdAt: "desc" }, take: 4, select: { id: true, title: true, category: true, city: true, date: true, startTime: true, endTime: true, pay: true, recruiter: { select: { companyName: true, firstName: true, name: true } } } }),
  ]);
  return { missionCount, workers, recruiters, categories, missions: missions.map(mission => ({ ...mission, date: mission.date?.toISOString() ?? null })) };
}

export default async function Home() {
  return <HomeExperience facts={await getHomeFacts()} />;
}
