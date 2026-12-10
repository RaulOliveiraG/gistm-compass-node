"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getInstallationContext, assertInstallationOwnership } from "@/lib/context";
import { getOrCreateAssessment } from "@/lib/assessments";
import { simulateAiReading } from "@/lib/ai-simulator";
import { generateRealAiAssessment, type CriterionResult, type RealAiAssessment } from "@/lib/ai-evidence";
import { aggregateItems } from "@/lib/assessment-rubric";
import { criterionNotApplicable, profilePrompt, profileReason } from "@/lib/criterion-applicability";
import { validatedExamples } from "@/lib/criterion-examples";
import { resetAiAssessment } from "@/lib/ai-reset";
import { flash } from "@/lib/flash";
import { isAutoNotApplicable } from "@/lib/applicability";
import { analyzeNewDocuments } from "@/lib/incremental-analysis";
import { auth } from "@/auth";
import type {
  Cycle,
  DocumentFile,
  EvidenceRobustness,
  FinalClassification,
  GapCriticality,
  InfoSufficiency,
  Requirement,
} from "@prisma/client";

async function assertAssessmentBelongsToInstallation(installationId: string, assessmentId: string) {
  const assessment = await prisma.assessment.findUnique({ where: { id: assessmentId } });
  if (!assessment || assessment.installationId !== installationId) {
    throw new Error("Avaliação não encontrada nesta instalação.");
  }
}

function revalidateRequirement(installationId: string, requirementId: string) {
  revalidatePath(`/instalacoes/${installationId}/requisitos/${requirementId}`);
  revalidatePath(`/instalacoes/${installationId}/requisitos`);
  revalidatePath(`/instalacoes/${installationId}/dashboard`);
  revalidatePath("/instalacoes");
}

type CycleSettings = Pick<Cycle, "id" | "assessmentLanguage" | "informationCutoff">;

