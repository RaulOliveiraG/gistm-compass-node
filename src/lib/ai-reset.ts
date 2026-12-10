import { prisma } from "@/lib/prisma";
import { applyAutomaticNotApplicable, applyCriterionNotApplicable } from "@/lib/applicability";

/**
 * Zera a avaliação da IA de um requisito ou da estrutura inteira, no ciclo
 * ativo, para começar de novo.
 *
 * Apaga: a sugestão da IA do requisito, a tabela de critérios sugerida e as
 * evidências que a IA vinculou. Não apaga: documentos, evidências vinculadas
 * por pessoas, planos de ação, comentários e o histórico de revisões e a
 * trilha de auditoria (que registra o reset).
 *
 * `keepValidated`:
 * - true (padrão): requisitos e critérios validados por uma pessoa ficam como
 *   estão (só a sugestão da IA deles é limpa), e as evidências deles ficam.
 * - false: tudo volta a "sem análise", inclusive as decisões validadas.
 *
 * Depois do reset, as marcações "Não se aplica" que vêm do perfil da estrutura
 * (regras, não IA) são refeitas.
 */
export async function resetAiAssessment(opts: {
  installationId: string;
  cycleId: string;
  requirementIds?: string[];
  keepValidated: boolean;
  actor: string;
}): Promise<{ reset: number; kept: number }> {
  const { installationId, cycleId, keepValidated, actor } = opts;
  const assessments = await prisma.assessment.findMany({
    where: {
      installationId,
      cycleId,
      ...(opts.requirementIds ? { requirementId: { in: opts.requirementIds } } : {}),
    },
    select: { id: true, requirementId: true, status: true },
  });
  const kept = keepValidated ? assessments.filter((a) => a.status === "VALIDADO") : [];
  const keptIds = new Set(kept.map((a) => a.id));
  const toReset = assessments.filter((a) => !keptIds.has(a.id));

  const aiFields = {
    aiClassification: null,
    aiRobustness: null,
    aiCriticality: null,
    aiInfoSufficiency: null,
    aiJustification: null,
    aiConfidence: null,
  };

  await prisma.$transaction([
    // Requisitos que voltam do zero: sem sugestão e sem decisão.
    prisma.assessment.updateMany({
      where: { id: { in: toReset.map((a) => a.id) } },
      data: {
        ...aiFields,
        finalClassification: null,
        finalRobustness: null,
        finalCriticality: null,
        finalInfoSufficiency: null,
        finalJustification: null,
        status: "SUGESTAO_IA",
        reviewedBy: null,
        reviewedAt: null,
        reviewFlag: null,
        reviewFlagAt: null,
      },
    }),
    prisma.criterionAssessment.deleteMany({ where: { assessmentId: { in: toReset.map((a) => a.id) } } }),
    // Requisitos validados mantidos: só a sugestão da IA sai.
    prisma.assessment.updateMany({ where: { id: { in: [...keptIds] } }, data: aiFields }),
    prisma.criterionAssessment.deleteMany({
      where: { assessmentId: { in: [...keptIds] }, status: { not: "VALIDADO" } },
    }),
    prisma.criterionAssessment.updateMany({
      where: { assessmentId: { in: [...keptIds] }, status: "VALIDADO" },
      data: { aiClassification: null, aiEvidence: null, aiGap: null, aiAction: null },
    }),
    // Evidências que a IA vinculou (as dos requisitos mantidos ficam).
    prisma.evidence.deleteMany({
      where: {
        aiGenerated: true,
        requirementId: { in: toReset.map((a) => a.requirementId) },
        document: { installationId },
      },
    }),
    prisma.auditLog.createMany({
      data: assessments.map((a) => ({
        assessmentId: a.id,
        actor,
        action: "IA_ZERADA",
        note: keptIds.has(a.id)
          ? "Avaliação da IA zerada; a decisão validada foi mantida."
          : keepValidated
            ? "Avaliação da IA zerada; o requisito voltou a \"sem análise\"."
            : "Avaliação da IA e decisões validadas zeradas; o requisito voltou a \"sem análise\".",
      })),
    }),
  ]);

  // Refaz o que vem de regra (perfil da estrutura), não de IA.
  const installation = await prisma.installation.findUnique({
    where: { id: installationId },
    select: { phase: true },
  });
  if (installation) await applyAutomaticNotApplicable(installationId, installation.phase);
  await applyCriterionNotApplicable(installationId);

  return { reset: toReset.length, kept: kept.length };
}
