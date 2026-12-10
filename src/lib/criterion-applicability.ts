import type { Installation, InstallationPhase } from "@prisma/client";

/**
 * Aplicabilidade de cada critério (a, b, c…) a partir do perfil da estrutura.
 *
 * As regras são uma INTERPRETAÇÃO DA EQUIPE do texto do GISTM e dos
 * protocolos de conformidade ("para estruturas novas", "para estruturas
 * existentes", "Muito Alta ou Extrema", "em caso de ruptura catastrófica"…),
 * e valem para qualquer estrutura. Entram como sugestão, identificadas como
 * "Regra da equipe", e a pessoa confirma ao validar. Quando o perfil não informa o dado (null), a regra não decide e a
 * IA avalia a aplicabilidade pela documentação.
 *
 * Calibração: com o perfil de uma estrutura existente, de consequência Muito
 * Alta, com alteamento previsto, sem povos indígenas, sem ruptura e com EoR
 * externo, estas regras dão os mesmos 26 critérios "Não se aplica" de uma Gap
 * Analysis feita por especialistas (218 critérios na época; o protocolo tem
 * 219 — o 4.2e, que aquela análise avaliou junto com o 4.2d).
 */

export type FacilityProfile = Pick<
  Installation,
  | "phase"
  | "gistmConsequence"
  | "plannedExpansion"
  | "indigenousPeople"
  | "credibleFlowFailure"
  | "catastrophicFailure"
  | "eorInHouse"
>;

const NEW_PHASES: InstallationPhase[] = ["NOVA", "EM_CONSTRUCAO"];
const VERY_HIGH_OR_EXTREME = ["MUITO_ALTA", "EXTREMA"];
const HIGH_OR_ABOVE = ["ALTA", "MUITO_ALTA", "EXTREMA"];

interface Facts {
  isNew: boolean;
  isExisting: boolean;
  closed: boolean;
  /** true/false quando a classe é conhecida; null se não informada. */
  veryHighOrExtreme: boolean | null;
  highOrAbove: boolean | null;
  profile: FacilityProfile;
}

function facts(p: FacilityProfile): Facts {
  const cls = p.gistmConsequence;
  return {
    isNew: NEW_PHASES.includes(p.phase),
    isExisting: !NEW_PHASES.includes(p.phase),
    closed: p.phase === "FECHAMENTO",
    veryHighOrExtreme: cls ? VERY_HIGH_OR_EXTREME.includes(cls) : null,
    highOrAbove: cls ? HIGH_OR_ABOVE.includes(cls) : null,
    profile: p,
  };
}

/** Uma regra devolve o motivo do "Não se aplica", ou null se não decide. */
type Rule = (f: Facts) => { pt: string; en: string } | null;

const onlyNew: Rule = (f) =>
  f.isExisting
    ? {
        pt: "Critério só para estruturas novas; a estrutura é existente.",
        en: "Criterion applies only to new facilities; this is an existing facility.",
      }
    : null;

const onlyExisting: Rule = (f) =>
  f.isNew
    ? {
        pt: "Critério só para estruturas existentes; a estrutura é nova ou está em construção.",
        en: "Criterion applies only to existing facilities; this facility is new or under construction.",
      }
    : null;

const both =
  (...rules: Rule[]): Rule =>
  (f) => {
    for (const r of rules) {
      const res = r(f);
      if (res) return res;
    }
    return null;
  };

const highOrAboveOnly: Rule = (f) =>
  f.highOrAbove === false
    ? {
        pt: "Critério só para classe de consequência Alta, Muito Alta ou Extrema.",
        en: "Criterion applies only to High, Very High or Extreme consequence classification.",
      }
    : null;

const veryHighOnly: Rule = (f) =>
  f.veryHighOrExtreme === false
    ? {
        pt: "Critério só para classe de consequência Muito Alta ou Extrema.",
        en: "Criterion applies only to Very High or Extreme consequence classification.",
      }
    : null;

const notVeryHigh: Rule = (f) =>
  f.veryHighOrExtreme === true
    ? {
        pt: "Para classe Muito Alta ou Extrema vale o critério do ITRB; este é a alternativa para as demais classes.",
        en: "For Very High or Extreme facilities the ITRB criterion applies; this one is the alternative for other classes.",
      }
    : null;

const noFlowFailure: Rule = (f) =>
  f.profile.credibleFlowFailure === false
    ? {
        pt: "Não há cenário plausível de ruptura com fluxo para a estrutura.",
        en: "The facility has no credible flow failure scenario.",
      }
    : null;

const afterFailureOnly: Rule = (f) =>
  f.profile.catastrophicFailure !== true
    ? {
        pt: "Critério só se aplica depois de uma ruptura catastrófica, que não ocorreu.",
        en: "Criterion applies only after a catastrophic failure, which has not occurred.",
      }
    : null;

const noIndigenous: Rule = (f) =>
  f.profile.indigenousPeople === false
    ? {
        pt: "Não foram identificados povos indígenas ou tribais potencialmente afetados.",
        en: "No potentially affected indigenous or tribal people have been identified.",
      }
    : null;

