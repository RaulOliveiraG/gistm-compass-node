import { prisma } from "@/lib/prisma";
import type {
  EvidenceRobustness,
  FinalClassification,
  GapCriticality,
  InfoSufficiency,
  Requirement,
} from "@prisma/client";
import { runDocumentAgent, AiAgentNotConfiguredError } from "@/lib/ai-agent";
import { aggregateItems, rubricPrompt } from "@/lib/assessment-rubric";
import { requirementGuidance } from "@/lib/requirement-guidance";
import type { CriterionExample } from "@/lib/criterion-examples";

/**
 * Avaliação de conformidade com IA real (Claude), agora sobre o núcleo agêntico
 * (`ai-agent.ts`). Em vez de julgar a partir de 6 trechos truncados escolhidos
 * por palavra-chave, a IA tem acesso à base documental inteira: localiza,
 * consulta o conteúdo integral, cruza documentos e só então classifica.
 *
 * Régua de rigor em `assessment-rubric.ts`. A IA avalia cada critério do
 * requisito (a, b, c… do protocolo de conformidade) no formato de uma Gap
 * Analysis: nível de conformidade, evidência com a fonte, lacuna e ação
 * requerida. O resultado do requisito é consolidado a partir dos critérios
 * (`aggregateItems`). Não conclui
 * ausência de forma precipitada: verifica documentos relacionados e termos
 * equivalentes antes de dizer que não localizou.
 *
 * Qualquer falha (sem chave, erro, JSON inválido, enum fora do esperado) retorna
 * null — quem chamou cai de volta para a heurística determinística.
 */

const VALID_CLASSIFICATION: ReadonlySet<string> = new Set([
  "ATENDE_TOTALMENTE",
  "ATENDE_PARCIALMENTE",
  "NAO_ATENDE",
  "NAO_SE_APLICA",
]);
const VALID_ROBUSTNESS: ReadonlySet<string> = new Set(["ROBUSTA", "PARCIAL", "FRACA", "AUSENTE"]);
const VALID_CRITICALITY: ReadonlySet<string> = new Set(["ALTA", "MEDIA", "BAIXA", "NAO_SE_APLICA"]);
const VALID_INFO_SUFFICIENCY: ReadonlySet<string> = new Set(["SUFICIENTE", "INSUFICIENTE"]);

export interface CriterionInput {
  id: string;
  label: string;
  text: string;
  /** Exemplos de evidência do protocolo do ICMM (oficiais). */
  examples?: string | null;
}

export interface CriterionResult {
  criterionId: string;
  label: string;
  classification: FinalClassification;
  evidence: string;
  gap: string;
  action: string;
}

export interface RealAiAssessment {
  classification: FinalClassification;
  robustness: EvidenceRobustness;
  criticality: GapCriticality;
  infoSufficiency: InfoSufficiency;
  confidence: number;
  justification: string;
  evidences: { documentId: string; excerpt: string }[];
  /** Avaliação de cada critério (a, b, c…). Vazia se a IA não devolveu todos. */
  criteria: CriterionResult[];
}

export interface AssessmentOptions {
  /** Gap Analysis de consultoria para este requisito: referência, não verdade. */
  priorAnalysis?: string | null;
  /** Idioma do texto de evidência, lacuna e ação. */
  language?: "en" | "pt";
  /** Data de corte: só vale informação até esta data. */
  informationCutoff?: Date | null;
  /** Perfil da estrutura (fase, classe de consequência…), em texto. */
  profile?: string | null;
  /** Critérios validados pela equipe em outras estruturas: referência de régua. */
  examples?: CriterionExample[];
}