async function applyAiSuggestion(
  requirement: Pick<Requirement, "id" | "code" | "title" | "description" | "descriptionEn" | "expectedEvidence">,
  documents: Pick<DocumentFile, "id" | "title" | "extractedText">[],
  installationId: string,
  cycle: CycleSettings,
  useRealAi: boolean
): Promise<{ usedRealAi: boolean }> {
  const cycleId = cycle.id;
  const assessment = await getOrCreateAssessment(requirement.id, installationId, cycleId);
  const suggestion = simulateAiReading(requirement, documents);

  // A heurística determinística é sempre calculada primeiro — é o fallback
  // garantido. Quando pedido, a Claude de verdade decide a classificação
  // inteira (não só o texto) com base no conteúdo real dos documentos; se a
  // chamada falhar por qualquer motivo, fica valendo a sugestão heurística
  // sem quebrar o fluxo de avaliação.
  let classification = suggestion.classification;
  let robustness = suggestion.robustness;
  let criticality = suggestion.criticality;
  let infoSufficiency = suggestion.infoSufficiency;
  let confidence = suggestion.confidence;
  let justification = suggestion.justification;
  let evidences = suggestion.evidences;
  let usedRealAi = false;

  if (useRealAi) {
    // Se houver uma análise externa (Gap Analysis de consultoria) importada
    // para este requisito nesta instalação, passa como referência para a IA
    // ponderar — ver ExternalAnalysis / seed-metalkol-gap-analysis.mjs.
    const prior = await prisma.externalAnalysis.findFirst({
      where: { installationId, requirementId: requirement.id },
      orderBy: { updatedAt: "desc" },
      select: { content: true },
    });
    const [criteria, profile] = await Promise.all([
      prisma.requirementCriterion.findMany({
        where: { requirementId: requirement.id },
        orderBy: { label: "asc" },
        select: { id: true, label: true, text: true, examplesPt: true, examplesEn: true },
      }),
      prisma.installation.findUniqueOrThrow({ where: { id: installationId } }),
    ]);
    const language = cycle.assessmentLanguage === "pt" ? "pt" : "en";
    // Critérios que o perfil da estrutura já resolve como "Não se aplica" não
    // vão para a IA; os demais ela avalia com a documentação.
    const fixedNa: CriterionResult[] = [];
    const toAssess = criteria.filter((c) => {
      const na = criterionNotApplicable(profile, requirement.code, c.label);
      if (!na) return true;
      fixedNa.push({
        criterionId: c.id,
        label: c.label,
        classification: "NAO_SE_APLICA",
        evidence: profileReason(na, language),
        gap: "-",
        action: "-",
      });
      return false;
    });
    const real =
      toAssess.length === 0 && criteria.length > 0
        ? allNotApplicable(fixedNa, language)
        : await generateRealAiAssessment(
            requirement,
            toAssess.map((c) => ({ id: c.id, label: c.label, text: c.text, examples: c.examplesEn ?? c.examplesPt })),
            installationId,
            {
            priorAnalysis: prior?.content ?? null,
            language,
            informationCutoff: cycle.informationCutoff,
            profile: profilePrompt(profile),
            examples: await validatedExamples(profile.organizationId, installationId, toAssess.map((c) => c.id)),
            }
          );
    if (real && fixedNa.length > 0 && real.criteria.length > 0 && toAssess.length > 0) {
      real.criteria = [...real.criteria, ...fixedNa].sort((a, b) => a.label.localeCompare(b.label));
      real.classification = aggregateItems(real.criteria.map((c) => c.classification)) ?? real.classification;
      if (real.classification === "ATENDE_TOTALMENTE" || real.classification === "NAO_SE_APLICA") {
        real.criticality = "NAO_SE_APLICA";
      }
    }
    if (real) {
      classification = real.classification;
      robustness = real.robustness;
      criticality = real.criticality;
      infoSufficiency = real.infoSufficiency;
      confidence = real.confidence;
      justification = real.justification;
      evidences = real.evidences.length > 0 ? real.evidences : suggestion.evidences;
      usedRealAi = true;
      await saveCriterionSuggestions(assessment.id, real.criteria);
    }
  }

  // Remove sugestões anteriores da IA (mantém evidências anexadas manualmente
  // por um revisor humano) e recria a partir da nova leitura.
  await prisma.evidence.deleteMany({
    where: { requirementId: requirement.id, aiGenerated: true, document: { installationId } },
  });
  if (evidences.length > 0) {
    await prisma.evidence.createMany({
      data: evidences.map((e) => ({
        requirementId: requirement.id,
        documentId: e.documentId,
        excerpt: e.excerpt,
        aiGenerated: true,
      })),
    });
  }

  await prisma.assessment.update({
    where: { id: assessment.id },
    data: {
      aiClassification: classification,
      aiRobustness: robustness,
      aiCriticality: criticality,
      aiInfoSufficiency: infoSufficiency,
      aiJustification: justification,
      aiConfidence: confidence,
      status: assessment.status === "VALIDADO" ? "VALIDADO" : "EM_REVISAO",
    },
  });

  await prisma.auditLog.create({
    data: {
      assessmentId: assessment.id,
      actor: usedRealAi ? "IA (Claude)" : "IA (simulada)",
      action: "SUGESTAO_IA_GERADA",
      note:
        `Classificação sugerida: ${classification}.` +
        (useRealAi && !usedRealAi ? " IA indisponível: sugestão feita pela leitura por palavras-chave." : ""),
    },
  });
  return { usedRealAi };
}

/** Requisito em que todos os critérios são "Não se aplica" pelo perfil: não
 * precisa de IA. */
function allNotApplicable(criteria: CriterionResult[], language: "en" | "pt"): RealAiAssessment {
  return {
    classification: "NAO_SE_APLICA",
    robustness: "ROBUSTA",
    criticality: "NAO_SE_APLICA",
    infoSufficiency: "SUFICIENTE",
    confidence: 1,
    justification:
      language === "en"
        ? "All criteria are not applicable given the facility profile. " + criteria[0].evidence
        : "Nenhum critério se aplica pelo perfil da estrutura. " + criteria[0].evidence,
    evidences: [],
    criteria,
  };
}

/**
 * Grava a sugestão da IA para cada critério. Critério já validado por uma
 * pessoa mantém a decisão final; só a sugestão é atualizada.
 */
async function saveCriterionSuggestions(assessmentId: string, criteria: CriterionResult[]) {
  for (const c of criteria) {
    const data = {
      aiClassification: c.classification,
      aiEvidence: c.evidence,
      aiGap: c.gap,
      aiAction: c.action,
    };
    await prisma.criterionAssessment.upsert({
      where: { assessmentId_criterionId: { assessmentId, criterionId: c.criterionId } },
      create: { assessmentId, criterionId: c.criterionId, ...data },
      update: data,
    });
  }
}

