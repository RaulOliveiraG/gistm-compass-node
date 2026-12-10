import Anthropic from "@anthropic-ai/sdk";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { tokenize } from "@/lib/ai-simulator";

/**
 * Núcleo agêntico de conhecimento documental.
 *
 * Diferente da primeira geração (RAG de trecho único: rankeava por palavra-chave,
 * mandava os 6 melhores trechos truncados e a IA só via aquilo), aqui a IA tem
 * ACESSO COMPLETO à base documental da instalação através de ferramentas que ela
 * mesma decide quando usar, num laço agêntico:
 *
 *   localizar → consultar → compreender → cruzar → comparar → avaliar → responder
 *
 * A arquitetura separa RECUPERAÇÃO RÁPIDA (onde está a informação) de ACESSO AO
 * CONTEÚDO INTEGRAL (ler o documento inteiro quando a resposta depende dele):
 *
 *   - `listar_documentos`  → índice de tudo que existe (visão geral)
 *   - `buscar`             → recuperação rápida: onde uma informação aparece
 *   - `ler_documento`      → conteúdo integral de um documento, paginado
 *
 * A busca serve para encontrar rápido; ela NUNCA limita o conhecimento da IA aos
 * trechos retornados — a IA pode sempre abrir o documento inteiro. Nenhuma
 * informação relevante é descartada por não ter aparecido no primeiro resultado.
 */

// Configurável para trocar de modelo sem nova versão do código.
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5";
// Teto de consultas por análise. Cada consulta reenvia a conversa inteira à
// API, então o custo cresce rápido com o número de consultas. 15 dá folga para
// localizar e ler os documentos de um requisito; ajustável no ambiente.
const MAX_TURNS = Number(process.env.AI_AGENT_MAX_TURNS) || 15;
// Tamanho de cada página ao ler um documento. Páginas menores deixam a IA ler
// só o trecho que interessa, em vez de 20 mil caracteres de uma vez.
const READ_PAGE_CHARS = Number(process.env.AI_READ_PAGE_CHARS) || 12000;
const SEARCH_SNIPPET_CHARS = 500;
const MAX_SEARCH_HITS = 12;

export class AiAgentNotConfiguredError extends Error {}

// Só os metadados ficam em memória; o texto de um documento é lido do banco
// quando a IA o abre, e a busca é feita no banco. Antes o texto de todos os
// documentos era carregado a cada análise, o que não escala para bases com
// centenas de documentos.
type DocRow = {
  id: string;
  title: string;
  type: string;
  chars: number;
};

const MAX_SEARCH_TOKENS = 12;

export interface AgentSource {
  documentId: string;
  title: string;
  type: string;
}

export interface AgentRunResult {
  answer: string;
  sources: AgentSource[]; // documentos que a IA efetivamente abriu/consultou
  turns: number;
  // Quando um `finalTool` é fornecido e a IA o chama, o input (JSON já validado
  // pela API — sem parsing frágil) vem aqui e o laço encerra.
  finalToolInput?: Record<string, unknown>;
  usage: AgentUsage; // tokens gastos na análise, somando todas as chamadas
}

export interface AgentUsage {
  calls: number;
  inputTokens: number; // entrada cobrada a preço cheio
  cacheWriteTokens: number; // entrada gravada no cache
  cacheReadTokens: number; // entrada lida do cache (bem mais barata)
  outputTokens: number;
}

/**
 * Ferramenta terminal opcional: quando a IA a chama, o laço encerra e o input
 * dela (validado pela própria API, `strict: true`) é devolvido em
 * `finalToolInput`. Usado pela avaliação para receber o veredito como JSON
 * garantido, em vez de tentar fazer JSON.parse de texto livre.
 */
export interface FinalTool {
  name: string;
  description: string;
  input_schema: Anthropic.Tool.InputSchema;
}

// ---------------------------------------------------------------------------
// Ferramentas expostas à IA
// ---------------------------------------------------------------------------

