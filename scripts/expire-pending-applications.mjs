import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const parts = Object.fromEntries(formatter.formatToParts(new Date()).map(part => [part.type, part.value]));
const today = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
const result = await db.application.updateMany({
  where: { status: "PENDING", mission: { date: { not: null }, endTime: { not: null }, OR: [{ date: { lt: today } }, { date: today, endTime: { lte: `${parts.hour}:${parts.minute}` } }] } },
  data: { status: "EXPIRED" },
});
console.log(JSON.stringify({ expiredApplications: result.count, timeZone: "Africa/Tunis" }));
await db.$disconnect();