export async function generateRealAiAssessment(
  requirement: Pick<Requirement, "code" | "title" | "description" | "descriptionEn" | "expectedEvidence">,
  criteria: CriterionInput[],
  installationId: string,
  opts: AssessmentOptions = {}
): Promise<RealAiAssessment | null> {
  const language = opts.language ?? "en";
  try {
    const system = buildSystemPrompt(language, opts.informationCutoff ?? null);
    const userPrompt = buildUserPrompt(requirement, criteria, language, opts);

    // Veredito entregue como chamada de ferramenta estrita — a API valida o
    // formato, então não há JSON.parse frágil de texto livre.
    const result = await runDocumentAgent(installationId, system, userPrompt, {
      // Cada critério leva evidência, lacuna e ação; um requisito tem até 6.
      maxTokens: 12000,
      finalTool: registrarAvaliacaoTool(criteria.map((c) => c.label)),
      forceFirstTool: "listar_documentos",
    });
    const p = result.finalToolInput;
    if (!p) return null;

    if (
      typeof p.classification !== "string" ||
      !VALID_CLASSIFICATION.has(p.classification) ||
      typeof p.robustness !== "string" ||
      !VALID_ROBUSTNESS.has(p.robustness) ||
      typeof p.criticality !== "string" ||
      !VALID_CRITICALITY.has(p.criticality) ||
      typeof p.infoSufficiency !== "string" ||
      !VALID_INFO_SUFFICIENCY.has(p.infoSufficiency) ||
      typeof p.justification !== "string" ||
      !p.justification.trim() ||
      typeof p.confidence !== "number" ||
      !Array.isArray(p.evidences)
    ) {
      return null;
    }

    // valida os documentId citados contra os documentos reais da instalação
    const docIds = new Set(
      (
        await prisma.documentFile.findMany({
          where: { installationId },
          select: { id: true },
        })
      ).map((d) => d.id)
    );
    const evidences = p.evidences
      .filter(
        (e): e is { documentId: string; excerpt: string } =>
          typeof e === "object" &&
          e !== null &&
          typeof (e as Record<string, unknown>).documentId === "string" &&
          typeof (e as Record<string, unknown>).excerpt === "string" &&
          docIds.has((e as Record<string, unknown>).documentId as string)
      )
      .slice(0, 3);

    // Critérios: um resultado por letra pedida. Se faltar algum, nenhum é
    // gravado (evita uma tabela pela metade) e vale a classificação geral.
    const byLabel = new Map(criteria.map((c) => [c.label, c]));
    const seen = new Set<string>();
    const parsed: CriterionResult[] = [];
    for (const raw of Array.isArray(p.criteria) ? p.criteria : []) {
      if (typeof raw !== "object" || raw === null) continue;
      const r = raw as Record<string, unknown>;
      const crit = typeof r.label === "string" ? byLabel.get(r.label) : undefined;
      if (!crit || seen.has(crit.label) || !VALID_CLASSIFICATION.has(String(r.classification))) continue;
      seen.add(crit.label);
      parsed.push({
        criterionId: crit.id,
        label: crit.label,
        classification: r.classification as FinalClassification,
        evidence: cleanText(r.evidence),
        gap: cleanText(r.gap),
        action: cleanText(r.actionRequired),
      });
    }
    const complete = criteria.length > 0 && parsed.length === criteria.length;
    const criteriaOut = complete ? parsed.sort((a, b) => a.label.localeCompare(b.label)) : [];
    const consolidated = complete ? aggregateItems(criteriaOut.map((c) => c.classification)) : null;
    const classification = consolidated ?? (p.classification as FinalClassification);

    return {
      classification,
      robustness: p.robustness as EvidenceRobustness,
      criticality:
        classification === "ATENDE_TOTALMENTE" || classification === "NAO_SE_APLICA"
          ? "NAO_SE_APLICA"
          : (p.criticality as GapCriticality),
      infoSufficiency: p.infoSufficiency as InfoSufficiency,
      confidence: Math.max(0, Math.min(1, p.confidence)),
      justification: p.justification.trim(),
      evidences,
      criteria: criteriaOut,
    };
  } catch (err) {
    if (err instanceof AiAgentNotConfiguredError) return null;
    console.error("[ai-evidence] falha na avaliação por agente:", err);
    return null;
  }
}

function cleanText(v: unknown): string {
  const t = typeof v === "string" ? v.trim() : "";
  return t === "" ? "-" : t;
}

const CLASS_ENUM = ["ATENDE_TOTALMENTE", "ATENDE_PARCIALMENTE", "NAO_ATENDE", "NAO_SE_APLICA"];

