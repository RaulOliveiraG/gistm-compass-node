import { prisma } from "@/lib/prisma";
import { effectiveCriterionClass } from "@/lib/criteria-assessment";
import type { FinalClassification } from "@prisma/client";

// Dados da Gap Analysis por critério para o relatório: para cada princípio do
// GISTM, a tabela de níveis por requisito (a–f e percentuais) e a tabela de
// evidência, lacuna e ação de cada critério; e o resumo geral. Os
// percentuais são calculados sobre os critérios, incluindo "Não se aplica",
// como numa Gap Analysis feita por especialistas.

export const CLASS_ORDER: FinalClassification[] = [
  "ATENDE_TOTALMENTE",
  "ATENDE_PARCIALMENTE",
  "NAO_ATENDE",
  "NAO_SE_APLICA",
];

/** Sigla usada nas tabelas: ME, PM, DM, NA. */
export const CLASS_CODE: Record<FinalClassification, string> = {
  ATENDE_TOTALMENTE: "ME",
  ATENDE_PARCIALMENTE: "PM",
  NAO_ATENDE: "DM",
  NAO_SE_APLICA: "NA",
};

export type Counts = Record<FinalClassification, number> & { total: number; pending: number };

function emptyCounts(): Counts {
  return { ATENDE_TOTALMENTE: 0, ATENDE_PARCIALMENTE: 0, NAO_ATENDE: 0, NAO_SE_APLICA: 0, total: 0, pending: 0 };
}

export interface CriterionLine {
  label: string;
  text: string;
  cls: FinalClassification | null;
  validated: boolean;
  evidence: string;
  gap: string;
  action: string;
}

export interface RequirementBlock {
  code: string;
  criteria: CriterionLine[];
  counts: Counts;
}

export interface PrincipleBlock {
  number: number;
  name: string;
  requirements: RequirementBlock[];
  counts: Counts;
}

export async function computeCriteriaReport(installationId: string, cycleId: string, lang: "pt" | "en") {
  const [themes, assessments] = await Promise.all([
    prisma.theme.findMany({
      orderBy: { number: "asc" },
      include: {
        requirements: { include: { criteria: { orderBy: { label: "asc" } } } },
      },
    }),
    prisma.assessment.findMany({
      where: { installationId, cycleId },
      select: { requirementId: true, criteria: true },
    }),
  ]);

  const byCriterion = new Map(assessments.flatMap((a) => a.criteria.map((c) => [c.criterionId, c] as const)));
  const overall = emptyCounts();
  let validated = 0;

  const principles: PrincipleBlock[] = themes.map((theme) => {
    const pCounts = emptyCounts();
    const requirements = [...theme.requirements]
      .sort((a, b) => a.code.split(".").map(Number)[1] - b.code.split(".").map(Number)[1])
      .map((req) => {
        const rCounts = emptyCounts();
        const criteria = req.criteria.map((c) => {
          const ca = byCriterion.get(c.id);
          const eff = ca ? effectiveCriterionClass(ca) : { cls: null, validated: false };
          for (const counts of [rCounts, pCounts, overall]) {
            counts.total++;
            if (eff.cls) counts[eff.cls]++;
            else counts.pending++;
          }
          if (eff.validated) validated++;
          const pickText = (final: string | null | undefined, ai: string | null | undefined) =>
            (eff.validated ? final : ai) || "-";
          return {
            label: c.label,
            text: lang === "pt" && c.textPt ? c.textPt : c.text,
            cls: eff.cls,
            validated: eff.validated,
            evidence: pickText(ca?.finalEvidence, ca?.aiEvidence),
            gap: pickText(ca?.finalGap, ca?.aiGap),
            action: pickText(ca?.finalAction, ca?.aiAction),
          };
        });
        return { code: req.code, criteria, counts: rCounts };
      });
    return {
      number: theme.number,
      name: lang === "en" ? theme.nameEn ?? theme.name : theme.name,
      requirements,
      counts: pCounts,
    };
  });

  return { principles, overall, validated };
}

export function pctOf(n: number, total: number): string {
  return total > 0 ? `${Math.round((n / total) * 100)}%` : "-";
}
