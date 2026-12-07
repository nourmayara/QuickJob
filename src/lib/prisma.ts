import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const prisma =
  globalForPrisma.prisma ??
  (process.env.NODE_ENV === "production" && process.env.QUICKJOB_ISOLATED_TEST_DB !== "1"
    ? new PrismaClient({ adapter: new PrismaLibSQL({
        url: requireEnvironment("TURSO_DATABASE_URL"),
        authToken: requireEnvironment("TURSO_AUTH_TOKEN"),
      }, { timestampFormat: "unixepoch-ms" }) })
    : new PrismaClient());

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export default prisma;

function requireEnvironment(name: "TURSO_DATABASE_URL" | "TURSO_AUTH_TOKEN") {
  const value = process.env[name];
  if (!value) throw new Error(`${name} doit être défini en production`);
  return value;
}
