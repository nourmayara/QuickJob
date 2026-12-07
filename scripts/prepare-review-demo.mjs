import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const prefix = "[DEMO AVIS]";
const password = "QuickJob-Avis-2026!";
const emails = {
  recruiter: "demo-avis-recruteur@quickjob.local",
  worker: "demo-avis-travailleur@quickjob.local",
  observerRecruiter: "demo-avis-recruteur-observateur@quickjob.local",
  observerWorker: "demo-avis-travailleur-observateur@quickjob.local",
};
const titles = {
  completed: `${prefix} Accueil événementiel terminé`,
  open: `${prefix} Accueil salon — mission ouverte`,
  observer: `${prefix} Renfort boutique — candidature à examiner`,
};

const dayMs = 24 * 60 * 60 * 1000;
const tunisToday = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);
const shiftDate = (days) => new Date(`${tunisToday}T00:00:00.000Z`).getTime() + days * dayMs;
const dateOnly = (days) => new Date(shiftDate(days)).toISOString().slice(0, 10);
const missionDate = (days) => new Date(`${dateOnly(days)}T00:00:00.000Z`);
const tunisInstant = (days, time) => new Date(`${dateOnly(days)}T${time}:00+01:00`);

async function upsertUser(tx, { email, role, firstName, name, phone, companyName = null, bio }) {
  const passwordHash = await bcrypt.hash(password, 12);
  const common = {
    email,
    password: passwordHash,
    role,
    firstName,
    name,
    phone,
    city: "Tunis",
    suspended: false,
    bio,
    recommendationOptIn: role === "TRAVAILLEUR",
    ...(role === "RECRUTEUR"
      ? { recruiterType: "COMPANY", companyName, sector: "Événementiel et services" }
      : { skills: "Accueil, service client, organisation", experience: `${prefix} Profil destiné à la démonstration des avis.`, languages: "Français, Arabe" }),
  };
  const user = await tx.user.upsert({
    where: { email },
    update: common,
    create: common,
  });
  if (role === "RECRUTEUR") {
    await tx.recruiterVerification.upsert({
      where: { userId: user.id },
      update: { status: "APPROUVE", decidedAt: new Date(), refusalReason: null, legacy: false },
      create: { userId: user.id, status: "APPROUVE", requestedAt: new Date(), decidedAt: new Date() },
    });
  }
  return user;
}

async function upsertMission(tx, recruiterId, title, data) {
  const existing = await tx.mission.findFirst({ where: { recruiterId, title }, select: { id: true } });
  if (existing) return tx.mission.update({ where: { id: existing.id }, data });
  return tx.mission.create({ data: { recruiterId, title, ...data } });
}

function contractContent({ reference, party, mission, actor, amount }) {
  return [
    `${prefix} Contrat électronique de démonstration`,
    `Référence ${reference}`,
    `Partie : ${actor.firstName} ${actor.name} (${actor.email}) — ${party}`,
    `Mission #${mission.id} — ${mission.title}`,
    `Lieu : ${mission.address}, ${mission.city}`,
    `Créneau : ${dateOnly(-1)}, de ${mission.startTime} à ${mission.endTime} (Africa/Tunis)`,
    `Rémunération du travailleur : ${(amount / 1000).toFixed(3)} TND`,
    "Le check-in et le check-out confirment la présence et la réalisation effective de la mission.",
    "Donnée locale de démonstration : aucune opération Stripe réelle n'est associée à ce contrat.",
  ].join("\n\n");
}