// Ferramenta terminal: a IA a chama para registrar o veredito. `strict: true`
// (aplicado em runDocumentAgent) garante que o input valida contra este schema.
// As letras dos critérios entram como enum, então a IA só devolve as que existem.
function registrarAvaliacaoTool(labels: string[]) {
  return {
    name: "registrar_avaliacao",
    description:
      "Registra a avaliação final do requisito, critério por critério. Chame esta ferramenta UMA vez, " +
      "somente depois de consultar a base documental com as outras ferramentas.",
    input_schema: {
      type: "object" as const,
      properties: {
        criteria: {
          type: "array",
          description: "Exatamente uma entrada para cada critério listado no pedido, na ordem a, b, c…",
          items: {
            type: "object",
            properties: {
              label: { type: "string", enum: labels.length > 0 ? labels : ["a"] },
              classification: { type: "string", enum: CLASS_ENUM },
              evidence: {
                type: "string",
                description:
                  "Evidence: para cada documento usado, a fonte no formato 'Autor ou organização (data), " +
                  "Título, código e revisão, seção/tabela/página: ' seguida do que o documento mostra para " +
                  "este critério, com suas palavras e com os dados concretos (valores, datas, nomes, " +
                  "números de documento). Encadeie várias fontes no mesmo texto. '-' se não houver evidência.",
              },
              gap: {
                type: "string",
                description:
                  "Gap: o que falta, está incompleto, inconsistente ou não foi fornecido em relação ao " +
                  "critério, de forma concreta. '-' quando o nível for Atende ou Não se aplica.",
              },
              actionRequired: {
                type: "string",
                description:
                  "Action Required: ações numeradas '1) … 2) …' que fecham a lacuna, verificáveis e " +
                  "específicas da estrutura. '-' quando o nível for Atende ou Não se aplica.",
              },
            },
            required: ["label", "classification", "evidence", "gap", "actionRequired"],
            additionalProperties: false,
          },
        },
        classification: { type: "string", enum: CLASS_ENUM },
        robustness: { type: "string", enum: ["ROBUSTA", "PARCIAL", "FRACA", "AUSENTE"] },
        criticality: { type: "string", enum: ["ALTA", "MEDIA", "BAIXA", "NAO_SE_APLICA"] },
        infoSufficiency: { type: "string", enum: ["SUFICIENTE", "INSUFICIENTE"] },
        confidence: { type: "number", description: "0 a 1" },
        justification: {
          type: "string",
          description:
            "Resumo do requisito em 2 a 4 frases, com suas palavras: o resultado dos critérios e as " +
            "principais lacunas.",
        },
        evidences: {
          type: "array",
          description: "Até 3 trechos que mais pesaram; lista vazia se nada for relevante.",
          items: {
            type: "object",
            properties: {
              documentId: { type: "string", description: "id exato do documento" },
              excerpt: { type: "string", description: "trecho literal ou quase literal (máx. ~300 caract.)" },
            },
            required: ["documentId", "excerpt"],
            additionalProperties: false,
          },
        },
      },
      required: [
        "criteria",
        "classification",
        "robustness",
        "criticality",
        "infoSufficiency",
        "confidence",
        "justification",
        "evidences",
      ],
      additionalProperties: false,
    },
  };
}

function buildSystemPrompt(language: "en" | "pt", cutoff: Date | null): string {
  const idioma =
    language === "en"
      ? "Escreva evidence, gap, actionRequired e justification em INGLÊS técnico, como num relatório de Gap Analysis."
      : "Escreva evidence, gap, actionRequired e justification em PORTUGUÊS técnico.";
  const corte = cutoff
    ? `DATA DE CORTE: considere só informações datadas até ${cutoff.toISOString().slice(0, 10)}. ` +
      `Documentos posteriores não entram na avaliação.\n\n`
    : "";
  return (
    `Você é um auditor técnico (Engenheiro de Registro) preparando a Gap Analysis de uma estrutura ` +
    `de disposição de rejeitos contra o GISTM (Global Industry Standard on Tailings Management). ` +
    `Cada requisito é avaliado critério por critério (a, b, c…), conforme os protocolos de ` +
    `conformidade do GISTM. Você tem ferramentas para consultar TODA a base documental da estrutura ` +
    `— use-as antes de decidir.\n\n` +
    corte +
    `COMO TRABALHAR (localizar → consultar → cruzar → avaliar):\n` +
    `1. listar_documentos para ver o que existe.\n` +
    `2. buscar para localizar candidatos ao que cada critério pede (tente termos em inglês, português ` +
    `e francês, e siglas: EoR, RTFE, ITRB, DSR, OMS, EPRP, TARP, DBR).\n` +
    `3. ler_documento para ler o conteúdo integral dos documentos relevantes. O texto de PDFs traz ` +
    `marcas "[p. N]" com o número da página: use-as para citar a página.\n` +
    `4. Cruze informações entre documentos antes de concluir (datas, revisões, valores).\n\n` +
    `PERFIL E APLICABILIDADE: o pedido traz o perfil da estrutura. Critérios que o perfil já resolve como ` +
    `"Não se aplica" não foram enviados. Para os enviados, use o perfil e a documentação; um dado "não ` +
    `informado" no perfil deve ser verificado nos documentos.\n\n` +
    `NÃO CONCLUA AUSÊNCIA PRECIPITADAMENTE: antes de dizer que algo não foi localizado, verifique ` +
    `documentos relacionados e termos equivalentes. Só então conclua que não encontrou.\n\n` +
    `${rubricPrompt()}\n\n` +
    `FORMATO DE CADA CRITÉRIO (como na tabela "Requirement / ID / Conformance level / Evidence / Gap / ` +
    `Action Required" de uma Gap Analysis):\n` +
    `- evidence: comece cada fonte pela referência — "Autor ou organização (data), Título, código Rev X, ` +
    `seção/tabela (p. N):" — e diga o que ela mostra para o critério, com dados concretos. Exemplo de ` +
    `forma: "Empresa (24/04/2026), Plano de Engajamento Rev 01, Tabela 4.9-1: define ações para ... com ` +
    `responsáveis, mas sem prazos." Várias fontes podem ser encadeadas.\n` +
    `- gap: o que falta para atender o critério, concreto e verificável (documento não fornecido, ` +
    `campos em branco, valores abaixo do exigido, ausência de aprovação, desatualização).\n` +
    `- actionRequired: ações numeradas "1) … 2) …", começando pelo verbo, que fecham a lacuna.\n` +
    `- Para Atende: gap e actionRequired = "-". Para Não se aplica: evidence pode explicar por que ` +
    `não se aplica; gap e actionRequired = "-".\n` +
    `- Não copie trechos longos dos documentos: resuma com suas palavras.\n\n` +
    `${idioma}\n\n` +
    `Decida também, para o requisito como um todo:\n` +
    `- robustness: ROBUSTA | PARCIAL | FRACA | AUSENTE (força da evidência).\n` +
    `- criticality: conforme a régua de criticidade acima.\n` +
    `- infoSufficiency: SUFICIENTE | INSUFICIENTE.\n` +
    `- confidence: 0 a 1.\n` +
    `- justification: resumo de 2 a 4 frases.\n` +
    `- evidences: até 3 trechos {documentId, excerpt} que mais pesaram, com o id exato do documento.\n\n` +
    `RESPOSTA FINAL: depois de ler o que for relevante, chame registrar_avaliacao UMA vez, com uma ` +
    `entrada em "criteria" para cada critério pedido.`
  );
}

