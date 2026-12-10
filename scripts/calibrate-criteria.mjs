// Calibração da avaliação por critério contra uma Gap Analysis de referência.
//
// Compara, critério a critério, a classificação da plataforma com uma
// referência feita por especialistas e mede a concordância. Serve para
// qualquer estrutura: a referência é um CSV, que fica FORA do repositório
// (pode conter dados de cliente).
//
// Formato do CSV de referência (cabeçalho opcional; separador , ; ou tab):
//   requisito,criterio,nivel
//   1.1,a,Meets
//   1.1,b,Partially meets
// Níveis aceitos: ME/PM/DM/NA, Meets/Partially meets/Does not meet/Not
// applicable, Atende/Atende parcialmente/Não atende/Não se aplica.
//
// Uso:
//   node scripts/calibrate-criteria.mjs --ref referencia.csv --installation <id> [--cycle <id>] [--only-ai]
//       lê a avaliação da plataforma no banco (DATABASE_URL)
//   node scripts/calibrate-criteria.mjs --ref referencia.csv --platform plataforma.csv
//       compara dois CSVs, sem banco
//   node scripts/calibrate-criteria.mjs --export --installation <id> [--cycle <id>] > plataforma.csv
//       exporta a avaliação da plataforma no mesmo formato
//
// --only-ai usa só a sugestão da IA (mede a IA); sem ele, vale a decisão
// validada quando houver (mede o resultado final).

import { readFileSync } from "node:fs";
import { loadEnvFile } from "./load-env.mjs";

const LEVELS = ["ME", "PM", "DM", "NA"];
const NAME = { ME: "Atende", PM: "Parcial", DM: "Não atende", NA: "Não se aplica" };
const FROM_ENUM = {
  ATENDE_TOTALMENTE: "ME",
  ATENDE_PARCIALMENTE: "PM",
  NAO_ATENDE: "DM",
  NAO_SE_APLICA: "NA",
};

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

export function normalizeLevel(raw) {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  if (!s) return null;
  if (["me", "meets", "atende", "atende totalmente", "fully meets"].includes(s)) return "ME";
  if (["pm", "partially meets", "partially meet", "atende parcialmente", "parcial"].includes(s)) return "PM";
  if (["dm", "does not meet", "nao atende"].includes(s)) return "DM";
  if (["na", "not applicable", "nao se aplica", "n/a"].includes(s)) return "NA";
  if (FROM_ENUM[String(raw).trim()]) return FROM_ENUM[String(raw).trim()];
  return null;
}

export function parseCsv(text) {
  const rows = new Map();
  const bad = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    if (cells.length < 3) continue;
    const [req, crit, level] = cells;
    if (!/^\d{1,2}\.\d{1,2}$/.test(req)) continue; // cabeçalho ou lixo
    const lv = normalizeLevel(level);
    if (!lv) {
      bad.push(line);
      continue;
    }
    rows.set(`${req}-${crit.toLowerCase()}`, lv);
  }
  return { rows, bad };
}

export function compare(ref, plat) {
  const matrix = Object.fromEntries(LEVELS.map((r) => [r, Object.fromEntries(LEVELS.map((p) => [p, 0]))]));
  const missing = [];
  const diffs = [];
  const byPrinciple = new Map();
  let agree = 0;
  let n = 0;
  for (const [key, r] of ref) {
    const p = plat.get(key);
    if (!p) {
      missing.push(key);
      continue;
    }
    n++;
    matrix[r][p]++;
    const principle = key.split(".")[0];
    const pr = byPrinciple.get(principle) ?? { n: 0, agree: 0 };
    pr.n++;
    if (r === p) {
      agree++;
      pr.agree++;
    } else diffs.push({ key, ref: r, plat: p });
    byPrinciple.set(principle, pr);
  }
  // Kappa de Cohen: concordância descontada a do acaso.
  let pe = 0;
  for (const l of LEVELS) {
    const rowSum = LEVELS.reduce((s, p) => s + matrix[l][p], 0);
    const colSum = LEVELS.reduce((s, r) => s + matrix[r][l], 0);
    pe += n > 0 ? (rowSum / n) * (colSum / n) : 0;
  }
  const po = n > 0 ? agree / n : 0;
  const kappa = pe < 1 ? (po - pe) / (1 - pe) : 1;
  // "Quase acerto": diferença de um nível na escala ME > PM > DM (NA à parte).
  const rank = { ME: 0, PM: 1, DM: 2 };
  const adjacent = diffs.filter((d) => d.ref in rank && d.plat in rank && Math.abs(rank[d.ref] - rank[d.plat]) === 1).length;
  return { n, agree, po, kappa, adjacent, matrix, missing, diffs, byPrinciple };
}

