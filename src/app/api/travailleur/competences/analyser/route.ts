import { NextResponse } from "next/server";
import { fail, protectedRoute } from "@/lib/api";
import { extractSkills, logMlFailure } from "@/lib/ml-service-client";
import { skillAnalysisSchema } from "@/lib/worker-validation";
import { ml1Enabled } from "@/lib/ml-features";

export const POST = protectedRoute(["TRAVAILLEUR"], async request => {
  if (!ml1Enabled()) return fail(503, "Les suggestions automatiques sont désactivées. Votre profil et vos compétences restent modifiables manuellement.");
  const parsed = skillAnalysisSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0].message);
  try {
    const result = await extractSkills(parsed.data.experience, 12);
    const aboveThreshold = result.top_candidates.filter(skill => skill.above_threshold).length;
    return NextResponse.json({
      skills: result.top_candidates.map(skill => ({ skillId: skill.skill_id, name: skill.name, confidence: skill.suggestion_score, aboveThreshold: skill.above_threshold, source: "ml" as const })),
      provider: "model-1",
      threshold: result.threshold,
      notice: aboveThreshold
        ? `${aboveThreshold} suggestion(s) au-dessus du seuil du modèle. Les autres candidats restent visibles mais ne sont pas présélectionnés.`
        : "Aucune prédiction ne dépasse le seuil du modèle. Les meilleurs candidats sont affichés sans être présélectionnés et doivent être vérifiés manuellement.",
      humanConfirmationRequired: true,
    });
  } catch (error) {
    logMlFailure("skill-extraction", error);
    return fail(503, "Le service de suggestions est temporairement indisponible. Votre profil reste modifiable manuellement.");
  }
});