export async function runAiSimulation(installationId: string, requirementId: string) {
  const { installation, cycle } = await getInstallationContext(installationId);

  const requirement = await prisma.requirement.findUniqueOrThrow({
    where: { id: requirementId },
  });
  const documents = await prisma.documentFile.findMany({
    where: { installationId: installation.id },
  });

  const { usedRealAi } = await applyAiSuggestion(requirement, documents, installation.id, cycle, true);

  revalidateRequirement(installation.id, requirementId);
  if (usedRealAi) {
    await flash("Sugestão da IA atualizada.");
  } else {
    // Sem isso a pessoa acha que a IA leu os documentos quando não leu.
    await flash(
      "A IA está indisponível agora. A sugestão foi feita pela leitura por palavras-chave; tente de novo mais tarde.",
      "warn"
    );
  }
}

// Análise em lote com a IA real (Claude) em vez da leitura por palavras-chave.
// Desligada por padrão por causa do custo e do tempo: ligue com
// AI_BATCH_REAL_AI=true. Sem chave da API, cai na leitura por palavras-chave.
const BATCH_REAL_AI = process.env.AI_BATCH_REAL_AI === "true";

export async function runAiSimulationForAll(installationId: string) {
  const { installation, cycle, isLatestCycle } = await getInstallationContext(installationId);
  if (!isLatestCycle) {
    throw new Error("Não é possível rodar a IA em um ciclo encerrado.");
  }

  const [requirements, documents, existing] = await Promise.all([
    prisma.requirement.findMany(),
    prisma.documentFile.findMany({ where: { installationId: installation.id } }),
    prisma.assessment.findMany({
      where: { installationId: installation.id, cycleId: cycle.id },
      select: { requirementId: true, aiJustification: true },
    }),
  ]);

  // Requisitos com "Não se aplica" automático (estrutura nova/em construção)
  // não são reanalisados, a regra de aplicabilidade prevalece (item 12).
  const autoNsa = new Set(
    existing.filter((a) => isAutoNotApplicable(a.aiJustification)).map((a) => a.requirementId)
  );
  const toAnalyze = requirements.filter((r) => !autoNsa.has(r.id));

  // Antes era um laço sequencial com ~4 consultas por requisito (77 x 4 em
  // série). Em lotes paralelos o tempo total cai bastante (item 3), sem
  // abrir conexões demais com o banco.
  const BATCH = 8;
  let fellBack = 0;
  for (let i = 0; i < toAnalyze.length; i += BATCH) {
    const results = await Promise.all(
      toAnalyze
        .slice(i, i + BATCH)
        .map((requirement) => applyAiSuggestion(requirement, documents, installation.id, cycle, BATCH_REAL_AI))
    );
    if (BATCH_REAL_AI) fellBack += results.filter((x) => !x.usedRealAi).length;
  }

  // Todos os documentos entraram nesta leitura: nenhum fica como "novo".
  await prisma.documentFile.updateMany({
    where: { installationId: installation.id, analyzedAt: null },
    data: { analyzedAt: new Date() },
  });

  revalidatePath(`/instalacoes/${installation.id}/requisitos`);
  revalidatePath(`/instalacoes/${installation.id}/dashboard`);
  revalidatePath(`/instalacoes/${installation.id}/documentos`);
  revalidatePath("/instalacoes");
  if (fellBack > 0) {
    await flash(
      `Análise concluída: ${toAnalyze.length} sugestões para validar. A IA ficou indisponível em ${fellBack} delas, ` +
        "que usaram a leitura por palavras-chave.",
      "warn"
    );
  } else {
    await flash(`Análise concluída: ${toAnalyze.length} sugestões para validar.`);
  }
}

/**
 * "Analisar documentos novos": avalia só os documentos que ainda não passaram
 * pela IA, acrescenta evidências sem apagar nada e nunca altera uma decisão
 * validada, apenas marca "Rever" quando o documento novo discorda.
 */
