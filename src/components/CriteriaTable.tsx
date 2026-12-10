import clsx from "clsx";
import type { CriterionAssessment, FinalClassification, RequirementCriterion } from "@prisma/client";
import { Card, CardHeader, ClassificationBadge, EmptyState } from "@/components/ui";
import { validateCriterion } from "@/app/instalacoes/[installationId]/requisitos/actions";
import { CONFORMANCE_LABEL, consolidate, effectiveCriterionClass } from "@/lib/criteria-assessment";

type Lang = "pt" | "en";

const ORDER: FinalClassification[] = ["ATENDE_TOTALMENTE", "ATENDE_PARCIALMENTE", "NAO_ATENDE", "NAO_SE_APLICA"];

export interface CriteriaRow {
  criterion: RequirementCriterion;
  assessment: CriterionAssessment | null;
}

/**
 * Tabela de critérios (a, b, c…) do requisito, no formato de uma Gap
 * Analysis: nível de conformidade, evidência, lacuna e ação requerida. Cada
 * critério tem a sugestão da IA e um formulário para a pessoa validar.
 */
export function CriteriaTable({
  rows,
  lang,
  installationId,
  requirementId,
  assessmentId,
  editable,
}: {
  rows: CriteriaRow[];
  lang: Lang;
  installationId: string;
  requirementId: string;
  assessmentId: string;
  editable: boolean;
}) {
  const t = (pt: string, en: string) => (lang === "en" ? en : pt);
  const effective = rows.map((r) =>
    r.assessment ? effectiveCriterionClass(r.assessment) : { cls: null, validated: false }
  );
  const validatedCount = effective.filter((e) => e.validated).length;
  const consolidated = consolidate(effective.map((e) => e.cls));

  return (
    <Card>
      <CardHeader
        title={t("Critérios do requisito", "Requirement criteria")}
        subtitle={
          rows.length === 0
            ? t("Sem critérios cadastrados", "No criteria in the catalog")
            : t(
                `${validatedCount} de ${rows.length} validados` +
                  (consolidated ? ` · resultado dos critérios: ${CONFORMANCE_LABEL.pt[consolidated]}` : ""),
                `${validatedCount} of ${rows.length} validated` +
                  (consolidated ? ` · criteria result: ${CONFORMANCE_LABEL.en[consolidated]}` : "")
              )
        }
      />
      <div className="px-5 py-4">
        <p className="mb-3 text-[11px] leading-relaxed text-mineral-500">
          {t(
            "Critérios do protocolo de conformidade do GISTM (ICMM). O \"Não se aplica\" automático pelo perfil e o guia de julgamento usado pela IA são critérios da equipe, não texto do Standard: confirme ao validar.",
            "Criteria from the GISTM conformance protocol (ICMM). The automatic \"Not applicable\" from the facility profile and the judgment guide used by the AI are team criteria, not text of the Standard: confirm when validating."
          )}
        </p>
        {rows.length === 0 ? (
          <EmptyState>{t("Este requisito não tem critérios no catálogo.", "This requirement has no criteria in the catalog.")}</EmptyState>
        ) : (
          <ol className="space-y-3">
            {rows.map(({ criterion, assessment }, i) => {
              const eff = effective[i];
              const validated = eff.validated;
              const evidence = validated ? assessment?.finalEvidence : assessment?.aiEvidence;
              const gap = validated ? assessment?.finalGap : assessment?.aiGap;
              const action = validated ? assessment?.finalAction : assessment?.aiAction;
              const text = lang === "pt" && criterion.textPt ? criterion.textPt : criterion.text;
              const examples = lang === "en" ? criterion.examplesEn ?? criterion.examplesPt : criterion.examplesPt ?? criterion.examplesEn;
              const examplesInPt = lang === "en" && !criterion.examplesEn && !!criterion.examplesPt;
              return (
                <li key={criterion.id} className="rounded-xl border border-mineral-200 bg-white">
                  <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 flex-1 gap-2.5">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                        {criterion.label}
                      </span>
                      <p className="min-w-0 text-sm text-mineral-800">{text}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <ClassificationBadge value={eff.cls} lang={lang} />
                      <span
                        className={clsx(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                          validated
                            ? "bg-state-ok-soft text-state-ok"
                            : "border border-dashed border-brand-300 text-brand-600"
                        )}
                      >
                        {validated ? t("Validado", "Validated") : eff.cls ? t("Sugestão IA", "AI suggestion") : "—"}
                      </span>
                    </div>
                  </div>

                  {examples && (
                    <details className="border-t border-mineral-100 px-4 py-2 text-xs text-mineral-600">
                      <summary className="cursor-pointer font-medium text-mineral-500 hover:text-mineral-800">
                        {t("Exemplos de evidência (protocolo do ICMM)", "Evidence examples (ICMM protocol)")}
                        {examplesInPt ? " — em português" : ""}
                      </summary>
                      <p className="mt-1.5 whitespace-pre-line">{examples}</p>
                    </details>
                  )}

                  {(evidence || gap || action) && (
                    <dl className="grid gap-3 border-t border-mineral-100 px-4 py-3 text-xs text-mineral-700 md:grid-cols-3">
                      <Field label="Evidence" value={evidence} />
                      <Field label="Gap" value={gap} />
                      <Field label="Action Required" value={action} />
                    </dl>
                  )}

                  {editable && (
                    <details className="border-t border-mineral-100">
                      <summary className="cursor-pointer px-4 py-2 text-xs font-medium text-brand-600 hover:underline">
                        {validated ? t("Revisar validação", "Review validation") : t("Validar critério", "Validate criterion")}
                      </summary>
                      <form action={validateCriterion} className="space-y-2 px-4 pb-4">
                        <input type="hidden" name="installationId" value={installationId} />
                        <input type="hidden" name="assessmentId" value={assessmentId} />
                        <input type="hidden" name="requirementId" value={requirementId} />
                        <input type="hidden" name="criterionId" value={criterion.id} />
                        <select
                          name="finalClassification"
                          defaultValue={eff.cls ?? ""}
                          required
                          className="w-full rounded-lg border border-mineral-200 px-3 py-2 text-sm"
                        >
                          <option value="" disabled>
                            {t("Nível de conformidade", "Conformance level")}
                          </option>
                          {ORDER.map((c) => (
                            <option key={c} value={c}>
                              {CONFORMANCE_LABEL[lang][c]}
                            </option>
                          ))}
                        </select>
                        <TextArea name="finalEvidence" label="Evidence" value={evidence} />
                        <TextArea name="finalGap" label="Gap" value={gap} />
                        <TextArea name="finalAction" label="Action Required" value={action} />
                        <button
                          type="submit"
                          className="btn-primary rounded-lg px-3 py-2 text-xs font-medium"
                        >
                          {t("Validar critério", "Validate criterion")} {criterion.label}
                        </button>
                      </form>
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Card>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 font-semibold uppercase tracking-wide text-mineral-500">{label}</dt>
      <dd className="whitespace-pre-line break-words">{value || "-"}</dd>
    </div>
  );
}

function TextArea({ name, label, value }: { name: string; label: string; value: string | null | undefined }) {
  return (
    <label className="block text-xs font-medium text-mineral-600">
      {label}
      <textarea
        name={name}
        defaultValue={value ?? ""}
        rows={name === "finalEvidence" ? 5 : 3}
        className="mt-1 w-full rounded-lg border border-mineral-200 px-3 py-2 text-sm font-normal text-mineral-800"
      />
    </label>
  );
}