const TOOLS: Anthropic.Tool[] = [
  {
    name: "listar_documentos",
    description:
      "Lista TODOS os documentos da instalação (índice completo): id, título, tipo e tamanho. " +
      "Use no início para ter a visão geral do que existe antes de concluir que algo não foi " +
      "encontrado. Não retorna o conteúdo — use ler_documento para isso.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "buscar",
    description:
      "Recuperação rápida: encontra ONDE um termo aparece na base documental inteira, retornando " +
      "trechos curtos com o documento e a posição. Use para localizar candidatos. IMPORTANTE: a " +
      "busca é por palavras — tente sinônimos e termos equivalentes, e não conclua que algo não " +
      "existe só porque uma busca não retornou; confirme abrindo os documentos relacionados com " +
      "ler_documento.",
    input_schema: {
      type: "object",
      properties: {
        consulta: { type: "string", description: "Termos a procurar (pode conter vários)." },
      },
      required: ["consulta"],
      additionalProperties: false,
    },
  },
  {
    name: "ler_documento",
    description:
      "Acesso ao CONTEÚDO INTEGRAL de um documento. Retorna o texto do documento em páginas de " +
      `~${READ_PAGE_CHARS} caracteres. Use 'pagina' para avançar quando o documento for maior que ` +
      "uma página (a resposta indica se há mais). Sempre que a conclusão depender do contexto " +
      "completo, leia o documento inteiro, não apenas um trecho.",
    input_schema: {
      type: "object",
      properties: {
        documentId: { type: "string", description: "id do documento (de listar_documentos ou buscar)." },
        pagina: { type: "integer", description: "Página a ler, começando em 1. Padrão: 1." },
      },
      required: ["documentId"],
      additionalProperties: false,
    },
  },
];

// ---------------------------------------------------------------------------
// Execução das ferramentas (lado servidor, determinístico)
// ---------------------------------------------------------------------------

function runListar(docs: DocRow[]): string {
  if (docs.length === 0) return "Não há documentos enviados para esta instalação.";
  const linhas = docs.map((d) => {
    // Linha curta: com centenas de documentos, a lista é reenviada a cada
    // consulta, então cada caractere aqui se multiplica no custo.
    const paginas = d.chars > 0 ? `${Math.ceil(d.chars / READ_PAGE_CHARS)}p` : "sem texto";
    return `${d.id}|${d.type}|${d.title}|${paginas}`;
  });
  return (
    `${docs.length} documento(s). Formato: id|tipo|título|páginas ("sem texto" = só título, ` +
    `sem texto extraído).\n${linhas.join("\n")}`
  );
}

async function runBuscar(installationId: string, docs: DocRow[], consulta: string): Promise<string> {
  const tokens = [...tokenize(consulta)].slice(0, MAX_SEARCH_TOKENS);
  const semResultado =
    `Nenhum documento pontuou para "${consulta}" na busca por palavras-chave. ` +
    "Isso NÃO significa que a informação não existe — tente sinônimos, ou use listar_documentos " +
    "e abra com ler_documento os documentos cujo tipo/título sejam relacionados.";
  if (tokens.length === 0) return semResultado;

  // Pontuação no banco: quantos termos da consulta aparecem em cada documento.
  // Os termos só têm [a-z0-9] (tokenize), então não há curinga a escapar.
  const hitsSql = Prisma.join(
    tokens.map((t) => Prisma.sql`(CASE WHEN "extractedText" ILIKE ${"%" + t + "%"} THEN 1 ELSE 0 END)`),
    " + "
  );
  const ranked = await prisma.$queryRaw<{ id: string; hits: number }[]>`
    SELECT id, (${hitsSql})::int AS hits
    FROM "DocumentFile"
    WHERE "installationId" = ${installationId} AND "extractedText" IS NOT NULL
    ORDER BY hits DESC, "uploadedAt" DESC
    LIMIT ${MAX_SEARCH_HITS}`;
  const top = ranked.filter((r) => r.hits > 0);
  if (top.length === 0) return semResultado;

  const texts = await prisma.documentFile.findMany({
    where: { id: { in: top.map((r) => r.id) } },
    select: { id: true, extractedText: true },
  });
  const textById = new Map(texts.map((t) => [t.id, t.extractedText ?? ""]));
  const metaById = new Map(docs.map((d) => [d.id, d]));

  const blocos: string[] = [];
  for (const { id, hits } of top) {
    const d = metaById.get(id);
    const texto = textById.get(id) ?? "";
    if (!d || !texto) continue;
    const baixo = texto.toLowerCase();
    let pos = -1;
    for (const t of tokens) {
      const p = baixo.indexOf(t);
      if (p >= 0 && (pos < 0 || p < pos)) pos = p;
    }
    const ini = pos < 0 ? 0 : Math.max(0, pos - 120);
    const trecho = texto.slice(ini, ini + SEARCH_SNIPPET_CHARS).replace(/\s+/g, " ").trim();
    const posInfo = pos < 0 ? "" : ` (por volta do caractere ${ini}, pág. ~${Math.floor(ini / READ_PAGE_CHARS) + 1})`;
    blocos.push(
      `[id=${d.id}] "${d.title}" (relevância ${((hits / tokens.length) * 100).toFixed(0)}%)${posInfo}\n…${trecho}…`
    );
  }
  return (
    `Trechos onde "${consulta}" aparece (recuperação rápida — abra o documento inteiro com ` +
    `ler_documento para o contexto completo):\n\n${blocos.join("\n\n")}`
  );
}

