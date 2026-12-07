import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient(), base = process.env.TEST_BASE_URL || "http://127.0.0.1:3200", stamp = Date.now();
let user;
try {
  const registered = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Fallback", firstName: "ML", email: `ml-unavailable-${stamp}@example.invalid`, phone: "+216 12345678", password: "test-password123", confirmPassword: "test-password123", acceptTerms: true, role: "TRAVAILLEUR" }) });
  assert.equal(registered.status, 201); user = await registered.json(); const cookie = registered.headers.get("set-cookie").split(";")[0];
  const extraction = await fetch(base + "/api/travailleur/competences/analyser", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ experience: "Technicien support informatique et gestion de tickets pendant deux ans." }) });
  assert.equal(extraction.status, 503); assert((await extraction.json()).error.includes("désactivées"));
  const recommendations = await fetch(base + "/api/travailleur/recommandations", { headers: { Cookie: cookie } }); assert.equal(recommendations.status, 200); assert.deepEqual(await recommendations.json(), []);
  const marketplace = await fetch(base + "/dashboard/travailleur/missions", { headers: { Cookie: cookie } }); assert.equal(marketplace.status, 200);
  console.log("FastAPI arrêté : erreur ML contrôlée, recommandations vides et marketplace classique disponible.");
} finally {
  if (user) { await db.session.deleteMany({ where: { userId: user.id } }); await db.notification.deleteMany({ where: { userId: user.id } }); await db.user.delete({ where: { id: user.id } }); }
  await db.$disconnect();
}
