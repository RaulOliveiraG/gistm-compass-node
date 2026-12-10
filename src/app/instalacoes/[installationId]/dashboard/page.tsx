import Link from "next/link";
import clsx from "clsx";
import { format } from "date-fns";
import {
  ArrowRight,
  Clock,
  FileWarning,
  HelpCircle,
  RefreshCw,
  UploadCloud,
  Sparkles,
  ListChecks,
  ClipboardList,
  Printer,
  ChevronRight,
} from "lucide-react";
import { computeInstallationReport } from "@/lib/report";
import { resolveLang } from "@/lib/lang";
import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody, Card, CardHeader, StatTile, EmptyState } from "@/components/ui";
import { ClassificationIcon, CriticalityBars as CritBars, StatusLegend } from "@/components/StatusIcons";
import { RequirementHeatmap, type HeatmapRow } from "@/components/RequirementHeatmap";
import { shortTitle, shortPrinciple } from "@/lib/short-titles";
import type { FinalClassification } from "@prisma/client";
import { StatusDistributionBar, RankedBarList, CriticalityBars } from "@/components/charts";
import { CycleSwitcher } from "@/components/CycleSwitcher";
import { CompassWheel } from "@/components/CompassWheel";
import { ReadinessLine } from "@/components/ReadinessGauge";
import { PainelTabs } from "@/components/PainelTabs";
import { InfoTip, CriticalityInfo } from "@/components/InfoTip";
import { startNewCycle } from "../actions";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ installationId: string }>;
  searchParams: Promise<{ cycle?: string; lang?: string }>;
}) {
  const { installationId } = await params;
  const { cycle: cycleParam, lang: langParam } = await searchParams;
  const lang = await resolveLang(langParam);
  const report = await computeInstallationReport(installationId, cycleParam, lang);
  const { installation, cycle } = report;
  const base = `/instalacoes/${installation.id}`;

  const [aiSuggestionsCount, newDocCount, reviewCount, heatThemes, heatAssessments] = await Promise.all([
    prisma.assessment.count({
      where: { installationId: installation.id, cycleId: cycle.id, aiClassification: { not: null } },
    }),
    prisma.documentFile.count({ where: { installationId: installation.id, analyzedAt: null } }),
    prisma.assessment.count({
      where: { installationId: installation.id, cycleId: cycle.id, reviewFlag: { not: null } },
    }),
    prisma.theme.findMany({ orderBy: { number: "asc" }, include: { requirements: { orderBy: { code: "asc" } } } }),
    prisma.assessment.findMany({ where: { installationId: installation.id, cycleId: cycle.id } }),
  ]);

  // Mapa de calor (menos texto): status efetivo de cada requisito.
  const byReq = new Map(heatAssessments.map((a) => [a.requirementId, a]));
  const codeKey = (c: string) => c.split(".").map((n) => n.padStart(3, "0")).join(".");
  const heatRows: HeatmapRow[] = heatThemes.map((t) => ({
    number: t.number,
    name: shortPrinciple(t.number, lang === "en" ? t.nameEn ?? t.name : t.name, lang),
    href: `${base}/requisitos?p=${t.number}`,
    items: [...t.requirements]
      .sort((a, b) => codeKey(a.code).localeCompare(codeKey(b.code)))
      .map((r) => {
        const a = byReq.get(r.id);
        const validated = a?.status === "VALIDADO";
        return {
          code: r.code,
          title: shortTitle(r.code, r.title, lang),
          href: `${base}/requisitos/${r.id}`,
          cls: ((validated ? a?.finalClassification : a?.aiClassification) ?? null) as FinalClassification | null,
          validated,
        };
      }),
  }));

  const attention = [
    reviewCount > 0 && {
      icon: <RefreshCw size={15} className="text-state-warn" />,
      text: lang === "en" ? `${reviewCount} validated to review (new document)` : `${reviewCount} validado(s) para rever (documento novo)`,
      href: `${base}/requisitos?st=rever`,
    },
    newDocCount > 0 && aiSuggestionsCount > 0 && {
      icon: <Sparkles size={15} className="text-brand-600" />,
      text: lang === "en" ? `${newDocCount} new document(s) to analyze` : `${newDocCount} documento(s) novo(s) para analisar`,
      href: `${base}/documentos`,
    },
    report.upcomingActions.length > 0 && {
      icon: <Clock size={15} className="text-state-warn" />,
      text: lang === "en" ? `${report.upcomingActions.length} action(s) due in 7 days` : `${report.upcomingActions.length} ação(ões) vencendo em 7 dias`,
      href: `${base}/planos-de-acao`,
    },
    report.expiredDocuments.length > 0 && {
      icon: <FileWarning size={15} className="text-state-bad" />,
      text: lang === "en" ? `${report.expiredDocuments.length} expired document(s)` : `${report.expiredDocuments.length} documento(s) vencido(s)`,
      href: `${base}/documentos`,
    },
    report.expiringDocuments.length > 0 && {
      icon: <FileWarning size={15} className="text-state-warn" />,
      text: lang === "en" ? `${report.expiringDocuments.length} document(s) expiring in 30 days` : `${report.expiringDocuments.length} documento(s) vencendo em 30 dias`,
      href: `${base}/documentos`,
    },
    report.insufficientInfo.length > 0 && {
      icon: <HelpCircle size={15} className="text-state-warn" />,
      text: lang === "en" ? `${report.insufficientInfo.length} requirement(s) with insufficient information` : `${report.insufficientInfo.length} requisito(s) com informação insuficiente`,
      href: `${base}/requisitos`,
    },
    report.pendingRevalidation.length > 0 && {
      icon: <RefreshCw size={15} className="text-state-warn" />,
      text: lang === "en" ? `${report.pendingRevalidation.length} requirement(s) to revalidate (document replaced)` : `${report.pendingRevalidation.length} requisito(s) para revalidar (documento substituído)`,
      href: `${base}/documentos`,
    },
  ].filter(Boolean) as { icon: React.ReactNode; text: string; href: string }[];

  // Um único próximo passo em destaque, no lugar dos quatro atalhos (item 27):
  // o que destrava o trabalho agora.
  const nextStep =
    report.documentsCount === 0
      ? { href: `${base}/documentos`, icon: UploadCloud, title: lang === "en" ? "Import the documentation" : "Importe a documentação", text: lang === "en" ? "Files or a whole folder" : "Arquivos ou uma pasta inteira" }
      : aiSuggestionsCount === 0
        ? { href: `${base}/requisitos`, icon: Sparkles, title: lang === "en" ? "Run the AI analysis" : "Rode a análise da IA", text: lang === "en" ? `${report.documentsCount} document(s) in the base` : `${report.documentsCount} documento(s) na base` }
        : report.pendingAiReview.length > 0
          ? {
              href: `${base}/requisitos?st=pendente`,
              icon: ListChecks,
              title: lang === "en" ? `Validate ${report.pendingAiReview.length} AI suggestions` : `Valide ${report.pendingAiReview.length} sugestões da IA`,
              text: lang === "en" ? `${report.validatedCount} of ${report.totalRequirements} requirements validated` : `${report.validatedCount} de ${report.totalRequirements} requisitos validados`,
            }
          : {
              href: `${base}/planos-de-acao`,
              icon: ClipboardList,
              title: lang === "en" ? "Follow the action plans" : "Acompanhe os planos de ação",
              text: lang === "en" ? `${report.openActions.length} open` : `${report.openActions.length} em aberto`,
            };
  const NextIcon = nextStep.icon;

  return (
    <div>
      <PageHeader
        aside={<PainelTabs installationId={installation.id} search={cycleParam ? `cycle=${cycleParam}` : undefined} />}
        title={lang === "en" ? "Summary" : "Sumário"}
        description={`${installation.name} · ${cycle.name}`}
        action={
          <div className="flex items-center gap-2">
            <CycleSwitcher cycles={report.allCycles} currentCycleId={cycle.id} />
            <Link
              href={`${base}/relatorio?print=1${cycleParam ? `&cycle=${cycleParam}` : ""}`}
              className="btn-secondary rounded-full"
            >
              <Printer size={15} />
              {lang === "en" ? "Generate PDF" : "Gerar PDF"}
            </Link>
          </div>
        }
      />

      <PageBody className="space-y-6">
        {!report.isLatestCycle && (
          <div className="rounded-xl border border-state-warn-line bg-state-warn-soft px-4 py-2.5 text-sm text-mineral-900">
            {lang === "en" ? `Closed cycle (${cycle.name}) — read only.` : `Ciclo encerrado (${cycle.name}) — somente leitura.`}
          </div>
        )}

        {/* Próximo passo */}
        <Link
          href={nextStep.href}
          className="group flex items-center gap-4 rounded-2xl bg-brand-800 px-6 py-5 text-white transition-colors hover:bg-brand-700"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-accent-300">
            <NextIcon size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium uppercase tracking-[0.12em] text-accent-300">{lang === "en" ? "Next step" : "Próximo passo"}</span>
            <span className="mt-0.5 block text-lg font-medium">{nextStep.title}</span>
            <span className="block truncate text-sm text-brand-300">{nextStep.text}</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-brand-300 transition-transform group-hover:translate-x-0.5" />
        </Link>

        {/* Indicadores: cada número leva à lista correspondente. */}
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatTile
            label={lang === "en" ? "Compliance" : "Atendimento"}
            value={report.overallCompliance !== null ? `${report.overallCompliance}%` : "—"}
            hint={lang === "en" ? `${report.totalmente} of ${report.applicable} applicable` : `${report.totalmente} de ${report.applicable} aplicáveis`}
            href={`${base}/requisitos?cls=ATENDE_TOTALMENTE`}
          />
          <StatTile
            label={lang === "en" ? "Validated" : "Validados"}
            value={`${report.validatedCount}/${report.totalRequirements}`}
            hint={report.aiOnlyCount > 0 ? (lang === "en" ? `${report.aiOnlyCount} awaiting validation` : `${report.aiOnlyCount} aguardando validação`) : undefined}
            href={`${base}/requisitos?st=validado`}
          />
          <StatTile
            label={lang === "en" ? "High gaps" : "Gaps altos"}
            value={String(report.criticalityCounts.alta)}
            info={<CriticalityInfo />}
            href={`${base}/requisitos?crit=ALTA`}
          />
          <StatTile
            label={lang === "en" ? "Overdue actions" : "Ações vencidas"}
            value={String(report.overdueActions.length)}
            hint={lang === "en" ? `${report.openActions.length} open` : `${report.openActions.length} em aberto`}
            tone={report.overdueActions.length > 0 ? "critical" : "default"}
            href={`${base}/planos-de-acao?prazo=vencidas`}
          />
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
          <Card className="overflow-hidden lg:col-span-3">
            <CardHeader
              title={lang === "en" ? "GISTM Compass" : "Bússola GISTM"}
              info={
                <InfoTip label={lang === "en" ? "How to read" : "Como ler"}>
                  {lang === "en"
                    ? "Each slice is a principle, colored by its validated compliance. The center shows the readiness index (0 to 100): Ready ≥ 70 · Attention ≥ 40 · Critical < 40."
                    : "Cada fatia é um princípio, colorido pelo atendimento validado. No centro, o índice de prontidão (0 a 100): Pronta ≥ 70 · Atenção ≥ 40 · Crítica < 40."}
                </InfoTip>
              }
              action={
                <div className="hidden flex-wrap gap-3 text-xs text-mineral-500 sm:flex">
                  <Legend color="#2e9e5b" label={lang === "en" ? "Good" : "Boa"} />
                  <Legend color="#e0a21b" label={lang === "en" ? "Attention" : "Atenção"} />
                  <Legend color="#d2453b" label={lang === "en" ? "Critical" : "Crítico"} />
                  <Legend color="#8c9aab" label={lang === "en" ? "Not analyzed" : "Sem análise"} />
                </div>
              }
            />
            <div className="flex items-center justify-center p-6">
              <CompassWheel
                themes={report.wheelThemes}
                installationId={installation.id}
                center={<ReadinessLine score={report.readinessScore} />}
                gap={report.validatedCount > 0 ? 100 - report.readinessScore : undefined}
                size={340}
                lang={lang}
              />
            </div>
          </Card>

          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader title={lang === "en" ? "Classification" : "Classificação"} subtitle={lang === "en" ? `${report.analyzedCount} of ${report.totalRequirements} analyzed` : `${report.analyzedCount} de ${report.totalRequirements} analisados`} />
              <div className="space-y-5 px-5 py-5">
                {report.analyzedCount === 0 ? (
                  <EmptyState>{lang === "en" ? "Run the AI analysis to see the distribution." : "Rode a análise da IA para ver a distribuição."}</EmptyState>
                ) : (
                  <StatusDistributionBar segments={report.distributionSegments} total={report.analyzedCount} />
                )}
                {report.criticalityCounts.alta + report.criticalityCounts.media + report.criticalityCounts.baixa > 0 && (
                  <div className="border-t border-mineral-100 pt-4">
                    <p className="mb-3 text-xs font-medium text-mineral-500">{lang === "en" ? "Gap criticality" : "Criticidade dos gaps"}</p>
                    <CriticalityBars
                      alta={report.criticalityCounts.alta}
                      media={report.criticalityCounts.media}
                      baixa={report.criticalityCounts.baixa}
                      lang={lang}
                    />
                  </div>
                )}
              </div>
            </Card>

            {attention.length > 0 && (
              <Card>
                <CardHeader title={lang === "en" ? "Needs attention" : "Precisa de atenção"} />
                <ul className="divide-y divide-mineral-100">
                  {attention.map((item) => (
                    <li key={item.text}>
                      <Link href={item.href} className="flex items-center gap-2.5 px-5 py-3 text-sm hover:bg-mineral-50">
                        {item.icon}
                        <span className="flex-1 text-mineral-700">{item.text}</span>
                        <ChevronRight size={14} className="text-mineral-300" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>

        <Card>
          <CardHeader
            title={lang === "en" ? "Map of the 77 requirements" : "Mapa dos 77 requisitos"}
            action={<span className="hidden sm:block"><StatusLegend lang={lang} /></span>}
          />
          <div className="overflow-x-auto px-5 py-5">
            <RequirementHeatmap rows={heatRows} />
          </div>
        </Card>

        {/* Detalhes recolhidos: texto e listas longas só para quem quiser. */}
        <details className="group rounded-2xl border border-mineral-200/80 bg-white shadow-[var(--shadow-card)]">
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 [&::-webkit-details-marker]:hidden">
            <span className="text-sm font-semibold text-mineral-900">{lang === "en" ? "More details" : "Mais detalhes"}</span>
            <span className="flex items-center gap-1 text-xs text-mineral-500">
              <ChevronRight size={14} className="transition-transform group-open:rotate-90" />
            </span>
          </summary>
          <div className="space-y-6 border-t border-mineral-100 px-5 py-5">
            <section>
              <p className="label-caps mb-2">{lang === "en" ? "Executive summary" : "Síntese executiva"}</p>
              <p className="max-w-4xl text-sm leading-relaxed text-mineral-700">{report.executiveSummary}</p>
              {report.previousCycleComparison && report.previousCycleComparison.delta !== null && (
                <p className="mt-2 text-sm text-mineral-600">
                  {lang === "en" ? "Compared with " : "Em relação a "}{report.previousCycleComparison.previousCycleName}:{" "}
                  <span
                    className={clsx(
                      "font-semibold",
                      report.previousCycleComparison.delta > 0 ? "text-state-ok" : report.previousCycleComparison.delta < 0 ? "text-state-bad" : "text-mineral-700"
                    )}
                  >
                    {report.previousCycleComparison.delta > 0 ? "+" : ""}
                    {report.previousCycleComparison.delta} p.p.
                  </span>
                </p>
              )}
            </section>

            <section>
              <p className="label-caps mb-2">{lang === "en" ? "Compliance by principle (%)" : "Atendimento por princípio (%)"}</p>
              <RankedBarList items={report.themeBars} maxValue={100} />
            </section>

            <section>
              <p className="label-caps mb-2">{lang === "en" ? "Compliance by topic" : "Atendimento por tópico"}</p>
              <RankedBarList items={report.principleBars} maxValue={100} />
            </section>

            <section>
              <p className="label-caps mb-2">{lang === "en" ? `Gaps (${report.gapsList.length})` : `Lacunas (${report.gapsList.length})`}</p>
              {report.gapsList.length === 0 ? (
                <p className="text-sm text-mineral-500">{lang === "en" ? "No gaps recorded." : "Nenhuma lacuna registrada."}</p>
              ) : (
                <ul className="max-h-96 divide-y divide-mineral-100 overflow-y-auto rounded-xl border border-mineral-100">
                  {report.gapsList.map((g) => (
                    <li key={g.id}>
                      <Link href={`${base}/requisitos/${g.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-mineral-50">
                        <span className="w-10 shrink-0 font-mono text-xs text-mineral-500">{g.code}</span>
                        <span className="min-w-0 flex-1 truncate text-mineral-700">{shortTitle(g.code, g.title, lang)}</span>
                        <ClassificationIcon value={g.classification} validated={!g.preliminary} size={20} lang={lang} />
                        <CritBars value={g.criticality} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {report.overdueActions.length > 0 && (
              <section>
                <p className="label-caps mb-2">{lang === "en" ? "Overdue actions" : "Ações vencidas"}</p>
                <ul className="divide-y divide-mineral-100 rounded-xl border border-mineral-100">
                  {report.overdueActions.slice(0, 8).map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="truncate text-mineral-700">{a.description}</span>
                      <span className="shrink-0 text-xs font-medium text-state-bad">
                        {lang === "en" ? "due" : "venceu em"} {format(a.dueDate!, "dd/MM/yyyy")}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {report.isLatestCycle && (
              <section>
                <p className="label-caps mb-2">{lang === "en" ? "Cycles" : "Ciclos"}</p>
                {/* Ação que não se desfaz: confirmação antes de encerrar (item 7). */}
                <details className="relative inline-block">
                  <summary className="btn-secondary cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    {lang === "en" ? "Close current cycle and start a new one" : "Encerrar ciclo atual e iniciar novo"}
                  </summary>
                  <form
                    action={startNewCycle.bind(null, installation.id, cycle.id)}
                    className="mt-2 w-80 space-y-3 rounded-xl border border-mineral-200 bg-white p-4 shadow-[var(--shadow-float)]"
                  >
                    <p className="text-sm font-semibold text-mineral-900">{lang === "en" ? `Close ${cycle.name}?` : `Encerrar ${cycle.name}?`}</p>
                    <p className="text-xs text-mineral-600">
                      {lang === "en"
                        ? "The current cycle becomes read only. The new one starts with no assessments; documents stay available. A closed cycle cannot be reopened."
                        : "O ciclo atual fica só para consulta. O novo começa sem avaliações; os documentos continuam disponíveis. Não dá para reabrir o ciclo encerrado."}
                    </p>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-mineral-600">{lang === "en" ? "New cycle name" : "Nome do novo ciclo"}</span>
                      <input name="name" required className="input w-full" defaultValue={nextCycleName(cycle.name)} />
                    </label>
                    <button type="submit" className="btn-primary w-full">
                      {lang === "en" ? "Close and start" : "Encerrar e iniciar"}
                    </button>
                  </form>
                </details>
              </section>
            )}
          </div>
        </details>
      </PageBody>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

/** "Ciclo 2026.1" → "Ciclo 2026.2"; sem número no fim, sugere o ano atual. */
function nextCycleName(current: string): string {
  const m = current.match(/^(.*?)(\d+)$/);
  if (m) return `${m[1]}${Number(m[2]) + 1}`;
  return `Ciclo ${new Date().getFullYear()}.1`;
}