const noExpansion: Rule = (f) =>
  f.isExisting && f.profile.plannedExpansion === false
    ? {
        pt: "Não há alteamento ou ampliação previsto para a estrutura existente.",
        en: "No raise or expansion is planned for the existing facility.",
      }
    : null;

const eorNotInHouse: Rule = (f) =>
  f.profile.eorInHouse === false
    ? {
        pt: "O EoR é externo (empresa de engenharia); não é necessário um Designer of Record.",
        en: "The EoR is external (engineering firm); a Designer of Record is not required.",
      }
    : null;

const safelyClosed: Rule = (f) =>
  f.closed
    ? {
        pt: "Estrutura em fechamento ou fechada: a revisão periódica não se aplica a estruturas em fechamento seguro.",
        en: "Facility is closing or closed: periodic reviews do not apply to facilities in safe closure.",
      }
    : null;

/** Regras por critério, chave "requisito-letra". */
const RULES: Record<string, Rule> = {
  "1.2-a": onlyNew,
  "1.2-b": both(onlyNew, noIndigenous),
  "2.3-c": both(highOrAboveOnly, noFlowFailure),
  "3.2-a": onlyNew,
  "3.2-b": both(onlyExisting, safelyClosed),
  "3.2-c": onlyNew,
  "3.3-a": onlyNew,
  "3.3-b": onlyNew,
  "3.3-c": onlyNew,
  "3.3-d": onlyNew,
  "4.2-a": onlyNew,
  "4.2-b": onlyNew,
  "4.2-e": onlyExisting,
  "4.7-a": onlyExisting,
  "4.7-b": onlyExisting,
  "4.7-c": onlyExisting,
  "5.1-a": onlyNew,
  "5.1-b": both(onlyExisting, noExpansion),
  "5.7-a": both(onlyNew, highOrAboveOnly),
  "5.7-b": both(onlyNew, highOrAboveOnly),
  "5.7-c": both(onlyNew, highOrAboveOnly),
  "5.7-d": both(onlyExisting, highOrAboveOnly),
  "5.7-e": both(onlyExisting, highOrAboveOnly),
  "5.7-f": both(onlyExisting, highOrAboveOnly),
  "8.7-a": veryHighOnly,
  "8.7-b": notVeryHigh,
  "9.1-c": eorNotInHouse,
  "10.2-d": highOrAboveOnly,
  "10.6-a": veryHighOnly,
  "10.6-b": notVeryHigh,
  "13.3-c": noFlowFailure,
  "13.3-f": noFlowFailure,
  "14.2-a": afterFailureOnly,
  "14.2-b": afterFailureOnly,
  "14.3-a": afterFailureOnly,
  "14.3-b": afterFailureOnly,
  "14.3-c": afterFailureOnly,
  "14.4-a": afterFailureOnly,
  "14.5-a": afterFailureOnly,
  "14.5-b": afterFailureOnly,
  "14.5-c": afterFailureOnly,
};

export interface NotApplicable {
  pt: string;
  en: string;
}

/** Motivo do "Não se aplica" para o critério, ou null se o critério se aplica
 * ou se o perfil não basta para decidir (a IA decide). */
export function criterionNotApplicable(
  profile: FacilityProfile,
  requirementCode: string,
  label: string
): NotApplicable | null {
  const rule = RULES[`${requirementCode}-${label}`];
  return rule ? rule(facts(profile)) : null;
}

/** Resumo do perfil para a instrução da IA. */
export function profilePrompt(p: FacilityProfile): string {
  const yn = (v: boolean | null) => (v === true ? "sim" : v === false ? "não" : "não informado");
  return [
    `- Fase: ${p.phase}${NEW_PHASES.includes(p.phase) ? " (estrutura nova)" : " (estrutura existente)"}`,
    `- Classe de consequência GISTM: ${p.gistmConsequence ?? "não informada"}`,
    `- Alteamento/ampliação previsto ou em execução: ${yn(p.plannedExpansion)}`,
    `- Povos indígenas ou tribais potencialmente afetados: ${yn(p.indigenousPeople)}`,
    `- Cenário plausível de ruptura com fluxo: ${yn(p.credibleFlowFailure)}`,
    `- Já houve ruptura catastrófica: ${yn(p.catastrophicFailure)}`,
    `- EoR do quadro do Operador: ${yn(p.eorInHouse)}`,
  ].join("\n");
}

// O prefixo deixa claro que é regra de aplicabilidade da equipe (leitura do
// texto do GISTM pelo perfil), não texto do Standard; a pessoa confirma.
const PROFILE_PREFIX = {
  pt: "Regra da equipe (perfil da estrutura): ",
  en: "Team rule (facility profile): ",
} as const;

/** Texto gravado na evidência de um "Não se aplica" vindo do perfil. */
export function profileReason(na: NotApplicable, language: "pt" | "en"): string {
  return PROFILE_PREFIX[language] + na[language];
}

/** A evidência veio da regra de perfil (e pode ser retirada se o perfil mudar)? */
export function isProfileReason(evidence: string | null | undefined): boolean {
  return !!evidence && (evidence.startsWith(PROFILE_PREFIX.pt) || evidence.startsWith(PROFILE_PREFIX.en));
}