function report(res) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  console.log(`Critérios comparados: ${res.n}`);
  console.log(`Concordância exata: ${res.agree} (${pct(res.po)})`);
  console.log(`Kappa de Cohen: ${res.kappa.toFixed(2)}`);
  console.log(`Divergências de um nível (ME/PM ou PM/DM): ${res.adjacent} de ${res.diffs.length}`);
  if (res.missing.length) console.log(`Sem avaliação na plataforma: ${res.missing.length} (${res.missing.slice(0, 15).join(", ")}${res.missing.length > 15 ? "…" : ""})`);
  console.log("\nMatriz (linhas = referência, colunas = plataforma):");
  console.log(["", ...LEVELS].map((x) => x.padStart(6)).join(""));
  for (const r of LEVELS) console.log([r, ...LEVELS.map((p) => res.matrix[r][p])].map((x) => String(x).padStart(6)).join(""));
  console.log("\nPor princípio:");
  for (const [p, v] of [...res.byPrinciple].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    console.log(`  ${p.padStart(2)}: ${v.agree}/${v.n} (${pct(v.n ? v.agree / v.n : 0)})`);
  }
  if (res.diffs.length) {
    console.log("\nDivergências (critério: referência → plataforma):");
    for (const d of res.diffs) console.log(`  ${d.key}: ${NAME[d.ref]} → ${NAME[d.plat]}`);
  }
}

async function loadPlatform(installationId, cycleId, onlyAi) {
  loadEnvFile();
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    await prisma.$executeRaw`SELECT set_config('app.rls_bypass', 'on', false)`;
    const cycle = cycleId
      ? await prisma.cycle.findUniqueOrThrow({ where: { id: cycleId } })
      : await prisma.cycle.findFirstOrThrow({ where: { installationId }, orderBy: { startedAt: "desc" } });
    const rows = await prisma.criterionAssessment.findMany({
      where: { assessment: { installationId, cycleId: cycle.id } },
      include: { criterion: { include: { requirement: { select: { code: true } } } } },
    });
    const out = new Map();
    for (const r of rows) {
      const cls =
        !onlyAi && r.status === "VALIDADO" && r.finalClassification ? r.finalClassification : r.aiClassification;
      if (cls) out.set(`${r.criterion.requirement.code}-${r.criterion.label}`, FROM_ENUM[cls]);
    }
    return out;
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.export) {
    if (!args.installation) throw new Error("Informe --installation <id>.");
    const plat = await loadPlatform(args.installation, args.cycle, !!args["only-ai"]);
    console.log("requisito,criterio,nivel");
    const keys = [...plat.keys()].sort((a, b) => {
      const [ra, ca] = a.split("-");
      const [rb, cb] = b.split("-");
      const [a1, a2] = ra.split(".").map(Number);
      const [b1, b2] = rb.split(".").map(Number);
      return a1 - b1 || a2 - b2 || ca.localeCompare(cb);
    });
    for (const k of keys) {
      const [req, crit] = k.split("-");
      console.log(`${req},${crit},${plat.get(k)}`);
    }
    return;
  }
  if (!args.ref) throw new Error("Informe --ref <referencia.csv>.");
  const ref = parseCsv(readFileSync(args.ref, "utf8"));
  if (ref.bad.length) console.warn(`Linhas da referência com nível não reconhecido: ${ref.bad.length}`);
  let plat;
  if (args.platform) plat = parseCsv(readFileSync(args.platform, "utf8")).rows;
  else if (args.installation) plat = await loadPlatform(args.installation, args.cycle, !!args["only-ai"]);
  else throw new Error("Informe --platform <csv> ou --installation <id>.");
  report(compare(ref.rows, plat));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
}
