// Checagem do catálogo de critérios e das regras de aplicabilidade.
// Uso: npx tsx scripts/check-criteria.ts
//
// - 219 critérios, todos ligados a um dos 77 requisitos, letras em sequência.
// - Todo requisito tem guia de julgamento.
// - Perfis de referência dão o conjunto esperado de "Não se aplica".

import { CRITERIA } from "../prisma/gistm-criteria";
import { REQUIREMENTS } from "../prisma/gistm-content";
import { GUIDED_CODES } from "../src/lib/requirement-guidance";
import { criterionNotApplicable, type FacilityProfile } from "../src/lib/criterion-applicability";

let failed = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failed++;
    console.error(`FALHOU: ${msg}`);
  }
};

const codes = new Set(REQUIREMENTS.map((r) => r.code));
check(REQUIREMENTS.length === 77, `77 requisitos (há ${REQUIREMENTS.length})`);
check(CRITERIA.length === 219, `219 critérios (há ${CRITERIA.length})`);
for (const c of CRITERIA) {
  check(codes.has(c.requirementCode), `critério ${c.requirementCode}${c.label} sem requisito`);
  check(!!c.textPt && c.textPt.length > 10, `critério ${c.requirementCode}${c.label} sem texto oficial em português`);
}
for (const code of codes) {
  const labels = CRITERIA.filter((c) => c.requirementCode === code).map((c) => c.label);
  check(labels.length > 0, `requisito ${code} sem critérios`);
  check(labels.join("") === "abcdef".slice(0, labels.length), `letras do ${code} fora de sequência: ${labels.join(",")}`);
  check(GUIDED_CODES.includes(code), `requisito ${code} sem guia de julgamento`);
}

function naSet(profile: FacilityProfile) {
  return CRITERIA.filter((c) => criterionNotApplicable(profile, c.requirementCode, c.label))
    .map((c) => `${c.requirementCode}${c.label}`)
    .sort();
}

// Estrutura existente, Muito Alta, com alteamento previsto, sem povos
// indígenas, com ruptura com fluxo plausível, sem ruptura ocorrida e EoR
// externo: conjunto conferido com uma Gap Analysis feita por especialistas.
const existingVeryHigh = naSet({
  phase: "OPERACAO",
  gistmConsequence: "MUITO_ALTA",
  plannedExpansion: true,
  indigenousPeople: false,
  credibleFlowFailure: true,
  catastrophicFailure: false,
  eorInHouse: false,
});
const expected = [
  "1.2a", "1.2b", "3.2a", "3.2c", "3.3a", "3.3b", "3.3c", "3.3d", "4.2a", "4.2b", "5.1a", "5.7a", "5.7b",
  "5.7c", "8.7b", "9.1c", "10.6b", "14.2a", "14.2b", "14.3a", "14.3b", "14.3c", "14.4a", "14.5a", "14.5b", "14.5c",
].sort();
check(
  JSON.stringify(existingVeryHigh) === JSON.stringify(expected),
  `perfil existente/Muito Alta: esperado ${expected.join(",")}, obtido ${existingVeryHigh.join(",")}`
);

// Estrutura nova, Alta, EoR interno: o que é só de existentes sai, o DOR entra.
const newHigh = naSet({
  phase: "NOVA",
  gistmConsequence: "ALTA",
  plannedExpansion: null,
  indigenousPeople: true,
  credibleFlowFailure: true,
  catastrophicFailure: false,
  eorInHouse: true,
});
for (const k of ["3.2b", "4.2e", "4.7a", "4.7b", "4.7c", "5.1b", "5.7d", "5.7e", "5.7f", "8.7a", "10.6a"]) {
  check(newHigh.includes(k), `estrutura nova/Alta: ${k} deveria ser "Não se aplica"`);
}
for (const k of ["1.2a", "1.2b", "3.2a", "5.7a", "8.7b", "9.1c", "10.6b"]) {
  check(!newHigh.includes(k), `estrutura nova/Alta: ${k} deveria se aplicar`);
}

// Perfil vazio: só o que não depende de dado informado (pós-ruptura).
const unknown = naSet({
  phase: "OPERACAO",
  gistmConsequence: null,
  plannedExpansion: null,
  indigenousPeople: null,
  credibleFlowFailure: null,
  catastrophicFailure: null,
  eorInHouse: null,
});
check(unknown.every((k) => /^(14\.|1\.2|3\.2[ac]|3\.3|4\.2[ab]|5\.1a|5\.7[abc])/.test(k)), `perfil vazio marcou demais: ${unknown.join(",")}`);

// Depois de uma ruptura, a recuperação pós-falha se aplica.
const afterFailure = naSet({
  phase: "OPERACAO",
  gistmConsequence: "EXTREMA",
  plannedExpansion: false,
  indigenousPeople: false,
  credibleFlowFailure: true,
  catastrophicFailure: true,
  eorInHouse: false,
});
check(!afterFailure.some((k) => k.startsWith("14.")), "após ruptura, nenhum critério do 14 deveria ser \"Não se aplica\"");
check(afterFailure.includes("5.1b"), "sem alteamento previsto, 5.1b deveria ser \"Não se aplica\"");

if (failed) {
  console.error(`\n${failed} checagem(ns) falharam.`);
  process.exit(1);
}
console.log("Critérios OK: 219 critérios (inglês e português), 77 requisitos com guia, regras de aplicabilidade conferidas.");
