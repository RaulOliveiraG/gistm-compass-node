import { prisma } from "@/lib/prisma";
import type { InstallationPhase } from "@prisma/client";
import { POST_FAILURE_ONLY } from "@/lib/assessment-rubric";
import { criterionNotApplicable, profileReason, isProfileReason } from "@/lib/criterion-applicability";

/**
 * "Não se aplica" automático (item 12).
 *
 * Requisitos que valem só para estruturas EXISTENTES não se aplicam a uma
 * estrutura cadastrada como nova ou em construção. Na numeração oficial, só o
 * 4.7 é inteiro assim; os demais casos (3.2b, 5.7d–f…) são critérios e ficam
 * em `criterion-applicability.ts`.
 */
export const ONLY_EXISTING_FACILITIES = ["4.7"];

export const NEW_PHASES: InstallationPhase[] = ["NOVA", "EM_CONSTRUCAO"];

export const PHASE_LABELS: Record<InstallationPhase, string> = {
  NOVA: "Nova (em projeto)",
  EM_CONSTRUCAO: "Em construção",
  OPERACAO: "Em operação",
  INATIVA: "Inativa",
  FECHAMENTO: "Em fechamento / fechada",
};

const AUTO_NOTE =
  "Marcado automaticamente como \"Não se aplica\": o requisito vale só para estruturas existentes, " +
  "e esta estrutura está cadastrada como nova ou em construção. Confirme na validação.";

/**
 * Aplica (ou desfaz) o "Não se aplica" automático no ciclo ativo da estrutura.
 *
 * A marcação entra como SUGESTÃO (campos ai*), não como decisão final: a
 * regra da plataforma de que nada vira decisão sem validação humana continua
 * valendo. Avaliações já validadas por uma pessoa nunca são alteradas.
 */
export async function applyAutomaticNotApplicable(installationId: string, phase: InstallationPhase) {
  const cycle = await prisma.cycle.findFirst({
    where: { installationId },
    orderBy: { startedAt: "desc" },
  });
  if (!cycle) return 0;

  let changed = await applyPostFailureNotApplicable(installationId, cycle.id);

  const requirements = await prisma.requirement.findMany({
    where: { code: { in: ONLY_EXISTING_FACILITIES } },
    select: { id: true },
  });

  for (const req of requirements) {
    const existing = await prisma.assessment.findUnique({
      where: {
        requirementId_installationId_cycleId: {
          requirementId: req.id,
          installationId,
          cycleId: cycle.id,
        },
      },
    });
    if (existing?.status === "VALIDADO") continue;

    if (NEW_PHASES.includes(phase)) {
      const data = {
        aiClassification: "NAO_SE_APLICA" as const,
        aiCriticality: "NAO_SE_APLICA" as const,
        aiRobustness: null,
        aiInfoSufficiency: "SUFICIENTE" as const,
        aiJustification: AUTO_NOTE,
        aiConfidence: 1,
        status: "EM_REVISAO" as const,
      };
      const saved = existing
        ? await prisma.assessment.update({ where: { id: existing.id }, data })
        : await prisma.assessment.create({
            data: { requirementId: req.id, installationId, cycleId: cycle.id, ...data },
          });
      await prisma.auditLog.create({
        data: {
          assessmentId: saved.id,
          actor: "Regra automática",
          action: "NAO_SE_APLICA_AUTOMATICO",
          note: "Estrutura nova ou em construção.",
        },
      });
      changed++;
    } else if (existing && existing.aiJustification === AUTO_NOTE) {
      // A estrutura deixou de ser nova: remove só a marcação automática.
      await prisma.assessment.update({
        where: { id: existing.id },
        data: {
          aiClassification: null,
          aiCriticality: null,
          aiInfoSufficiency: null,
          aiJustification: null,
          aiConfidence: null,
          status: "SUGESTAO_IA",
        },
      });
      changed++;
    }
  }
  return changed;
}

const POST_FAILURE_NOTE =
  "Marcado automaticamente como \"Não se aplica\": requisito de recuperação pós-falha, que só se " +
  "aplica depois de uma falha catastrófica. Confirme na validação.";

/**
 * Requisitos de recuperação pós-falha (14.2 a 14.5) entram como "Não se
 * aplica" sugerido em qualquer fase. Mesma regra: só sugestão, e avaliações
 * validadas não mudam.
 */
async function applyPostFailureNotApplicable(installationId: string, cycleId: string) {
  const installation = await prisma.installation.findUnique({
    where: { id: installationId },
    select: { catastrophicFailure: true },
  });
  // Se já houve ruptura catastrófica, a recuperação pós-falha se aplica.
  if (installation?.catastrophicFailure === true) return 0;
  const requirements = await prisma.requirement.findMany({
    where: { code: { in: POST_FAILURE_ONLY } },
    select: { id: true },
  });
  let changed = 0;
  for (const req of requirements) {
    const existing = await prisma.assessment.findUnique({
      where: { requirementId_installationId_cycleId: { requirementId: req.id, installationId, cycleId } },
    });
    if (existing?.status === "VALIDADO" || existing?.aiClassification) continue;
    const data = {
      aiClassification: "NAO_SE_APLICA" as const,
      aiCriticality: "NAO_SE_APLICA" as const,
      aiRobustness: null,
      aiInfoSufficiency: "SUFICIENTE" as const,
      aiJustification: POST_FAILURE_NOTE,
      aiConfidence: 0.9,
      status: "EM_REVISAO" as const,
    };
    const saved = existing
      ? await prisma.assessment.update({ where: { id: existing.id }, data })
      : await prisma.assessment.create({ data: { requirementId: req.id, installationId, cycleId, ...data } });
    await prisma.auditLog.create({
      data: { assessmentId: saved.id, actor: "Regra automática", action: "NAO_SE_APLICA_AUTOMATICO", note: "Requisito pós-falha." },
    });
    changed++;
  }
  return changed;
}

