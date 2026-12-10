import type { Installation } from "@prisma/client";
import { PHASE_LABELS } from "@/lib/applicability";
import { InfoTip } from "@/components/InfoTip";

/**
 * Campos do cadastro da estrutura (itens 10, 11 e 12), em etapas
 * numeradas. Usado na criação (lista de estruturas) e na edição
 * (aba "Dados da estrutura").
 */
const PHASE_LABELS_EN: Record<string, string> = {
  NOVA: "New (in design)",
  EM_CONSTRUCAO: "Under construction",
  OPERACAO: "In operation",
  INATIVA: "Inactive",
  FECHAMENTO: "Closing / closed",
};

export function InstallationFormFields({
  installation,
  lang = "pt",
}: {
  installation?: Installation | null;
  lang?: "pt" | "en";
}) {
  const v = installation;
  const en = lang === "en";
  return (
    <div className="space-y-6">
      <Step n={1} title={en ? "Structure" : "Estrutura"}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={en ? "Structure name" : "Nome da estrutura"}>
            <input name="name" required defaultValue={v?.name ?? ""} className="input" placeholder={en ? "E.g.: North Dam" : "Ex.: Barragem Norte"} />
          </Field>
          <Field label={en ? "Location" : "Local"}>
            <input name="location" defaultValue={v?.location ?? ""} className="input" placeholder={en ? "E.g.: Ouro Preto/MG" : "Ex.: Ouro Preto/MG"} />
          </Field>
        </div>
      </Step>

      <Step n={2} title={en ? "Status and classification" : "Situação e classificação"}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field
            label={en ? "Structure phase" : "Fase da estrutura"}
            info={
              <InfoTip label={en ? "Why the phase matters" : "Por que a fase importa"}>
                {en
                  ? "New or under-construction structures get an automatic \"Not applicable\" on requirements that only apply to existing structures. The mark enters as a suggestion and still needs validation."
                  : "Estruturas novas ou em construção recebem \"Não se aplica\" automático nos requisitos que valem só para estruturas existentes. A marcação entra como sugestão e ainda precisa de validação."}
              </InfoTip>
            }
          >
            <select name="phase" defaultValue={v?.phase ?? "OPERACAO"} className="input">
              {Object.entries(PHASE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {en ? PHASE_LABELS_EN[value] : label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={en ? "Has a DPA classification?" : "Já tem classificação de DPA?"}>
            <select
              name="hasDpaClassification"
              defaultValue={v?.hasDpaClassification === true ? "SIM" : v?.hasDpaClassification === false ? "NAO" : ""}
              className="input"
            >
              <option value="">{en ? "Not informed" : "Não informado"}</option>
              <option value="SIM">{en ? "Yes" : "Sim"}</option>
              <option value="NAO">{en ? "No" : "Não"}</option>
            </select>
          </Field>
          <Field label={en ? "DPA class" : "Classe de DPA"}>
            <select name="dpaClassification" defaultValue={v?.dpaClassification ?? ""} className="input">
              <option value="">—</option>
              <option value="ALTO">{en ? "High" : "Alto"}</option>
              <option value="MEDIO">{en ? "Medium" : "Médio"}</option>
              <option value="BAIXO">{en ? "Low" : "Baixo"}</option>
            </select>
          </Field>
        </div>
      </Step>

      <Step n={3} title={en ? "Responsible persons" : "Responsáveis"}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={en ? "Registered Engineer (EoR)" : "Engenheiro de Registro (EdR / EoR)"}>
            <input name="eorName" defaultValue={v?.eorName ?? ""} className="input" placeholder="Nome" />
          </Field>
          <Field label={en ? "EoR company" : "Empresa do EoR"}>
            <input name="eorCompany" defaultValue={v?.eorCompany ?? ""} className="input" />
          </Field>
          <Field label={en ? "EoR e-mail" : "E-mail do EoR"}>
            <input type="email" name="eorEmail" defaultValue={v?.eorEmail ?? ""} className="input" />
          </Field>
          <Field label={en ? "Responsible engineer (RTER / RTFE)" : "Engenheiro Responsável (RTER / RTFE)"}>
            <input name="rtfeName" defaultValue={v?.rtfeName ?? ""} className="input" />
          </Field>
          <Field label={en ? "Accountable executive" : "Executivo Responsável"}>
            <input name="accountableExecutive" defaultValue={v?.accountableExecutive ?? ""} className="input" />
          </Field>
          <Field label={en ? "Other people (one per line)" : "Demais pessoas (uma por linha)"} className="sm:col-span-3">
            <textarea
              name="otherResponsibles"
              rows={3}
              defaultValue={v?.otherResponsibles ?? ""}
              className="input"
              placeholder={en ? "E.g.: Maria Silva — Geotechnics\nJohn Smith — Environment" : "Ex.: Maria Silva — Geotecnia\nJoão Souza — Meio ambiente"}
            />
          </Field>
        </div>
      </Step>

      <Step n={4} title={en ? "Legal framework" : "Enquadramento legal"}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Field
            label={en ? "Country" : "País"}
            info={
              <InfoTip label={en ? "Why the country matters" : "Por que o país importa"}>
                {en
                  ? "Defines which laws appear in the \"Standards & deadlines\" tab. Outside Brazil, only GISTM applies."
                  : "Define quais leis entram na aba \"Normas e prazos\". Fora do Brasil, só o GISTM é aplicado."}
              </InfoTip>
            }
          >
            <input name="country" maxLength={2} defaultValue={v?.country ?? "BR"} className="input uppercase" placeholder="BR" />
          </Field>
          <Field label={en ? "State (UF)" : "Estado (UF)"}>
            <input name="uf" maxLength={2} defaultValue={v?.uf ?? ""} className="input uppercase" placeholder="MG" />
          </Field>
          <Field label={en ? "Included in PNSB?" : "Inserida na PNSB?"}>
            <YesNo name="inPnsb" value={v?.inPnsb} lang={lang} />
          </Field>
          <Field label={en ? "Risk category (CRI)" : "Categoria de Risco (CRI)"}>
            <select name="criClassification" defaultValue={v?.criClassification ?? ""} className="input">
              <option value="">—</option>
              <option value="ALTO">{en ? "High" : "Alto"}</option>
              <option value="MEDIO">{en ? "Medium" : "Médio"}</option>
              <option value="BAIXO">{en ? "Low" : "Baixo"}</option>
            </select>
          </Field>
          <Field label={en ? "Construction method" : "Método construtivo"}>
            <select name="constructionMethod" defaultValue={v?.constructionMethod ?? ""} className="input">
              <option value="">—</option>
              <option value="MONTANTE">{en ? "Upstream raise" : "Alteamento a montante"}</option>
              <option value="JUSANTE">{en ? "Downstream raise" : "Alteamento a jusante"}</option>
              <option value="LINHA_DE_CENTRO">{en ? "Centerline" : "Linha de centro"}</option>
              <option value="ETAPA_UNICA">{en ? "Single stage" : "Etapa única"}</option>
              <option value="OUTRO">{en ? "Other" : "Outro"}</option>
            </select>
          </Field>
          <Field label={en ? "Consequence class (GISTM)" : "Classe de consequência (GISTM)"}>
            <select name="gistmConsequence" defaultValue={v?.gistmConsequence ?? ""} className="input">
              <option value="">—</option>
              <option value="BAIXA">{en ? "Low" : "Baixa"}</option>
              <option value="SIGNIFICATIVA">{en ? "Significant" : "Significativa"}</option>
              <option value="ALTA">{en ? "High" : "Alta"}</option>
              <option value="MUITO_ALTA">{en ? "Very high" : "Muito alta"}</option>
              <option value="EXTREMA">{en ? "Extreme" : "Extrema"}</option>
            </select>
          </Field>
          <Field label={en ? "Community in the ZAS?" : "Comunidade na ZAS?"}>
            <YesNo name="zasCommunity" value={v?.zasCommunity} lang={lang} />
          </Field>
        </div>
      </Step>

      <Step n={5} title={en ? "GISTM profile" : "Perfil GISTM"}>
        <p className="mb-3 text-xs text-mineral-500">
          {en
            ? "Defines which GISTM criteria apply to this structure (e.g. requirements only for new facilities, after a failure, or by consequence class). Leave \"Not informed\" if unsure: the AI then decides from the documents."
            : "Define quais critérios do GISTM se aplicam a esta estrutura (ex.: requisitos só para estruturas novas, só após ruptura ou por classe de consequência). Deixe \"Não informado\" se não souber: a IA decide pela documentação."}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={en ? "Raise or expansion planned or under way?" : "Alteamento ou ampliação previsto ou em execução?"}>
            <YesNo name="plannedExpansion" value={v?.plannedExpansion} lang={lang} />
          </Field>
          <Field label={en ? "Indigenous or tribal people potentially affected?" : "Povos indígenas ou tribais potencialmente afetados?"}>
            <YesNo name="indigenousPeople" value={v?.indigenousPeople} lang={lang} />
          </Field>
          <Field label={en ? "Credible flow failure scenario?" : "Cenário plausível de ruptura com fluxo?"}>
            <YesNo name="credibleFlowFailure" value={v?.credibleFlowFailure} lang={lang} />
          </Field>
          <Field label={en ? "Has a catastrophic failure occurred?" : "Já houve ruptura catastrófica?"}>
            <YesNo name="catastrophicFailure" value={v?.catastrophicFailure} lang={lang} />
          </Field>
          <Field label={en ? "EoR is an in-house employee?" : "O EoR é do quadro do Operador?"}>
            <YesNo name="eorInHouse" value={v?.eorInHouse} lang={lang} />
          </Field>
        </div>
      </Step>
    </div>
  );
}

function YesNo({
  name,
  value,
  lang,
}: {
  name: string;
  value: boolean | null | undefined;
  lang: "pt" | "en";
}) {
  const en = lang === "en";
  return (
    <select name={name} defaultValue={value === true ? "SIM" : value === false ? "NAO" : ""} className="input">
      <option value="">{en ? "Not informed" : "Não informado"}</option>
      <option value="SIM">{en ? "Yes" : "Sim"}</option>
      <option value="NAO">{en ? "No" : "Não"}</option>
    </select>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-mineral-900">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-600">
          {n}
        </span>
        {title}
      </p>
      {children}
    </section>
  );
}

function Field({
  label,
  info,
  children,
  className,
}: {
  label: string;
  info?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  // <div> e não <label>: o InfoTip é interativo e não pode ficar dentro de um <label>.
  return (
    <div className={className}>
      <span className="mb-1 flex items-center gap-1 text-xs font-medium text-mineral-600">
        {label}
        {info}
      </span>
      {children}
    </div>
  );
}
