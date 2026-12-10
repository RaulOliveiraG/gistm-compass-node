import type { FinalClassification } from "@prisma/client";
import {
  CLASS_CODE,
  CLASS_ORDER,
  pctOf,
  type PrincipleBlock,
  type Counts,
} from "@/lib/criteria-report";
import { CONFORMANCE_LABEL } from "@/lib/criteria-assessment";

type Lang = "pt" | "en";
const LETTERS = ["a", "b", "c", "d", "e", "f"];

const th = "border border-mineral-300 bg-mineral-100 px-2 py-1 text-left font-semibold print:bg-mineral-100";
const td = "border border-mineral-300 px-2 py-1 align-top";

/** Aviso sobre o que é decisão humana e o que é sugestão da IA. */
export function CriteriaStatusNote({
  validated,
  total,
  pending,
  cutoff,
  lang,
}: {
  validated: number;
  total: number;
  pending: number;
  cutoff: Date | null;
  lang: Lang;
}) {
  const t = (pt: string, en: string) => (lang === "en" ? en : pt);
  const cutoffText = cutoff ? cutoff.toISOString().slice(0, 10).split("-").reverse().join("/") : null;
  return (
    <p className="mb-3 text-xs text-mineral-600 print:text-mineral-900">
      {cutoffText &&
        t(
          `A avaliação considera só as informações recebidas até ${cutoffText}. `,
          `The assessment is based only on information received up to ${cutoffText}. `
        )}
      {t(
        `Critérios dos protocolos de conformidade do GISTM (ICMM). Esta é uma Gap Analysis, não uma verificação independente de conformidade. `,
        `Criteria from the GISTM conformance protocols (ICMM). This is a gap analysis, not an independent conformance verification. `
      )}
      {t(
        `${validated} de ${total} critérios validados por uma pessoa; os demais são sugestões da IA ainda não validadas`,
        `${validated} of ${total} criteria validated by a reviewer; the others are AI suggestions not yet validated`
      )}
      {pending > 0 && t(` (${pending} sem avaliação)`, ` (${pending} not assessed)`)}.
    </p>
  );
}

/** Resumo por princípio (percentual de cada nível sobre os critérios). */
export function CriteriaSummaryTable({
  principles,
  overall,
  lang,
}: {
  principles: PrincipleBlock[];
  overall: Counts;
  lang: Lang;
}) {
  const t = (pt: string, en: string) => (lang === "en" ? en : pt);
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr>
          <th className={th}>{t("Princípio", "Principle")}</th>
          {CLASS_ORDER.map((c) => (
            <th key={c} className={`${th} text-right`}>
              {CONFORMANCE_LABEL[lang][c]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {principles.map((p) => (
          <tr key={p.number}>
            <td className={td}>{p.number}</td>
            {CLASS_ORDER.map((c) => (
              <td key={c} className={`${td} text-right tabular-nums`}>
                {pctOf(p.counts[c], p.counts.total)}
              </td>
            ))}
          </tr>
        ))}
        <tr className="font-semibold">
          <td className={td}>
            {t("Total", "Total")} ({overall.total} {t("critérios", "criteria")})
          </td>
          {CLASS_ORDER.map((c) => (
            <td key={c} className={`${td} text-right tabular-nums`}>
              {overall[c]} ({pctOf(overall[c], overall.total)})
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/** Tabelas de um princípio: níveis por requisito (a–f) e evidência/lacuna/ação. */
export function PrincipleCriteriaTables({ principle, lang }: { principle: PrincipleBlock; lang: Lang }) {
  const t = (pt: string, en: string) => (lang === "en" ? en : pt);
  const label = (c: FinalClassification | null) => (c ? CONFORMANCE_LABEL[lang][c] : t("Não avaliado", "Not assessed"));
  return (
    <div className="mb-8">
      <h3 className="mb-1 text-sm font-semibold text-mineral-900">
        {t("Princípio", "Principle")} {principle.number} — {principle.name}
      </h3>
      <table className="mb-1 w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className={th} rowSpan={2}>
              {t("Requisito", "Requirement")}
            </th>
            <th className={`${th} text-center`} colSpan={LETTERS.length}>
              {t("Nível por critério", "Conformance per criterion")}
            </th>
            {CLASS_ORDER.map((c) => (
              <th key={c} className={`${th} text-right`} rowSpan={2}>
                {CONFORMANCE_LABEL[lang][c]}
              </th>
            ))}
          </tr>
          <tr>
            {LETTERS.map((l) => (
              <th key={l} className={`${th} text-center`}>
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {principle.requirements.map((r) => (
            <tr key={r.code}>
              <td className={td}>{r.code}</td>
              {LETTERS.map((l) => {
                const c = r.criteria.find((x) => x.label === l);
                return (
                  <td key={l} className={`${td} text-center font-mono`}>
                    {c ? (c.cls ? CLASS_CODE[c.cls] : "?") : "-"}
                    {c && c.cls && !c.validated ? "*" : ""}
                  </td>
                );
              })}
              {CLASS_ORDER.map((c) => (
                <td key={c} className={`${td} text-right tabular-nums`}>
                  {pctOf(r.counts[c], r.counts.total)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mb-3 text-[10px] text-mineral-500 print:text-mineral-900">
        {t(
          "ME = Atende, PM = Atende parcialmente, DM = Não atende, NA = Não se aplica. * sugestão da IA ainda não validada.",
          "ME = Meets, PM = Partially meets, DM = Does not meet, NA = Not applicable. * AI suggestion not yet validated."
        )}
      </p>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className={th}>{t("Requisito", "Requirement")}</th>
            <th className={th}>ID</th>
            <th className={th}>{t("Nível", "Conformance level")}</th>
            <th className={th}>Evidence</th>
            <th className={th}>Gap</th>
            <th className={th}>Action Required</th>
          </tr>
        </thead>
        <tbody>
          {principle.requirements.flatMap((r) =>
            r.criteria.map((c) => (
              <tr key={`${r.code}-${c.label}`} className="break-inside-avoid">
                <td className={td}>{r.code}</td>
                <td className={td}>{c.label}</td>
                <td className={td}>
                  {label(c.cls)}
                  {c.cls && !c.validated ? " *" : ""}
                </td>
                <td className={`${td} whitespace-pre-line`}>{c.evidence}</td>
                <td className={`${td} whitespace-pre-line`}>{c.gap}</td>
                <td className={`${td} whitespace-pre-line`}>{c.action}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
