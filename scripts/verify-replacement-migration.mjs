import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
try {
  const [applications, offers, engagements, contracts, payments, integrity, foreignKeys, origins, invalidOffers, testUsers] = await Promise.all([
    db.application.count(),
    db.replacementOffer.count(),
    db.engagement.count(),
    db.engagementContract.count(),
    db.engagementPayment.count(),
    db.$queryRawUnsafe("PRAGMA integrity_check"),
    db.$queryRawUnsafe("PRAGMA foreign_key_check"),
    db.application.groupBy({ by: ["recruitmentOrigin"], _count: true }),
    db.replacementOffer.count({ where: { workerId: { lte: 0 } } }),
    db.user.findMany({ where: { OR: [{ email: { startsWith: "applications-" } }, { email: { startsWith: "replacement-" } }, { email: { startsWith: "audit-" } }] }, select: { id: true, email: true } }),
  ]);
  console.log(JSON.stringify({ counts: { applications, offers, engagements, contracts, payments }, integrity, foreignKeys, origins, invalidOffers, testUsers }, null, 2));
  if (integrity[0]?.integrity_check !== "ok" || foreignKeys.length || invalidOffers) process.exitCode = 1;
} finally {
  await db.$disconnect();
}
