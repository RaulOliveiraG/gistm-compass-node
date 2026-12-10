import { prisma } from "@/lib/prisma";
import type { FinalClassification } from "@prisma/client";

/**
 * Exemplos de julgamento da própria equipe: critérios já validados por uma
 * pessoa em OUTRAS estruturas da MESMA organização. Entram na instrução da IA
 * como referência de régua e de redação (como a equipe decide entre Atende,
 * Parcial e Não atende, e como escreve evidência, lacuna e ação), nunca como
 * fato sobre a estrutura avaliada. Assim a plataforma aprende o padrão da
 * equipe a cada validação, sem depender de uma estrutura específica.
 *
 * Nunca cruza organizações: o filtro por organizationId é explícito, além do
 * isolamento por RLS.
 */

const PER_CRITERION = 2;
const MAX_CHARS = 700;

export interface CriterionExample {
  criterionId: string;
  classification: FinalClassification;
  evidence: string;
  gap: string;
  action: string;
}

const cut = (t: string | null) => {
  const s = (t ?? "-").trim();
  return s.length > MAX_CHARS ? s.slice(0, MAX_CHARS) + "…" : s;
};

export async function validatedExamples(
  organizationId: string,
  installationId: string,
  criterionIds: string[]
): Promise<CriterionExample[]> {
  if (criterionIds.length === 0) return [];
  const rows = await prisma.criterionAssessment.findMany({
    where: {
      criterionId: { in: criterionIds },
      status: "VALIDADO",
      finalClassification: { not: null },
      assessment: {
        installationId: { not: installationId },
        installation: { organizationId },
      },
    },
    orderBy: { reviewedAt: "desc" },
    take: criterionIds.length * PER_CRITERION * 3,
  });
  // Até 2 por critério, preferindo níveis diferentes (mostra onde fica a fronteira).
  const out: CriterionExample[] = [];
  for (const id of criterionIds) {
    const mine = rows.filter((r) => r.criterionId === id);
    const picked: typeof mine = [];
    for (const r of mine) {
      if (picked.length >= PER_CRITERION) break;
      if (picked.some((p) => p.finalClassification === r.finalClassification) && mine.length > PER_CRITERION) continue;
      picked.push(r);
    }
    for (const r of picked.length > 0 ? picked : mine.slice(0, PER_CRITERION)) {
      out.push({
        criterionId: id,
        classification: r.finalClassification!,
        evidence: cut(r.finalEvidence),
        gap: cut(r.finalGap),
        action: cut(r.finalAction),
      });
    }
  }
  return out;
}