try {
  const before = {
    users: await db.user.count(),
    missions: await db.mission.count(),
    applications: await db.application.count(),
    reviews: await db.review.count(),
  };

  const result = await db.$transaction(async (tx) => {
    const recruiter = await upsertUser(tx, {
      email: emails.recruiter, role: "RECRUTEUR", firstName: "Nadia", name: "Ben Salem",
      phone: "+216 71 900 201", companyName: `${prefix} Horizon Events`,
      bio: `${prefix} Recruteur principal du scénario d'évaluation réciproque.`,
    });
    const worker = await upsertUser(tx, {
      email: emails.worker, role: "TRAVAILLEUR", firstName: "Amira", name: "Trabelsi",
      phone: "+216 71 900 202", bio: `${prefix} Travailleur principal du scénario d'évaluation réciproque.`,
    });
    const observerRecruiter = await upsertUser(tx, {
      email: emails.observerRecruiter, role: "RECRUTEUR", firstName: "Karim", name: "Mansour",
      phone: "+216 71 900 203", companyName: `${prefix} Boutique Jasmin`,
      bio: `${prefix} Recruteur observateur servant à consulter la réputation du travailleur.`,
    });
    const observerWorker = await upsertUser(tx, {
      email: emails.observerWorker, role: "TRAVAILLEUR", firstName: "Youssef", name: "Gharbi",
      phone: "+216 71 900 204", bio: `${prefix} Travailleur observateur servant à consulter la réputation du recruteur.`,
    });

    const completedMission = await upsertMission(tx, recruiter.id, titles.completed, {
      description: `${prefix} Collaboration entièrement réalisée et validée, prête pour un dépôt manuel des deux avis.`,
      status: "COMPLETED", category: "Événementiel", city: "Tunis", address: "Centre urbain nord, Tunis",
      date: missionDate(-1), startTime: "09:00", endTime: "12:00", pay: 75, capacity: 1,
      skills: "Accueil, service client, organisation",
    });
    const openMission = await upsertMission(tx, recruiter.id, titles.open, {
      description: `${prefix} Mission ouverte permettant au second travailleur de consulter la réputation du recruteur avant de postuler.`,
      status: "PUBLISHED", category: "Événementiel", city: "Tunis", address: "Parc des expositions, Tunis",
      date: missionDate(7), startTime: "09:00", endTime: "13:00", pay: 80, capacity: 2,
      skills: "Accueil, orientation, service client",
    });
    const observerMission = await upsertMission(tx, observerRecruiter.id, titles.observer, {
      description: `${prefix} Mission du recruteur observateur avec une candidature en attente du travailleur principal.`,
      status: "PUBLISHED", category: "Commerce", city: "Tunis", address: "Les Berges du Lac, Tunis",
      date: missionDate(10), startTime: "14:00", endTime: "18:00", pay: 70, capacity: 1,
      skills: "Accueil, service client, organisation",
    });

    const completedApplication = await tx.application.upsert({
      where: { missionId_workerId_recruitmentOrigin: { missionId: completedMission.id, workerId: worker.id, recruitmentOrigin: "CLASSIC" } },
      update: { status: "ACCEPTED", message: `${prefix} Candidature acceptée et mission effectuée.`, cancelledBy: null, cancelledAt: null, cancelledFromStatus: null },
      create: { missionId: completedMission.id, workerId: worker.id, recruitmentOrigin: "CLASSIC", status: "ACCEPTED", message: `${prefix} Candidature acceptée et mission effectuée.` },
    });
    const pendingApplication = await tx.application.upsert({
      where: { missionId_workerId_recruitmentOrigin: { missionId: observerMission.id, workerId: worker.id, recruitmentOrigin: "CLASSIC" } },
      update: { status: "PENDING", message: `${prefix} Candidature en attente pour tester « Voir plus ».`, cancelledBy: null, cancelledAt: null, cancelledFromStatus: null },
      create: { missionId: observerMission.id, workerId: worker.id, recruitmentOrigin: "CLASSIC", status: "PENDING", message: `${prefix} Candidature en attente pour tester « Voir plus ».` },
    });

    const reviews = await tx.review.findMany({ where: { applicationId: completedApplication.id }, select: { id: true } });
    assert.equal(reviews.length, 0, `La collaboration de démonstration possède déjà ${reviews.length} avis : aucun avis n'a été supprimé.`);

    const workerMillimes = Math.round((completedMission.pay ?? 75) * 1000);
    const commissionBps = 2000;
    const commissionMillimes = Math.round(workerMillimes * commissionBps / 10000);
    const checkedInAt = tunisInstant(-1, "09:00");
    const validatedAt = tunisInstant(-1, "12:00");
    const existingEngagement = await tx.engagement.findUnique({ where: { applicationId: completedApplication.id } });
    const engagementData = {
      status: "AWAITING_PAYMENT", currency: "TND", workerMillimes, commissionBps,
      commissionMillimes, totalMillimes: workerMillimes + commissionMillimes,
      startAt: checkedInAt, endAt: validatedAt, confirmedAt: tunisInstant(-2, "12:00"),
      checkedInAt, checkedOutAt: validatedAt, completedAt: validatedAt, validatedAt,
      validationDueAt: validatedAt, paymentDueAt: new Date(validatedAt.getTime() + 48 * 60 * 60 * 1000),
      validationReminderAt: null, paymentReminderAt: null, reviewInvitedAt: null,
    };
    const engagement = existingEngagement
      ? await tx.engagement.update({ where: { id: existingEngagement.id }, data: engagementData })
      : await tx.engagement.create({ data: { applicationId: completedApplication.id, ...engagementData } });

    for (const [party, actor] of [["RECRUTEUR", recruiter], ["TRAVAILLEUR", worker]]) {
      const current = await tx.engagementContract.findFirst({ where: { engagementId: engagement.id, party } });
      const reference = current?.reference ?? randomUUID();
      const data = {
        engagementId: engagement.id, party, acceptedAt: tunisInstant(-2, "13:00"),
        content: contractContent({ reference, party, mission: completedMission, actor, amount: workerMillimes }),
      };
      if (current) await tx.engagementContract.update({ where: { reference }, data });
      else await tx.engagementContract.create({ data: { reference, ...data } });
    }

    return { recruiter, worker, observerRecruiter, observerWorker, completedMission, openMission, observerMission, completedApplication, pendingApplication, engagement };
  });

  const after = {
    users: await db.user.count(),
    missions: await db.mission.count(),
    applications: await db.application.count(),
    reviews: await db.review.count(),
  };
  assert.equal(after.reviews, before.reviews, "Le nombre total d'avis existants doit rester inchangé");

  const verified = await db.application.findUniqueOrThrow({
    where: { id: result.completedApplication.id },
    include: { mission: true, engagement: { include: { contracts: true } }, reviews: true },
  });
  assert.equal(verified.status, "ACCEPTED");
  assert.equal(verified.mission.status, "COMPLETED");
  assert.equal(verified.engagement?.contracts.length, 2);
  assert(verified.engagement?.contracts.every((contract) => contract.acceptedAt));
  assert(verified.engagement?.checkedInAt && verified.engagement?.checkedOutAt && verified.engagement?.validatedAt);
  assert.equal(verified.engagement.checkedOutAt.getTime(), verified.engagement.completedAt?.getTime());
  assert.equal(verified.engagement.checkedOutAt.getTime(), verified.engagement.validatedAt.getTime());
  assert.equal(verified.reviews.length, 0);
  assert(verified.engagement.validatedAt.getTime() + 14 * dayMs > Date.now());
  const demoUsers = await db.user.findMany({ where: { email: { in: Object.values(emails) } }, select: { email: true, password: true, suspended: true } });
  assert.equal(demoUsers.length, 4);
  assert(demoUsers.every((user) => !user.suspended));
  assert((await Promise.all(demoUsers.map((user) => bcrypt.compare(password, user.password)))).every(Boolean));
  const integrity = await db.$queryRawUnsafe("PRAGMA integrity_check");
  assert.deepEqual(integrity, [{ integrity_check: "ok" }]);

  console.log(JSON.stringify({
    password,
    accounts: {
      recruiter: { id: result.recruiter.id, email: result.recruiter.email },
      worker: { id: result.worker.id, email: result.worker.email },
      observerRecruiter: { id: result.observerRecruiter.id, email: result.observerRecruiter.email },
      observerWorker: { id: result.observerWorker.id, email: result.observerWorker.email },
    },
    completedCollaboration: {
      missionId: result.completedMission.id, applicationId: result.completedApplication.id, engagementId: result.engagement.id,
      validatedAt: verified.engagement.validatedAt.toISOString(), reviewDeadlineAt: new Date(verified.engagement.validatedAt.getTime() + 14 * dayMs).toISOString(),
      contracts: verified.engagement.contracts.map((contract) => ({ party: contract.party, reference: contract.reference, acceptedAt: contract.acceptedAt?.toISOString() })),
      initialReviews: verified.reviews.length,
    },
    reputationChecks: {
      recruiterOpenMissionId: result.openMission.id,
      observerMissionId: result.observerMission.id,
      pendingApplicationId: result.pendingApplication.id,
    },
    verification: { databaseIntegrity: "ok", credentialsVerified: true },
    preserved: { before, after },
  }, null, 2));
} finally {
  await db.$disconnect();
}