export async function runAiForNewDocuments(installationId: string) {
  const { installation, cycle, isLatestCycle } = await getInstallationContext(installationId);
  if (!isLatestCycle) throw new Error("Não é possível rodar a IA em um ciclo encerrado.");
  const session = await auth();
  const actor = session?.user?.name ?? session?.user?.email ?? "Usuário";

  const summary = await analyzeNewDocuments(installation.id, cycle.id, actor);

  revalidatePath(`/instalacoes/${installation.id}/requisitos`);
  revalidatePath(`/instalacoes/${installation.id}/dashboard`);
  revalidatePath(`/instalacoes/${installation.id}/documentos`);
  revalidatePath("/instalacoes");

  if (!summary) {
    await flash("Nenhum documento novo para analisar.", "info");
    return;
  }
  const t = summary.totals;
  const touched = new Set(summary.documents.flatMap((d) => d.evidenceAdded)).size;
  await flash(
    touched === 0
      ? `${summary.documents.length} documento(s) analisado(s): nenhuma evidência nova encontrada.`
      : `${summary.documents.length} documento(s) analisado(s): evidência nova em ${touched} requisito(s)` +
          (t.flaggedForReview > 0 ? `, ${t.flaggedForReview} validado(s) para rever` : "") +
          ". Veja o resumo na Análise.",
    t.flaggedForReview > 0 ? "warn" : "ok"
  );
}

/** Dispensa o aviso "Rever" mantendo a decisão validada como está. */
export async function dismissReviewFlag(installationId: string, assessmentId: string, requirementId: string) {
  await assertInstallationOwnership(installationId);
  await assertAssessmentBelongsToInstallation(installationId, assessmentId);
  const session = await auth();
  await prisma.assessment.update({ where: { id: assessmentId }, data: { reviewFlag: null, reviewFlagAt: null } });
  await prisma.auditLog.create({
    data: {
      assessmentId,
      actor: session?.user?.name ?? "Usuário",
      action: "REVISAO_DISPENSADA",
      note: "Decisão validada mantida após documento novo.",
    },
  });
  revalidateRequirement(installationId, requirementId);
  await flash("Aviso dispensado. A decisão validada foi mantida.");
}

export async function validateAssessment(formData: FormData) {
  const installationId = String(formData.get("installationId"));
  const assessmentId = String(formData.get("assessmentId"));
  const requirementId = String(formData.get("requirementId"));
  const themeId = String(formData.get("themeId") ?? "");
  const finalClassification = String(formData.get("finalClassification")) as FinalClassification;
  const finalRobustness = String(formData.get("finalRobustness")) as EvidenceRobustness;
  const finalCriticality = String(formData.get("finalCriticality")) as GapCriticality;
  const finalInfoSufficiency = String(formData.get("finalInfoSufficiency")) as InfoSufficiency;
  const finalJustification = String(formData.get("finalJustification") ?? "").trim();
  const reviewedBy = String(formData.get("reviewedBy") ?? "").trim() || "Revisor técnico";
  const saveAsTemplate = formData.get("saveAsTemplate") === "on";
  const templateTitle = String(formData.get("templateTitle") ?? "").trim();

  if (!finalJustification) {
    throw new Error("A justificativa técnica final é obrigatória para validar a avaliação.");
  }

  const owned = await assertInstallationOwnership(installationId);
  await assertAssessmentBelongsToInstallation(installationId, assessmentId);

  await prisma.assessment.update({
    where: { id: assessmentId },
    data: {
      finalClassification,
      finalRobustness,
      finalCriticality,
      finalInfoSufficiency,
      finalJustification,
      status: "VALIDADO",
      reviewedBy,
      reviewedAt: new Date(),
      reviewFlag: null,
      reviewFlagAt: null,
    },
  });

  await prisma.auditLog.create({
    data: {
      assessmentId,
      actor: reviewedBy,
      action: "AVALIACAO_VALIDADA",
      note: `Classificação final: ${finalClassification}.`,
    },
  });

  // Snapshot estruturado da decisão (versionamento de decisões, não só o
  // log textual) — permite comparar exatamente o que mudou entre validações.
  const lastRevision = await prisma.assessmentRevision.findFirst({
    where: { assessmentId },
    orderBy: { version: "desc" },
  });
  await prisma.assessmentRevision.create({
    data: {
      assessmentId,
      version: (lastRevision?.version ?? 0) + 1,
      finalClassification,
      finalRobustness,
      finalCriticality,
      finalInfoSufficiency,
      finalJustification,
      reviewedBy,
    },
  });

  if (saveAsTemplate && themeId) {
    await prisma.justificationTemplate.create({
      data: {
        organizationId: owned.organizationId,
        themeId,
        title: templateTitle || `Modelo — ${finalClassification}`,
        text: finalJustification,
        createdBy: reviewedBy,
      },
    });
  }

  revalidateRequirement(installationId, requirementId);
  await flash("Avaliação validada.");
}