async function runLer(docs: DocRow[], documentId: string, pagina: number): Promise<string> {
  const doc = docs.find((d) => d.id === documentId);
  if (!doc) return `Documento id=${documentId} não encontrado nesta instalação. Use listar_documentos.`;
  const row = await prisma.documentFile.findUnique({ where: { id: doc.id }, select: { extractedText: true } });
  const texto = row?.extractedText ?? "";
  if (!texto.trim()) {
    return `O documento "${doc.title}" (tipo ${doc.type}) existe, mas não tem texto extraído (formato sem extração ou PDF escaneado). A EXISTÊNCIA do documento é, por si só, uma evidência.`;
  }
  const totalPaginas = Math.max(1, Math.ceil(texto.length / READ_PAGE_CHARS));
  const p = Math.min(Math.max(1, Math.floor(pagina) || 1), totalPaginas);
  const fatia = texto.slice((p - 1) * READ_PAGE_CHARS, p * READ_PAGE_CHARS);
  const cabecalho = `"${doc.title}" (tipo ${doc.type}) — página ${p}/${totalPaginas}`;
  const rodape =
    p < totalPaginas
      ? `\n\n[continua — há mais ${totalPaginas - p} página(s); chame ler_documento com pagina=${p + 1} para prosseguir]`
      : "\n\n[fim do documento]";
  return `${cabecalho}\n\n${fatia}${rodape}`;
}

/** Acrescenta um aviso à última mensagem do usuário (resultados de
 * ferramentas), sem criar duas mensagens seguidas do mesmo papel. */
function withUserNote(messages: Anthropic.MessageParam[], note: string): Anthropic.MessageParam[] {
  const last = messages[messages.length - 1];
  if (last?.role === "user" && Array.isArray(last.content)) {
    return [...messages.slice(0, -1), { role: "user", content: [...last.content, { type: "text", text: note }] }];
  }
  return [...messages, { role: "user", content: note }];
}

// ---------------------------------------------------------------------------
// Cache de prompt e contagem de tokens
// ---------------------------------------------------------------------------

/**
 * Marca o fim da conversa como ponto de cache. A cada consulta a IA recebe de
 * novo tudo o que já leu; com o cache, essa parte repetida é cobrada a uma
 * fração do preço. Só a última mensagem leva a marca (a API aceita até 4), e
 * a cópia não altera o histórico guardado no laço.
 */
function withCacheMark(messages: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  if (messages.length === 0) return messages;
  const last = messages[messages.length - 1];
  const blocks =
    typeof last.content === "string"
      ? [{ type: "text" as const, text: last.content }]
      : [...last.content];
  if (blocks.length === 0) return messages;
  const ultimo = blocks[blocks.length - 1];
  blocks[blocks.length - 1] = { ...ultimo, cache_control: { type: "ephemeral" } } as typeof ultimo;
  return [...messages.slice(0, -1), { ...last, content: blocks } as Anthropic.MessageParam];
}

function addUsage(total: AgentUsage, u: Anthropic.Usage | undefined): void {
  total.calls++;
  if (!u) return;
  total.inputTokens += u.input_tokens ?? 0;
  total.cacheWriteTokens += u.cache_creation_input_tokens ?? 0;
  total.cacheReadTokens += u.cache_read_input_tokens ?? 0;
  total.outputTokens += u.output_tokens ?? 0;
}

function logUsage(installationId: string, turns: number, u: AgentUsage): void {
  console.info(
    `[ia] instalação ${installationId}: ${u.calls} chamada(s), ${turns} consulta(s); tokens ` +
      `entrada=${u.inputTokens} cache_gravado=${u.cacheWriteTokens} cache_lido=${u.cacheReadTokens} ` +
      `saída=${u.outputTokens} (modelo ${MODEL})`
  );
}

// ---------------------------------------------------------------------------
// Laço agêntico
// ---------------------------------------------------------------------------

/**
 * Roda o laço agêntico até a IA parar de chamar ferramentas (resposta final) ou
 * atingir o teto de turnos. `system` e a primeira mensagem `user` são fornecidos
 * por quem chama (chat ou avaliação); as ferramentas e o laço são compartilhados.
 */
