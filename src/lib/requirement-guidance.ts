/**
 * CRITÉRIO DA EQUIPE (não é texto do GISTM).
 *
 * Guia de julgamento por requisito do GISTM: onde procurar a evidência e o
 * que costuma separar "Atende", "Parcial" e "Não atende". É genérico (vale
 * para qualquer estrutura): foi escrito a partir do texto do GISTM, dos
 * protocolos de conformidade e dos padrões de decisão observados numa Gap
 * Analysis feita por especialistas, sem fatos de nenhuma estrutura.
 *
 * Entra na instrução da IA junto com os critérios. Para ajustar a régua da
 * equipe, edite o texto do requisito aqui; validações feitas na plataforma
 * também viram exemplos para a IA (criterion-examples.ts).
 */

const G: Record<string, string> = {
  // I - Comunidades afetadas
  "1.1":
    "Procure: política de direitos humanos (grupo ou site), diligência de direitos humanos (baseline, " +
    "atualizações, registro de riscos), relatórios de sustentabilidade, asseguração externa, plano de " +
    "engajamento (SEP) e plano de emergência (EPRP). (a) política do grupo aplicável à operação basta. " +
    "(b) Parcial se a diligência existe mas não cita a estrutura de rejeitos ou não foi fornecida. (c) exige " +
    "tratar os riscos de direitos humanos dos cenários de ruptura (vida, moradia, meios de vida, água) com " +
    "plano com prazos e responsáveis; medidas em minuta ou sem prazos são Parcial.",
  "1.2":
    "Só para estruturas novas. Procure estudos de povos indígenas/tribais no EIA e registros de CLPI (FPIC).",
  "1.3":
    "Procure: EIA/ESIA (lista de comunidades), SEP, estudo de ruptura (população na mancha), atas de " +
    "consultas públicas. (a) Parcial se a identificação está incompleta, desatualizada ou inconsistente " +
    "entre o estudo de ruptura, a análise de risco e o SEP. (b) Atende com consultas documentadas (atas, " +
    "listas de presença) que compartilham informação e colhem retorno sobre a estrutura.",
  "1.4":
    "Procure: procedimento de reclamações, registro de reclamações, atas de apresentação do mecanismo às " +
    "comunidades, relatórios de asseguração. Sem o registro, a efetividade não é verificável (Parcial). " +
    "(b) Parcial se reclamações ligadas à estrutura de rejeitos não são identificadas e acompanhadas como " +
    "tal. (c) remediação conforme UNGP 31 (legitimidade, acessibilidade, previsibilidade, transparência…).",
  // II - Base de conhecimento
  "2.1":
    "Procure: EIA/ESIA e atualizações, diagnósticos socioambientais. (b) mudanças climáticas: estudos de " +
    "chuva/cheia com séries estacionárias não bastam; sem avaliação de incerteza climática é Não atende. " +
    "(c) verifique as datas: atualização a cada 5 anos ou após mudança relevante, com ciclo formal.",
  "2.2":
    "Procure: investigações geotécnicas, sondagens/CPTu, ensaios de laboratório, estudos hidrológicos e " +
    "hidrogeológicos, sismicidade (PSHA), caracterização geoquímica e física do rejeito. Parcial quando " +
    "dados existem mas estão datados, faltam disciplinas (ex.: geomorfologia, água subterrânea recente) ou " +
    "a caracterização do rejeito não é atualizada ao longo da vida da estrutura.",
  "2.3":
    "Procure: estudo de ruptura (dam breach), mapas de inundação, revisões do EoR sobre o estudo. Parcial " +
    "se o estudo é minuta, não usa propriedades do rejeito da estrutura (reologia, liquefação), não " +
    "representa a geometria/topografia atual ou não cobre os modos de falha plausíveis. (c) para classe " +
    "Alta ou acima: tempos de chegada, profundidades, velocidades e espessura de depósito. (d) atualização " +
    "após mudanças relevantes (alteamento, novas investigações, ocupação a jusante).",
  "2.4":
    "Procure: estudo de ruptura, análise de risco (FMEA/SQRA), SEP, censo/levantamento a jusante. Parcial " +
    "se a população em risco não é quantificada (trabalhadores, pessoas em trânsito), se a vulnerabilidade " +
    "não é avaliada ou se não há mecanismo de atualização após mudanças.",
  "3.1":
    "Procure avaliação de mudanças climáticas específica da estrutura (cenários, efeito em cheias e " +
    "balanço hídrico) usada na gestão adaptativa. Compromissos climáticos corporativos (emissões) não " +
    "atendem; sem avaliação, Não atende.",
  "3.2":
    "(a, c) só estruturas novas: análise de alternativas multicritério e revisão pelo ITRB. (b) estruturas " +
    "existentes: revisões periódicas de tecnologias e estratégias (ex.: testes de novas tecnologias, " +
    "monitoramento, mudanças aprovadas) com avaliação de melhorias.",
  "3.3":
    "Só estruturas novas: avaliação de impactos (inclui incerteza climática e potencial de ruptura) e " +
    "planos de mitigação pela hierarquia de mitigação.",
  "3.4":
    "Procure definição de \"mudança relevante\" do Operador ligada à atualização do EIA, e resposta a " +
    "impactos que mudaram (ex.: qualidade da água a jusante). Parcial se as respostas são reativas e não " +
    "seguem um processo de gestão adaptativa documentado (indicadores, gatilhos, respostas).",
  // III - Projeto, construção, operação e monitoramento
  "4.1":
    "Procure: estudo de ruptura e classificação de consequência (Anexo 2 do GISTM), revisões da " +
    "classificação. Parcial se a classificação foi adotada mas as condições a jusante não estão " +
    "documentadas de forma consistente, se os cenários de ruptura não vêm dos modos de falha plausíveis " +
    "(FMEA) ou se o estudo de base é minuta, sem sensibilidade.",
  "4.2":
    "(a, b) só estruturas novas. (c) a classificação é revista no DSR e a estrutura foi adequada aos " +
    "critérios de carregamento da classe atual? FS abaixo do exigido = Parcial. (d) exige revisão pelo ITRB " +
    "ou revisor sênior independente; sem nomeação, Não atende. (e) estruturas existentes: c e d são " +
    "aplicados à estrutura (a nota de e acompanha o pior entre c e d).",
  "4.3":
    "(a) carregamentos extremos (chuva e sismo de 1:10.000 anos) definidos e atendidos; definidos mas não " +
    "atendidos = Parcial. (b) se não adotou critério Extremo, exige decisão documentada do Executivo " +
    "Responsável; sem registro, Não atende.",
  "4.4":
    "Procure Design Basis Report (DBR), DSR, critérios de projeto. Parcial se os critérios não cobrem todos " +
    "os modos de falha plausíveis (ex.: erosão interna, liquefação) ou todas as fases (fechamento), ou se a " +
    "justificativa existe só para parte dos critérios.",
  "4.5":
    "(a) FS para estabilidade e critérios de percolação por fase, com propriedades medidas; Parcial se não " +
    "atendidos ou se faltam critérios de percolação. (b) análises de deformação (tensão-deformação, " +
    "Newmark) e monitoramento de deslocamentos para calibrar; sem análise de deformação, Não atende.",
  "4.6":
    "Procure avaliação de modos de falha frágil (liquefação estática/dinâmica, materiais contrativos) " +
    "tratada no DBR com critérios conservadores. Incerteza não resolvida sobre liquefação = no máximo " +
    "Parcial; sem avaliação, Não atende.",
  "4.7":
    "Só estruturas existentes. (a) conformidade com o Princípio 4 ou decisão do EoR, revisada pelo ITRB, de " +
    "que a adequação não é necessária/viável. (b) medidas ALARP aprovadas e documentadas pelo Executivo " +
    "Responsável. (c) plano de adequação com cronograma, baseado em risco, executado o quanto antes.",
  "4.8":
    "(a) DBR com premissas, critérios e restrições operacionais para todas as fases (inclui fechamento); " +
    "DBR em minuta ou sem fechamento = Parcial. (b) revisão do DBR pelo ITRB/revisor sênior; sem nomeação, " +
    "Não atende. (c) DBR atualizado a cada mudança relevante (primeira emissão recente conta).",
  "5.1":
    "(a) só estruturas novas. (b) ampliações: revisões de tecnologias e alternativas de projeto (ex.: " +
    "estudos de capacidade, troca de método de disposição). (c) justificativa quando o projeto diverge da " +
    "análise de alternativas; desvios do projeto sem justificativa = Parcial.",
  "5.2":
    "Procure projeto detalhado, DSR, análises de estabilidade e revisões de projeto. (a) projeto não é " +
    "robusto se FS atuais estão abaixo do exigido ou se a viabilidade do fechamento seguro não está " +
    "demonstrada (Parcial). (b) Atende se o projeto é revisto à medida que surgem dados (revisões após " +
    "incidentes, novas investigações).",
  "5.3":
    "Procure plano de gestão de águas e modelo de balanço hídrico operacional (calibrado com chuva, " +
    "vertimento, percolação e nível do lago). Parcial se só há modelos de projeto/EIA não mantidos, se não " +
    "consideram mudanças climáticas ou se faltam dispositivos para evitar liberações (extravasor de " +
    "emergência, capacidade do vertedouro).",
  "5.4":
    "Procure FMEA/análise de modos de falha e análise de risco. Parcial se há modos de falha não " +
    "resolvidos ou acima do ALARP sem medidas incorporadas ao projeto ou aos controles operacionais.",
  "5.5":
    "Procure projetos e desenhos por etapa (partida, alteamentos parciais, configurações provisórias, " +
    "alteamento final, fechamento). Parcial se configurações foram construídas sem projeto prévio.",
  "5.6":
    "Procure plano de fechamento e projeto de fechamento. Plano conceitual antigo, sem análises de " +
    "estabilidade/cheia pós-fechamento ou não ligado à estrutura como construída = Parcial. (c) reabilitação " +
    "progressiva planejada junto com a sequência de alteamentos.",
  "5.7":
    "Classe Alta ou acima. (a–c) estruturas novas; (d–f) existentes, a cada DSR ou 5 anos. Exige " +
    "declaração/decisão documentada do Executivo Responsável sobre ALARP e medidas adicionais de redução " +
    "de consequências; sem registro do Executivo, Não atende. Medidas em andamento sem processo do " +
    "Executivo = Parcial em (e).",
  "5.8":
    "Reassentamento preventivo inevitável: verifique se outras medidas foram esgotadas e se o processo " +
    "seguiu padrão internacional (IFC PS5), com auditoria de conclusão e restauração de meios de vida.",
  "6.1":
    "Procure DBR, OMS, POPs/SOPs, sistema de gestão de rejeitos (TMS) e ESMS. Parcial se a intenção de " +
    "projeto não está refletida no OMS, se qualificações não estão definidas/funções-chave vagas ou se " +
    "procedimentos não fazem parte de um TMS formal.",
  "6.2":
    "(a) planos de QA/QC para construção E para a operação (alteamentos em curso, critérios de aceitação). " +
    "(b) programa de verificação da intenção de projeto (CDIV) com pontos de verificação e critérios de " +
    "aceitação; investigações pontuais sem programa = Parcial.",
  "6.3":
    "Procure relatórios de registro de construção (as-built/CRR) atualizados a cada mudança relevante, " +
    "assinados pelo RTFE e pelo EoR. Último CRR antigo sem os alteamentos posteriores = Não atende em (a) " +
    "se nada cobre o período; sem assinatura de ambos = Não atende em (b).",
  "6.4":
    "Procure Manual de Operação, Manutenção e Monitoramento (OMS), seu histórico de revisões e registros " +
    "de treinamento. Parcial se o OMS não está assinado/aprovado, não foi revisado no último ano, não " +
    "incorpora controles críticos/TARP ou tem seções vazias (ex.: emergência).",
  "6.5":
    "Procure procedimento de gestão de mudanças, formulários e registro de mudanças, relatório de desvios " +
    "(DAR) do EoR. Parcial se há formulário mas não há procedimento/registro da estrutura ou se mudanças " +
    "históricas não foram documentadas. (e) recomendações do DAR implantadas; (f) aprovação do DAR pelo " +
    "Executivo Responsável — sem registro, Não atende.",
  "6.6":
    "Procure avaliações de novas tecnologias (ex.: monitoramento em tempo real, satélite, ciclones) e se " +
    "os resultados foram incorporados ao projeto e à operação.",
  "7.1":
    "Procure seção de monitoramento do OMS, plano de instrumentação, relatórios mensais. Parcial se o " +
    "programa não cobre parâmetros essenciais (deformação, batimetria, água subterrânea, vazões) ou se há " +
    "instrumentos inoperantes; (b) aspectos ambientais e sociais ligados ao ESMS.",
  "7.2":
    "Procure sistema de instrumentação, TARP com níveis de controle, relatórios de leitura. Parcial se o " +
    "monitoramento não verifica premissas de projeto nem modos de falha plausíveis; (b) procedimentos do " +
    "método observacional para modos não frágeis; (c) modos frágeis com critérios de projeto conservadores.",
  "7.3":
    "Procure objetivos e indicadores de desempenho mensuráveis (TARP, controles críticos), frequências de " +
    "inspeção e registros de leitura. Parcial se os critérios existem mas não estão aprovados/integrados " +
    "ou se o programa não é atualizado com base na avaliação dos dados.",
  "7.4":
    "Procure relatórios do EoR com análise de tendências, comunicação de dados ao EoR, TARP. Parcial se a " +
    "frequência de análise não está definida, se tendências não são comparadas com níveis de gatilho ou se " +
    "dados não chegam ao EoR com regularidade. (d) Atende se o EoR revisa e recomenda atualização de risco " +
    "e projeto quando necessário.",
  "7.5":
    "Procure relatórios de monitoramento (mensais, trimestrais, anuais) e quem os aprova. (b) exige " +
    "revisão e aprovação pelo RTFE E pelo EoR; relatórios emitidos sem a aprovação de ambos = Parcial.",
  // IV - Gestão e governança
  "8.1":
    "Procure política de gestão de rejeitos. (a) compromisso com gestão segura, planos de emergência e " +
    "recuperação após falha; (b) adotada pelo Conselho de Administração e pública. Aprovada só pelo CEO ou " +
    "não publicada = Parcial.",
  "8.2":
    "Procure documento do TMS (PDCA), matriz de responsabilidades (RASCI), relatórios de governança. " +
    "Parcial se os elementos existem em documentos separados sem um TMS integrado ou se a ligação TMS–ESMS " +
    "não está clara.",
  "8.3":
    "Procure avaliações de desempenho do RTFE/equipe com metas de segurança, política de RH/bônus, " +
    "remuneração executiva. Documentos de RH do grupo valem.",
  "8.4":
    "Procure nomeação do Executivo Responsável (OMS, política, organograma), suas responsabilidades, " +
    "comunicação com EoR e Conselho. (d) processo documentado pelo qual o Conselho cobra o Executivo; sem " +
    "resolução, termos ou rotina de reporte, Não atende.",
  "8.5":
    "Procure nomeação do RTFE, descrição de funções, evidências de interação com EoR e com o Executivo " +
    "Responsável (relatórios, memorandos, reuniões).",
  "8.6":
    "Procure requisitos de qualificação para funções críticas (RTFE, EoR, Executivo) e planos de sucessão. " +
    "(b) sucessão só para o EoR, sem RTFE/Executivo = Parcial.",
  "8.7":
    "Procure nomeação do ITRB (classe Muito Alta/Extrema) ou do revisor sênior independente (demais " +
    "classes), termos de referência, relatórios ao Executivo, declarações de conflito de interesse. Sem " +
    "nomeação: Não atende em todos os itens aplicáveis. Revisão pontual de terceiro não é ITRB.",
  "9.1":
    "Procure contrato/nomeação da empresa de engenharia como EoR e do engenheiro sênior que a representa, " +
    "aprovação do Operador, experiência compatível. (c) Designer of Record só se o EoR for interno.",
  "9.2":
    "Procure contrato/acordo escrito com o EoR (proposta técnica + acordo assinado), autoridade, funções, " +
    "obrigações do Operador. Contrato assinado com escopo de EoR = Atende.",
  "9.3":
    "Procure programa de gestão da qualidade da engenharia e das interações EoR–RTFE–Executivo (plano de " +
    "QA/QC de entregáveis, reuniões periódicas, rastreamento de recomendações). Interações existem mas sem " +
    "programa documentado, ou recomendações pendentes = Parcial.",
  "9.4":
    "Procure registro de que o Executivo Responsável escolheu o EoR considerando os riscos, com suprimentos " +
    "apenas apoiando.",
  "9.5":
    "Procure plano de sucessão do EoR e evidência de transferência de dados na troca (relatório de " +
    "consolidação de dados, entrega de registros).",
  "10.1":
    "Procure análise de risco (FMEA, SQRA, bow-tie) e suas atualizações. Parcial se limitada a modos " +
    "geotécnicos, se antecede mudanças relevantes, se não inclui fechamento/clima, se a equipe não é " +
    "multidisciplinar (social, ambiental). (f) exige revisão pelo ITRB/revisor e plano de ação com donos e " +
    "prazos para riscos inaceitáveis; sem revisor nomeado, Não atende.",
  "10.2":
    "Procure revisões do TMS e do ESMS (eficácia do sistema, não só de documentos), reporte ao Executivo, " +
    "Conselho e comunidades, e periodicidade de 3 anos para classe Alta ou acima.",
  "10.3":
    "Procure programa e relatórios de auditoria interna sobre a implantação do OMS, POPs, EPRP e política. " +
    "Revisões técnicas de documentos não são auditoria interna.",
  "10.4":
    "Procure inspeções/revisões anuais (ou mais frequentes) do EoR ou revisor sênior com relatório " +
    "documentado.",
  "10.5":
    "Procure DSR independente: a cada 5 anos (Muito Alta/Extrema) ou 10 anos; escopo técnico, operacional e " +
    "de governança; equipe diferente da anterior; declaração de conflito de interesse.",
  "10.6":
    "Revisão independente contínua pelo ITRB (Muito Alta/Extrema) ou revisor sênior (demais), com " +
    "frequência definida. Sem nomeação, Não atende.",
  "10.7":
    "Procure processo de planejamento de fechamento e estimativa de custos, plano de fechamento, revisões " +
    "periódicas dos custos, divulgação anual da capacidade financeira. Plano/custos antigos não atualizados " +
    "para a configuração atual = Parcial. (d) avaliação do comprador em mudança de controle.",
  "11.1":
    "Procure programa de treinamento (OMS, POPs) e registros de treinamento que incluam quem tem papel na " +
    "prevenção de falhas, inclusive terceiros. Previsto sem registros = Parcial.",
  "11.2":
    "Procure mecanismo documentado para captar a experiência de operadores e terceiros (reuniões, " +
    "formulários, lições) e levá-la ao planejamento e projeto.",
  "11.3":
    "Procure matriz de comunicação/escalonamento, reuniões multidisciplinares, compartilhamento de dados.",
  "11.4":
    "Procure investigações de incidentes internos, procedimentos revisados após incidentes externos e " +
    "análise de fatores humanos e organizacionais. Lições aplicadas caso a caso, sem processo, = Parcial.",
  "11.5":
    "Procure canal de denúncia/relato de problemas, reconhecimento, proteção contra retaliação e resposta " +
    "aos relatos. Canais e procedimentos do grupo valem.",
  "12.1":
    "Processo formal, confidencial e escrito para receber e investigar preocupações de empregados e " +
    "terceiros. Canal de denúncia independente do grupo aplicável à operação atende.",
  "12.2":
    "Práticas de proteção a denunciantes (não retaliação) em política ou código do grupo aplicável.",
  // V - Emergência
  "13.1":
    "Procure Plano de Preparação e Resposta a Emergências (EPRP/PAEBM), simulados e relatórios de " +
    "simulado, revisões do EoR. Parcial se o plano é minuta/versão 0 com campos em branco, se não traz " +
    "população em risco e tempos de chegada por receptor, se não teve participação de especialistas em " +
    "emergência e das comunidades, ou se não foi revisto após o simulado.",
  "13.2":
    "Procure lista de órgãos públicos e respondedores, atas de reuniões com eles, avaliação da capacidade " +
    "desses órgãos frente aos perigos do EPRP. (c) sem avaliação de capacidade, Não atende.",
  "13.3":
    "Procure medidas comunitárias (sirenes, rotas, pontos de encontro), recursos de resposta, treinamentos " +
    "anuais internos e comunitários, simulados com órgãos e comunidades (a cada 3 anos se há risco de " +
    "perda de vidas). Recursos instalados mas sem prontidão demonstrada = Parcial.",
  "13.4":
    "Procure ações de resposta imediata no EPRP para ruptura catastrófica, priorizando salvar vidas, ajuda " +
    "humanitária e redução do dano ambiental.",
  "14.1":
    "Procure identificação de órgãos para a recuperação de médio e longo prazo após falha (no SEP/EPRP) e " +
    "engajamento com eles (atas, datas). Ações sem datas ou só planejadas = Não atende em (b).",
  "14.2": "Só após ruptura catastrófica: avaliação de impactos pós-incidente.",
  "14.3": "Só após ruptura catastrófica: planos de reconstrução e recuperação com órgãos públicos.",
  "14.4": "Só após ruptura catastrófica: participação dos afetados na reconstrução e no monitoramento.",
  "14.5": "Só após ruptura catastrófica: monitoramento e reporte público dos resultados pós-falha.",
  // VI - Divulgação
  "15.1":
    "Procure publicações (site, relatórios anuais) com as informações da estrutura exigidas em 15.1(B): " +
    "descrição, classe de consequência, riscos, impactos, projeto, resultados de revisões e DSR, " +
    "monitoramento, resumo do EPRP, datas de revisões, capacidade financeira. Divulgação só de governança " +
    "do grupo = Não atende em (a). (b) informações da ruptura repassadas a autoridades e serviços de " +
    "emergência (atas de reunião).",
  "15.2":
    "Procure procedimento e registro para responder pedidos de informação de comunidades sobre segurança " +
    "da estrutura e para justificar por escrito recusas.",
  "15.3":
    "Procure contribuição a iniciativas globais de transparência (ex.: Global Tailings Portal) e sua " +
    "atualização periódica.",
};

export function requirementGuidance(code: string): string | null {
  return G[code] ?? null;
}

/** Códigos com guia; usado no teste de cobertura. */
export const GUIDED_CODES = Object.keys(G);