function buildUserPrompt(
  requirement: Pick<Requirement, "code" | "title" | "description" | "descriptionEn" | "expectedEvidence">,
  criteria: CriterionInput[],
  language: "en" | "pt",
  opts: AssessmentOptions
): string {
  const text = language === "en" ? requirement.descriptionEn ?? requirement.description : requirement.description;
  const guidance = requirementGuidance(requirement.code);
  const labelById = new Map(criteria.map((c) => [c.id, c.label]));
  const examples = (opts.examples ?? []).filter((e) => labelById.has(e.criterionId));
  return (
    `Avalie o requisito ${requirement.code} do GISTM:\n${text}\n\n` +
    (opts.profile ? `PERFIL DA ESTRUTURA (informado no cadastro):\n${opts.profile}\n\n` : "") +
    `Critérios a classificar (um resultado para cada):\n` +
    criteria
      .map((c) => `${c.label}) ${c.text}` + (c.examples ? `\n   Exemplos de evidência do protocolo ICMM: ${c.examples}` : ""))
      .join("\n") +
    (guidance
      ? `\n\nGUIA DE JULGAMENTO DA EQUIPE PARA ESTE REQUISITO (orientação de quem avalia; o que vale é o ` +
        `texto do requisito e dos critérios):\n${guidance}`
      : "") +
    (examples.length > 0
      ? `\n\nDECISÕES JÁ VALIDADAS PELA EQUIPE EM OUTRAS ESTRUTURAS (use só como referência de régua e de ` +
        `redação; os fatos delas NÃO valem para esta estrutura):\n` +
        examples
          .map(
            (e) =>
              `- critério ${labelById.get(e.criterionId)}: ${e.classification}\n  Evidence: ${e.evidence}\n  ` +
              `Gap: ${e.gap}\n  Action: ${e.action}`
          )
          .join("\n")
      : "") +
    (requirement.expectedEvidence
      ? `\n\nEvidência tipicamente esperada para este requisito: ${requirement.expectedEvidence}`
      : "") +
    (opts.priorAnalysis
      ? `\n\nANÁLISE PRÉVIA DA CONSULTORIA (referência qualificada — apoie-se nela se os documentos ` +
        `confirmarem; se divergir do que os documentos mostram, prevaleça o que você encontra e ` +
        `explique a divergência; não copie):\n${opts.priorAnalysis}`
      : "") +
    `\n\nConsulte a base documental com as ferramentas e depois chame registrar_avaliacao.`
  );
}
