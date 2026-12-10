import { prisma } from "@/lib/prisma";
import { aggregateItems } from "@/lib/assessment-rubric";
import type { FinalClassification } from "@prisma/client";

/** Classificação de um critério que vale para a tela e o relatório: a
 * decisão humana, se houver; senão a sugestão da IA. */
export function effectiveCriterionClass(c: {
  status: string;
  finalClassification: FinalClassification | null;
  aiClassification: FinalClassification | null;
}): { cls: FinalClassification | null; validated: boolean } {
  if (c.status === "VALIDADO" && c.finalClassification) return { cls: c.finalClassification, validated: true };
  return { cls: c.aiClassification, validated: false };
}

/** Linhas da tabela de critérios de um requisito numa estrutura/ciclo. */
export async function loadCriteriaRows(requirementId: string, assessmentId: string | null) {
  const [criteria, rows] = await Promise.all([
    prisma.requirementCriterion.findMany({ where: { requirementId }, orderBy: { label: "asc" } }),
    assessmentId ? prisma.criterionAssessment.findMany({ where: { assessmentId } }) : Promise.resolve([]),
  ]);
  const byCriterion = new Map(rows.map((r) => [r.criterionId, r]));
  return criteria.map((c) => ({ criterion: c, assessment: byCriterion.get(c.id) ?? null }));
}

/** Resultado consolidado do requisito a partir dos critérios (todos com
 * classificação), ou null se faltar algum. */
export function consolidate(classes: (FinalClassification | null)[]): FinalClassification | null {
  if (classes.length === 0 || classes.some((c) => c === null)) return null;
  return aggregateItems(classes as FinalClassification[]);
}

/** Rótulos no padrão de uma Gap Analysis (Meets / Partially meets…). */
export const CONFORMANCE_LABEL: Record<"pt" | "en", Record<FinalClassification, string>> = {
  en: {
    ATENDE_TOTALMENTE: "Meets",
    ATENDE_PARCIALMENTE: "Partially meets",
    NAO_ATENDE: "Does not meet",
    NAO_SE_APLICA: "Not applicable",
  },
  pt: {
    ATENDE_TOTALMENTE: "Atende",
    ATENDE_PARCIALMENTE: "Atende parcialmente",
    NAO_ATENDE: "Não atende",
    NAO_SE_APLICA: "Não se aplica",
  },
};
