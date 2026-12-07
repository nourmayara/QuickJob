import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const title = "Serveur événementiel — Test ML";
const date = new Date("2026-12-02T00:00:00.000Z");
const startAt = new Date("2026-12-02T13:00:00.000Z");
const endAt = new Date("2026-12-02T17:00:00.000Z");
const skillNames = ["Service en salle", "Prise de commandes", "Encaissement", "Hygiène alimentaire"];
const scenarios = [
  { slug: "tres-compatible-1", firstName: "Test ML", name: "Compatible Alpha", skills: skillNames, kind: "AVAILABLE" },
  { slug: "tres-compatible-2", firstName: "Test ML", name: "Compatible Beta", skills: skillNames, kind: "AVAILABLE" },
  { slug: "partiel-1", firstName: "Test ML", name: "Partiel Gamma", skills: skillNames.slice(0, 3), kind: "AVAILABLE" },
  { slug: "partiel-2", firstName: "Test ML", name: "Partiel Delta", skills: skillNames.slice(0, 2), kind: "AVAILABLE" },
  { slug: "sans-correspondance", firstName: "Test ML", name: "Sans Correspondance", skills: ["Support informatique", "Dépannage informatique"], kind: "AVAILABLE" },
  { slug: "indisponible", firstName: "Test ML", name: "Indisponible", skills: skillNames, kind: "UNAVAILABLE" },
];

const result = await db.$transaction(async tx => {
  const recruiter = await tx.user.findFirstOrThrow({ where: { role: "RECRUTEUR", firstName: "Ahmed", name: "Ahmed" }, select: { id: true } });
  const skills = await tx.skill.findMany({ where: { name: { in: [...new Set(scenarios.flatMap(item => item.skills))] } }, select: { id: true, key: true, name: true } });
  const skillsByName = new Map(skills.map(skill => [skill.name, skill]));
  for (const name of [...new Set(scenarios.flatMap(item => item.skills))]) if (!skillsByName.has(name)) throw new Error(`Compétence structurée introuvable : ${name}`);
  let mission = await tx.mission.findFirst({ where: { recruiterId: recruiter.id, title, date } });
  const missionData = { title, description: "Service en salle lors d’un événement à Nabeul. Prendre les commandes, encaisser et respecter les règles d’hygiène alimentaire.", status: "PUBLISHED", category: "Restauration", city: "Nabeul", address: "Nabeul", date, startTime: "14:00", endTime: "18:00", pay: 60, capacity: 2, skills: skillNames.join(", ") };
  mission = mission ? await tx.mission.update({ where: { id: mission.id }, data: missionData }) : await tx.mission.create({ data: { recruiterId: recruiter.id, ...missionData } });
  await tx.missionSkill.deleteMany({ where: { missionId: mission.id } });
  await tx.missionSkill.createMany({ data: skillNames.map(name => ({ missionId: mission.id, skillId: skillsByName.get(name).id, required: true, weight: 1 })) });
  const password = await bcrypt.hash("quickjob-test-ml-2026", 10);
  const candidates = [];
  for (const scenario of scenarios) {
    const email = `quickjob.ml.${scenario.slug}@example.invalid`;
    const worker = await tx.user.upsert({
      where: { email },
      update: { firstName: scenario.firstName, name: scenario.name, city: "Nabeul", suspended: false, recommendationOptIn: true },
      create: { email, password, role: "TRAVAILLEUR", phone: "+216 00000000", firstName: scenario.firstName, name: scenario.name, city: "Nabeul", recommendationOptIn: true },
    });
    await tx.workerSkill.deleteMany({ where: { workerId: worker.id } });
    await tx.workerSkill.createMany({ data: scenario.skills.map(name => ({ workerId: worker.id, skillId: skillsByName.get(name).id, source: "TEST_ML" })) });
    await tx.availability.deleteMany({ where: { workerId: worker.id, startAt: { lt: endAt }, endAt: { gt: startAt } } });
    await tx.availability.create({ data: { workerId: worker.id, startAt, endAt, kind: scenario.kind, note: `Scénario isolé ${title}` } });
    const application = await tx.application.upsert({ where: { missionId_workerId_recruitmentOrigin: { missionId: mission.id, workerId: worker.id, recruitmentOrigin: "CLASSIC" } }, update: { status: "PENDING", message: "Candidature isolée pour le test réel du classement ML." }, create: { missionId: mission.id, workerId: worker.id, status: "PENDING", recruitmentOrigin: "CLASSIC", message: "Candidature isolée pour le test réel du classement ML." } });
    candidates.push({ applicationId: application.id, workerId: worker.id, name: `${worker.firstName} ${worker.name}`, skills: scenario.skills, availability: scenario.kind });
  }
  return { missionId: mission.id, recruiterId: recruiter.id, candidates };
});

console.log(JSON.stringify(result, null, 2));
await db.$disconnect();