export async function runDocumentAgent(
  installationId: string,
  system: string,
  userPrompt: string,
  opts?: { maxTokens?: number; finalTool?: FinalTool; forceFirstTool?: string },
): Promise<AgentRunResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new AiAgentNotConfiguredError(
      "ANTHROPIC_API_KEY não configurada — a leitura por IA precisa dessa chave."
    );
  }

  const docs = await prisma.$queryRaw<DocRow[]>`
    SELECT id, title, type, COALESCE(length("extractedText"), 0)::int AS chars
    FROM "DocumentFile"
    WHERE "installationId" = ${installationId}
    ORDER BY "uploadedAt" DESC`;

  const tools: Anthropic.Tool[] = opts?.finalTool
    ? [...TOOLS, { ...opts.finalTool, strict: true } as Anthropic.Tool]
    : TOOLS;

  const client = new Anthropic({ apiKey });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userPrompt }];
  const consultados = new Map<string, AgentSource>();
  let turns = 0;
  const usage: AgentUsage = { calls: 0, inputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 };
  // Instruções e ferramentas iguais em todas as consultas: ficam em cache.
  const systemCached: Anthropic.TextBlockParam[] = [
    { type: "text", text: system, cache_control: { type: "ephemeral" } },
  ];
  const fim = (r: Omit<AgentRunResult, "usage">): AgentRunResult => {
    logUsage(installationId, turns, usage);
    return { ...r, usage };
  };

  while (turns < MAX_TURNS) {
    turns++;
    // No 1º turno, opcionalmente força uma ferramenta (ex.: listar_documentos)
    // para garantir que a IA comece consultando a base, em vez de responder de
    // cabeça sem ler nada.
    const toolChoice: Anthropic.MessageCreateParams["tool_choice"] | undefined =
      turns === 1 && opts?.forceFirstTool
        ? { type: "tool", name: opts.forceFirstTool }
        : undefined;
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: opts?.maxTokens ?? 2048,
      system: systemCached,
      tools,
      ...(toolChoice ? { tool_choice: toolChoice } : {}),
      messages: withCacheMark(messages),
    });
    addUsage(usage, response.usage);

    // A IA chamou a ferramenta terminal → devolve o input validado e encerra.
    if (opts?.finalTool) {
      const finalCall = response.content.find(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === opts.finalTool!.name
      );
      if (finalCall) {
        return fim({
          answer: "",
          sources: [...consultados.values()],
          turns,
          finalToolInput: (finalCall.input ?? {}) as Record<string, unknown>,
        });
      }
    }

    if (response.stop_reason !== "tool_use") {
      const answer = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return fim({ answer, sources: [...consultados.values()], turns });
    }

    // Executa cada ferramenta pedida e devolve todos os resultados num único turno
    messages.push({ role: "assistant", content: response.content });
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      const input = (block.input ?? {}) as Record<string, unknown>;
      let resultText: string;
      try {
        if (block.name === "listar_documentos") {
          resultText = runListar(docs);
        } else if (block.name === "buscar") {
          resultText = await runBuscar(installationId, docs, String(input.consulta ?? ""));
        } else if (block.name === "ler_documento") {
          const id = String(input.documentId ?? "");
          resultText = await runLer(docs, id, Number(input.pagina ?? 1));
          const doc = docs.find((d) => d.id === id);
          if (doc) consultados.set(doc.id, { documentId: doc.id, title: doc.title, type: doc.type });
        } else {
          resultText = `Ferramenta desconhecida: ${block.name}`;
        }
      } catch (err) {
        resultText = `Erro ao executar ${block.name}: ${(err as Error).message}`;
      }
      toolResults.push({ type: "tool_result", tool_use_id: block.id, content: resultText });
    }
    messages.push({ role: "user", content: toolResults });
  }

  // Atingiu o teto. Na avaliação, obriga a IA a registrar o veredito com o
  // que já leu (antes, a avaliação inteira se perdia e caía na leitura por
  // palavras-chave).
  if (opts?.finalTool) {
    const forced = await client.messages.create({
      model: MODEL,
      max_tokens: opts?.maxTokens ?? 2048,
      system: systemCached,
      tools,
      tool_choice: { type: "tool", name: opts.finalTool.name },
      messages: withUserNote(
        withCacheMark(messages),
        "Você atingiu o limite de consultas. Registre agora a avaliação com base no que já leu; " +
          "nos critérios que ficaram sem verificar, diga isso na lacuna."
      ),
    });
    addUsage(usage, forced.usage);
    const finalCall = forced.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === opts.finalTool!.name
    );
    return fim({
      answer: "",
      sources: [...consultados.values()],
      turns,
      finalToolInput: finalCall ? ((finalCall.input ?? {}) as Record<string, unknown>) : undefined,
    });
  }

  // Atingiu o teto — pede uma resposta final sem mais ferramentas
  const fecho = await client.messages.create({
    model: MODEL,
    max_tokens: opts?.maxTokens ?? 2048,
    system: systemCached,
    messages: [
      ...withCacheMark(messages),
      {
        role: "user",
        content:
          "Você atingiu o limite de consultas. Responda agora com base em tudo que já leu, " +
          "deixando claro o que ficou sem verificar.",
      },
    ],
  });
  const answer = fecho.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
  return fim({ answer, sources: [...consultados.values()], turns });
}
