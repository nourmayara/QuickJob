import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const migration = await readFile("prisma/migrations/20261205193000_electronic_contract_signatures/migration.sql");
const checksum = createHash("sha256").update(migration).digest("hex");
await prisma.$executeRawUnsafe(
  "UPDATE _prisma_migrations SET checksum = ? WHERE migration_name = ? AND finished_at IS NOT NULL",
  checksum, "20261205193000_electronic_contract_signatures",
);
const contracts = await prisma.engagementContract.findMany({ orderBy: { reference: "asc" } });
for (const contract of contracts) {
  const content = contract.content.replaceAll("\r\n", "\n").replaceAll("\r", "\n").normalize("NFC");
  const contentHash = createHash("sha256").update(Buffer.from(content, "utf8")).digest("hex");
  if (!contract.contentHash) await prisma.engagementContract.update({ where: { reference: contract.reference }, data: { contentHash } });
  if (await prisma.contractAuditEvent.count({ where: { contractReference: contract.reference, eventType: "CONTRACT_CREATED" } })) continue;
  const occurredAt = new Date();
  const id = randomUUID();
  const eventHash = createHash("sha256").update(JSON.stringify({ id, contractReference: contract.reference, eventType: "CONTRACT_CREATED", occurredAt: occurredAt.toISOString(), documentHash: contentHash, previousEventHash: null, legacy: true })).digest("hex");
  await prisma.contractAuditEvent.create({ data: { id, contractReference: contract.reference, eventType: "CONTRACT_CREATED", occurredAt, documentHash: contentHash, eventHash, metadata: JSON.stringify({ legacyBackfill: true, mode: contract.contractMode }) } });
}
console.log(JSON.stringify({ contracts: contracts.length, accepted: contracts.filter(item => item.acceptedAt).length, pending: contracts.filter(item => !item.acceptedAt).length, checksum }, null, 2));
await prisma.$disconnect();