export function isAutoNotApplicable(aiJustification: string | null | undefined) {
  return aiJustification === AUTO_NOTE || aiJustification === POST_FAILURE_NOTE || isProfileReason(aiJustification);
}

/**
 * "Não se aplica" por critério a partir do perfil da estrutura
 * (criterion-applicability.ts), no ciclo ativo. Entra como sugestão (ai*);
 * critérios validados por uma pessoa não mudam. Se o perfil muda e a regra
 * deixa de valer, a marcação automática é retirada.
 */
export async function applyCriterionNotApplicable(installationId: string) {
  const [installation, cycle] = await Promise.all([
    prisma.installation.findUniqueOrThrow({ where: { id: installationId } }),
    prisma.cycle.findFirst({ where: { installationId }, orderBy: { startedAt: "desc" } }),
  ]);
  if (!cycle) return 0;
  const language = cycle.assessmentLanguage === "pt" ? "pt" : "en";
  const criteria = await prisma.requirementCriterion.findMany({
    include: { requirement: { select: { id: true, code: true } } },
  });
  const assessments = await prisma.assessment.findMany({
    where: { installationId, cycleId: cycle.id },
    include: { criteria: true },
  });
  const byRequirement = new Map(assessments.map((a) => [a.requirementId, a]));

  let changed = 0;
  // Por requisito: quantos critérios existem e quantos o perfil resolve como NA.
  const perRequirement = new Map<string, { total: number; na: number; reason: string }>();
  for (const c of criteria) {
    const na = criterionNotApplicable(installation, c.requirement.code, c.label);
    const pr = perRequirement.get(c.requirementId) ?? { total: 0, na: 0, reason: "" };
    pr.total++;
    if (na) {
      pr.na++;
      pr.reason = profileReason(na, language);
    }
    perRequirement.set(c.requirementId, pr);
    let assessment = byRequirement.get(c.requirementId);
    const current = assessment?.criteria.find((x) => x.criterionId === c.id);
    if (current?.status === "VALIDADO") continue;

    if (na) {
      const evidence = profileReason(na, language);
      if (current?.aiClassification === "NAO_SE_APLICA" && current.aiEvidence === evidence) continue;
      if (!assessment) {
        const created = await prisma.assessment.create({
          data: { requirementId: c.requirementId, installationId, cycleId: cycle.id },
        });
        assessment = { ...created, criteria: [] };
        byRequirement.set(c.requirementId, assessment);
      }
      const data = { aiClassification: "NAO_SE_APLICA" as const, aiEvidence: evidence, aiGap: "-", aiAction: "-" };
      await prisma.criterionAssessment.upsert({
        where: { assessmentId_criterionId: { assessmentId: assessment.id, criterionId: c.id } },
        create: { assessmentId: assessment.id, criterionId: c.id, ...data },
        update: data,
      });
      changed++;
    } else if (current && isProfileReason(current.aiEvidence)) {
      await prisma.criterionAssessment.update({
        where: { id: current.id },
        data: { aiClassification: null, aiEvidence: null, aiGap: null, aiAction: null },
      });
      changed++;
    }
  }

  // Requisito com todos os critérios "Não se aplica" pelo perfil: o requisito
  // também fica "Não se aplica" (sugestão). Se o perfil muda, a marcação sai.
  for (const [requirementId, pr] of perRequirement) {
    const assessment = byRequirement.get(requirementId);
    if (assessment?.status === "VALIDADO") continue;
    const allNa = pr.total > 0 && pr.na === pr.total;
    const markedByProfile = isProfileReason(assessment?.aiJustification);
    if (allNa && assessment && (!assessment.aiClassification || markedByProfile)) {
      if (assessment.aiClassification === "NAO_SE_APLICA" && assessment.aiJustification === pr.reason) continue;
      await prisma.assessment.update({
        where: { id: assessment.id },
        data: {
          aiClassification: "NAO_SE_APLICA",
          aiCriticality: "NAO_SE_APLICA",
          aiRobustness: null,
          aiInfoSufficiency: "SUFICIENTE",
          aiJustification: pr.reason,
          aiConfidence: 1,
          status: "EM_REVISAO",
        },
      });
      changed++;
    } else if (!allNa && assessment && markedByProfile) {
      await prisma.assessment.update({
        where: { id: assessment.id },
        data: {
          aiClassification: null,
          aiCriticality: null,
          aiInfoSufficiency: null,
          aiJustification: null,
          aiConfidence: null,
          status: "SUGESTAO_IA",
        },
      });
      changed++;
    }
  }
  return changed;
}