export async function addComment(formData: FormData) {
  const installationId = String(formData.get("installationId"));
  const assessmentId = String(formData.get("assessmentId"));
  const requirementId = String(formData.get("requirementId"));
  const author = String(formData.get("author") ?? "").trim();
  const text = String(formData.get("text") ?? "").trim();

  if (!author) throw new Error("Informe seu nome para comentar.");
  if (!text) throw new Error("Escreva um comentário.");

  await assertInstallationOwnership(installationId);
  await assertAssessmentBelongsToInstallation(installationId, assessmentId);

  await prisma.comment.create({ data: { assessmentId, author, text } });

  revalidatePath(`/instalacoes/${installationId}/requisitos/${requirementId}`);
  await flash("Comentário publicado.");
}


export async function addManualEvidence(formData: FormData) {
  const installationId = String(formData.get("installationId"));
  const requirementId = String(formData.get("requirementId"));
  const documentId = String(formData.get("documentId"));
  const excerpt = String(formData.get("excerpt") ?? "").trim();

  if (!documentId) throw new Error("Selecione um documento.");
  if (!excerpt) throw new Error("Descreva o trecho de evidência.");

  await assertInstallationOwnership(installationId);
  const document = await prisma.documentFile.findUnique({ where: { id: documentId } });
  if (!document || document.installationId !== installationId) {
    throw new Error("Documento não encontrado nesta instalação.");
  }

  await prisma.evidence.create({
    data: { requirementId, documentId, excerpt, aiGenerated: false },
  });

  revalidatePath(`/instalacoes/${installationId}/requisitos/${requirementId}`);
  await flash("Evidência vinculada.");
}

export async function removeEvidence(
  installationId: string,
  requirementId: string,
  evidenceId: string
) {
  await assertInstallationOwnership(installationId);
  const evidence = await prisma.evidence.findUnique({
    where: { id: evidenceId },
    include: { document: true },
  });
  if (!evidence || evidence.document.installationId !== installationId) {
    throw new Error("Evidência não encontrada nesta instalação.");
  }

  await prisma.evidence.delete({ where: { id: evidenceId } });
  revalidatePath(`/instalacoes/${installationId}/requisitos/${requirementId}`);
  await flash("Evidência removida.");
}

const VALID_CLASSIFICATIONS: ReadonlySet<string> = new Set([
  "ATENDE_TOTALMENTE",
  "ATENDE_PARCIALMENTE",
  "NAO_ATENDE",
  "NAO_SE_APLICA",
]);

/**
 * Valida um critério (a, b, c…): nível, evidência, lacuna e ação ficam como
 * decisão humana. A classificação do requisito continua sendo validada pela
 * pessoa; a tela mostra o resultado consolidado dos critérios para apoiar.
 */
export async function validateCriterion(formData: FormData) {
  const installationId = String(formData.get("installationId"));
  const assessmentId = String(formData.get("assessmentId"));
  const requirementId = String(formData.get("requirementId"));
  const criterionId = String(formData.get("criterionId"));
  const finalClassification = String(formData.get("finalClassification"));
  const text = (name: string) => String(formData.get(name) ?? "").trim() || "-";

  if (!VALID_CLASSIFICATIONS.has(finalClassification)) {
    throw new Error("Escolha o nível de conformidade do critério.");
  }

  await assertInstallationOwnership(installationId);
  await assertAssessmentBelongsToInstallation(installationId, assessmentId);
  const [criterion, assessment] = await Promise.all([
    prisma.requirementCriterion.findUnique({ where: { id: criterionId } }),
    prisma.assessment.findUnique({ where: { id: assessmentId }, select: { requirementId: true, cycleId: true } }),
  ]);
  if (!criterion || !assessment || criterion.requirementId !== requirementId || assessment.requirementId !== requirementId) {
    throw new Error("Critério não encontrado neste requisito.");
  }
  const { cycle, isLatestCycle } = await getInstallationContext(installationId);
  if (!isLatestCycle || assessment.cycleId !== cycle.id) {
    throw new Error("Não é possível validar critérios de um ciclo encerrado.");
  }
  const session = await auth();
  const reviewedBy = session?.user?.name ?? session?.user?.email ?? "Revisor técnico";

  const data = {
    finalClassification: finalClassification as FinalClassification,
    finalEvidence: text("finalEvidence"),
    finalGap: text("finalGap"),
    finalAction: text("finalAction"),
    status: "VALIDADO" as const,
    reviewedBy,
    reviewedAt: new Date(),
  };
  await prisma.criterionAssessment.upsert({
    where: { assessmentId_criterionId: { assessmentId, criterionId } },
    create: { assessmentId, criterionId, ...data },
    update: data,
  });

  await prisma.auditLog.create({
    data: {
      assessmentId,
      actor: reviewedBy,
      action: "CRITERIO_VALIDADO",
      note: `Critério ${criterion.label}: ${finalClassification}.`,
    },
  });

  revalidateRequirement(installationId, requirementId);
  await flash(`Critério ${criterion.label} validado.`);
}

