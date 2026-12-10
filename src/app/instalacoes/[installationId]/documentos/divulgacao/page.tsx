import { format } from "date-fns";
import { BrandSignature, BrandTagline, NorthHemisphere } from "@/components/CompassMark";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getInstallationContext } from "@/lib/context";
import { PrintButton } from "@/components/PrintButton";
import { resolveLang } from "@/lib/lang";

export const dynamic = "force-dynamic";

export default async function DisclosurePackagePage({
  params,
  searchParams,
}: {
  params: Promise<{ installationId: string }>;
  searchParams: Promise<{ cycle?: string; lang?: string }>;
}) {
  const { installationId } = await params;
  const { cycle: cycleParam, lang: langParam } = await searchParams;
  const lang = await resolveLang(langParam);
  const { installation, cycle } = await getInstallationContext(installationId, cycleParam);

  const documents = await prisma.documentFile.findMany({
    where: { installationId: installation.id, confidentiality: "PUBLICO", disclosureApproved: true },
    orderBy: [{ targetAudience: "asc" }, { title: "asc" }],
    omit: { extractedText: true },
  });

  const groups = new Map<string, typeof documents>();
  for (const doc of documents) {
    // Público de destino digitado pelo usuário fica como foi escrito; só o rótulo padrão é traduzido.
    const key = doc.targetAudience?.trim() || "Público geral";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(doc);
  }

  return (
    <div className="print:bg-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-8 pt-6 print:hidden">
        <Link
          href={`/instalacoes/${installation.id}/documentos`}
          className="flex items-center gap-1.5 text-sm text-mineral-500 hover:text-mineral-700"
        >
          <ArrowLeft size={14} />
          {lang === "en" ? "Back to documents" : "Voltar para documentos"}
        </Link>
        <PrintButton lang={lang} />
      </div>

      <header className="relative mt-6 overflow-hidden bg-brand-800 px-8 py-10 text-white print:mt-0 print:break-after-page">
        <NorthHemisphere />
        <div className="relative mx-auto max-w-4xl">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <BrandSignature tone="dark" height={48} />
            <BrandTagline tone="dark" />
          </div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent-300">
            {lang === "en" ? "Public disclosure package" : "Pacote de divulgação pública"}
          </p>
          <h1 className="mt-3 max-w-2xl font-display text-3xl font-medium leading-tight text-balance">
            {installation.name}
          </h1>
          <p className="mt-2 text-sm text-mineral-300">
            {cycle.name} · {lang === "en" ? "generated on" : "gerado em"} {format(new Date(), lang === "en" ? "MM/dd/yyyy 'at' HH:mm" : "dd/MM/yyyy 'às' HH:mm")}
          </p>
          <p className="mt-4 max-w-2xl text-sm text-mineral-300">
            {lang === "en"
              ? "Documents already approved for public disclosure, grouped by target audience — in line with the transparency and access to information commitments of GISTM (Principle 15). Internal-use documents or documents not yet approved do not appear here."
              : "Documentos já aprovados para divulgação pública, organizados por público de destino — em linha com os compromissos de transparência e acesso à informação previstos no GISTM (Princípio 15). Documentos de uso interno ou ainda não aprovados não aparecem aqui."}
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-8 py-10 print:px-0 print:py-8">
        {documents.length === 0 ? (
          <p className="text-sm text-mineral-500">
            {lang === "en" ? "No document approved for public disclosure yet. Approve documents in " : "Nenhum documento aprovado para divulgação pública ainda. Aprove documentos em"}{" "}
            <Link href={`/instalacoes/${installation.id}/documentos`} className="text-brand-700 hover:underline">
              {lang === "en" ? "Document management" : "Gestão documental"}
            </Link>
            .
          </p>
        ) : (
          [...groups.entries()].map(([audience, docs]) => (
            <section key={audience} className="mb-9 break-inside-avoid">
              <h2 className="mb-3 border-b border-mineral-200 pb-2 font-display text-lg font-medium text-mineral-900 print:border-mineral-900">
                {audience === "Público geral" && lang === "en" ? "General public" : audience}
              </h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-mineral-200 text-left text-xs text-mineral-500 print:border-mineral-900 print:text-mineral-900">
                    <th className="py-1.5 pr-3 font-medium">{lang === "en" ? "Document" : "Documento"}</th>
                    <th className="py-1.5 pr-3 font-medium">{lang === "en" ? "Type" : "Tipo"}</th>
                    <th className="py-1.5 pr-3 font-medium">{lang === "en" ? "Version" : "Versão"}</th>
                    <th className="py-1.5 font-medium">{lang === "en" ? "Approved" : "Aprovado"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-mineral-100 print:divide-mineral-300">
                  {docs.map((doc) => (
                    <tr key={doc.id}>
                      <td className="py-2 pr-3 text-mineral-800 print:text-mineral-900">
                        <span className="flex items-center gap-1.5">
                          <ShieldCheck size={13} className="shrink-0 text-state-ok print:hidden" />
                          {doc.title}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-mineral-600 print:text-mineral-900">{doc.type}</td>
                      <td className="py-2 pr-3 text-mineral-600 print:text-mineral-900">{doc.version ?? "—"}</td>
                      <td className="py-2 text-xs text-mineral-500 print:text-mineral-900">
                        {doc.disclosureApprovedBy}
                        {doc.disclosureApprovedAt && ` · ${format(doc.disclosureApprovedAt, "dd/MM/yyyy")}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        )}

        <footer className="mt-12 border-t border-mineral-200 pt-4 text-xs text-mineral-500 print:text-mineral-900">
          {lang === "en"
            ? `GISTM Compass — public disclosure package generated automatically from the documents approved for public disclosure in ${installation.name}.`
            : `GISTM Compass — pacote de divulgação gerado automaticamente a partir dos documentos aprovados para divulgação pública em ${installation.name}.`}
        </footer>
      </div>
    </div>
  );
}
