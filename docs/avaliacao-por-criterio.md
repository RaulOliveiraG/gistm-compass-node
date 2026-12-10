# Avaliação por critério (Gap Analysis)

A plataforma avalia o GISTM como uma Gap Analysis feita por especialistas:
cada um dos 77 requisitos é dividido nos seus critérios auditáveis (a, b, c…,
219 no total, conforme os protocolos de conformidade do ICMM). Para cada
critério há um nível de conformidade, a evidência com a fonte, a lacuna e a
ação requerida. O requisito é a consolidação dos critérios.

O que é texto oficial e o que é critério da equipe:

- **Texto oficial:** os 77 requisitos (GISTM) e os 219 critérios (protocolos
  de conformidade do ICMM), na numeração oficial.
- **Critério da equipe:** as regras de "Não se aplica" pelo perfil, o guia de
  julgamento por requisito e os padrões de decisão da régua. Eles reproduzem
  o julgamento de especialistas e aparecem identificados como "Regra da
  equipe"; a pessoa confirma ao validar.
- O resultado é uma Gap Analysis, não uma verificação independente de
  conformidade.

O método vale para qualquer estrutura. Ele não depende de uma estrutura de
referência: uma Gap Analysis real foi usada só para conferir as regras e
calibrar a régua.

## Camadas

| Camada | Arquivo | O que faz |
|---|---|---|
| Catálogo | `prisma/gistm-criteria.ts` | 219 critérios (texto do protocolo, em inglês; `textPt` opcional). |
| Perfil da estrutura | `Installation` (etapa 5 do cadastro) | Fase, classe de consequência, alteamento previsto, povos indígenas, ruptura com fluxo, ruptura ocorrida, EoR interno. |
| Aplicabilidade | `src/lib/criterion-applicability.ts` | Marca "Não se aplica" por critério a partir do perfil e do texto do GISTM. Dado não informado não decide: a IA verifica nos documentos. |
| Régua | `src/lib/assessment-rubric.ts` | Definições dos quatro níveis e padrões de decisão (minuta x aprovado, critério técnico não cumprido, ausência de ITRB, documento citado mas não fornecido etc.). |
| Guia por requisito | `src/lib/requirement-guidance.ts` | Onde procurar a evidência e o que separa Atende, Parcial e Não atende, para os 77 requisitos. |
| Exemplos da equipe | `src/lib/criterion-examples.ts` | Critérios validados em outras estruturas da mesma organização entram como referência de régua e de redação. A plataforma aprende o padrão da equipe a cada validação. Nunca cruza organizações. |
| IA | `src/lib/ai-evidence.ts`, `src/lib/ai-agent.ts` | Lê a base documental (com marcas de página `[p. N]` nos PDFs) e devolve, por critério, nível, Evidence, Gap e Action Required. |
| Validação | página do requisito (`CriteriaTable`) | A pessoa valida cada critério; a IA nunca grava decisão final. |
| Relatório | `src/lib/criteria-report.ts`, `CriteriaReport` | Resumo por princípio (percentuais sobre os critérios) e tabelas por critério; marca o que ainda é sugestão da IA e a data de corte. |

## Fluxo

1. Cadastro: o perfil da estrutura é salvo e os critérios que não se aplicam
   já ficam marcados (sugestão, a validar).
2. Ciclo: no relatório, defina a data de corte das informações e o idioma da
   avaliação (inglês por padrão).
3. "Rodar análise" num requisito: a IA recebe só os critérios que se aplicam,
   com o perfil, o guia do requisito e exemplos validados da equipe.
4. A pessoa valida critério por critério; depois valida o requisito.

## Calibração

Para medir a concordância com uma Gap Analysis de referência de qualquer
estrutura (o CSV fica fora do repositório, pode ter dados de cliente):

```
node scripts/calibrate-criteria.mjs --ref referencia.csv --installation <id> --only-ai
```

O CSV tem `requisito,criterio,nivel` (ME/PM/DM/NA ou os nomes por extenso).
O script mostra a concordância exata, o kappa, a matriz de confusão, o
resultado por princípio e a lista de divergências. Use as divergências para
ajustar o guia do requisito ou a régua.

Regressão do catálogo e das regras: `npx tsx scripts/check-criteria.ts`.

## Variáveis de ambiente

- `ANTHROPIC_API_KEY`: obrigatória para a análise por IA.
- `ANTHROPIC_MODEL`: modelo (opcional).
- `AI_AGENT_MAX_TURNS`: teto de consultas por requisito (padrão 15).
- `AI_READ_PAGE_CHARS`: tamanho de cada página que a IA lê de um documento (padrão 12000 caracteres).
- `AI_BATCH_REAL_AI=true`: usa a IA também na análise em lote.

Custo: as instruções, as ferramentas e o que a IA já leu ficam no cache de prompt da API, que cobra bem menos pela parte repetida a cada consulta. Cada análise registra no log do servidor uma linha `[ia]` com os tokens gastos (entrada, cache e saída).

## Limites conhecidos

- PDFs escaneados não têm texto (sem OCR) e `.pptx` não é lido.
- Quando a IA falha, o requisito ainda recebe a leitura por palavras-chave
  (decisão pendente); os critérios não são preenchidos nesse caso.
- "Analisar documentos novos" atualiza o requisito, não os critérios: rode a
  análise do requisito de novo para atualizar a tabela de critérios.