/** Data de corte das informações e idioma da avaliação do ciclo atual. */
export async function updateCycleSettings(formData: FormData) {
  const installationId = String(formData.get("installationId"));
  const { cycle, isLatestCycle } = await getInstallationContext(installationId);
  if (!isLatestCycle) throw new Error("Não é possível alterar um ciclo encerrado.");
  const cutoffRaw = String(formData.get("informationCutoff") ?? "").trim();
  const language = String(formData.get("assessmentLanguage") ?? "en") === "pt" ? "pt" : "en";
  const cutoff = /^\d{4}-\d{2}-\d{2}$/.test(cutoffRaw) ? new Date(`${cutoffRaw}T00:00:00Z`) : null;
  await prisma.cycle.update({
    where: { id: cycle.id },
    data: { informationCutoff: cutoff, assessmentLanguage: language },
  });
  revalidatePath(`/instalacoes/${installationId}/requisitos`);
  revalidatePath(`/instalacoes/${installationId}/relatorio`);
  await flash("Configuração do ciclo salva.");
}

/**
 * Zera a avaliação da IA de um requisito (no ciclo ativo), para rodar de novo
 * do zero. A pessoa escolhe se mantém as decisões que já validou.
 */
export async function resetRequirementAi(formData: FormData) {
  const installationId = String(formData.get("installationId"));
  const requirementId = String(formData.get("requirementId"));
  if (formData.get("confirm") !== "on") throw new Error("Confirme que quer zerar a avaliação da IA.");
  const keepValidated = formData.get("keepValidated") === "on";

  const { cycle, isLatestCycle } = await getInstallationContext(installationId);
  if (!isLatestCycle) throw new Error("Não é possível zerar a avaliação de um ciclo encerrado.");
  const session = await auth();
  const actor = session?.user?.name ?? session?.user?.email ?? "Revisor técnico";

  const { reset, kept } = await resetAiAssessment({
    installationId,
    cycleId: cycle.id,
    requirementIds: [requirementId],
    keepValidated,
    actor,
  });
  revalidateRequirement(installationId, requirementId);
  revalidatePath(`/instalacoes/${installationId}/dashboard`);
  revalidatePath(`/instalacoes/${installationId}/relatorio`);
  await flash(
    kept > 0
      ? "Sugestão da IA apagada. A decisão validada foi mantida."
      : reset > 0
        ? "Avaliação da IA zerada. Rode a análise de novo quando quiser."
        : "Não havia avaliação para zerar."
  );
}

/**
 * Zera a avaliação da IA da estrutura inteira (ciclo ativo). Só administrador.
 */
export async function resetInstallationAi(formData: FormData) {
  const installationId = String(formData.get("installationId"));
  if (formData.get("confirm") !== "on") throw new Error("Confirme que quer zerar a avaliação da IA.");
  const keepValidated = formData.get("keepValidated") === "on";

  const session = await auth();
  if (session?.user?.role !== "ADMIN") throw new Error("Só um administrador pode zerar a avaliação da estrutura inteira.");
  const { cycle, isLatestCycle } = await getInstallationContext(installationId);
  if (!isLatestCycle) throw new Error("Não é possível zerar a avaliação de um ciclo encerrado.");
  const actor = session.user.name ?? session.user.email ?? "Administrador";

  const { reset, kept } = await resetAiAssessment({ installationId, cycleId: cycle.id, keepValidated, actor });
  revalidatePath(`/instalacoes/${installationId}`, "layout");
  await flash(
    kept > 0
      ? `Avaliação da IA zerada em ${reset} requisito(s); ${kept} decisão(ões) validada(s) mantida(s).`
      : `Avaliação da IA zerada em ${reset} requisito(s).`
  );
}
