// Builds seed/strength-standards.json from OpenPowerlifting's bulk CSV.
//
//   node packages/db/scripts/strength-standards.ts <openpowerlifting.csv>
//
// Download the CSV from https://openpowerlifting.gitlab.io/opl-csv/bulk-csv.html
// (public domain). Uses raw, sanctioned, placed results with a known age and
// bodyweight. Each lifter counts once per bodyweight bin and age band, with
// their best lift there.
//
// For adults aged 24 to 39 it fits each percentile against bodyweight
// (quadratic in log-log space), then measures how each age band compares with
// them at the same bodyweight.
import { createReadStream } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";

const LIFTS = { squat: "Best3SquatKg", bench: "Best3BenchKg", deadlift: "Best3DeadliftKg" } as const;
type Lift = keyof typeof LIFTS;
const SEXES = { M: "male", F: "female" } as const;
const PERCENTILES = [10, 25, 50, 75, 90];
const BIN_KG = 2.5;
const MIN_PER_BIN = 300;
const MIN_PER_AGE_BIN = 100;
export const AGE_BANDS = ["16-19", "20-23", "24-39", "40-49", "50-59", "60-69", "70+"] as const;
const PRIME = "24-39";

const ageBand = (age: number) =>
  age < 16 ? null : age < 20 ? "16-19" : age < 24 ? "20-23" : age < 40 ? "24-39" : age < 50 ? "40-49" : age < 60 ? "50-59" : age < 70 ? "60-69" : "70+";

function split(line: string) {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (const c of line) {
    if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

const file = process.argv[2];
if (!file) {
  console.error("Usage: node packages/db/scripts/strength-standards.ts <openpowerlifting.csv>");
  process.exit(1);
}

// "sex|band|bin|lift|name" -> best kg
const best = new Map<string, number>();
let cols: Record<string, number> | undefined;
let rows = 0;
for await (const line of createInterface({ input: createReadStream(file) })) {
  if (!cols) {
    cols = Object.fromEntries(split(line).map((c, i) => [c, i]));
    continue;
  }
  rows++;
  const f = split(line);
  if (f[cols.Equipment] !== "Raw" || f[cols.Sanctioned] === "No" || !/^\d+$/.test(f[cols.Place])) continue;
  const sex = f[cols.Sex];
  const band = ageBand(Number(f[cols.Age]));
  const bw = Number(f[cols.BodyweightKg]);
  if (!(sex in SEXES) || !band || !(bw >= 35 && bw <= 200)) continue;
  const bin = Math.round(bw / BIN_KG) * BIN_KG;
  for (const [lift, col] of Object.entries(LIFTS)) {
    const kg = Number(f[cols[col]]);
    if (!(kg > 0)) continue;
    const key = `${sex}|${band}|${bin}|${lift}|${f[cols.Name]}`;
    if (!((best.get(key) ?? 0) >= kg)) best.set(key, kg);
  }
}

const groups = new Map<string, number[]>();
for (const [key, kg] of best) {
  const g = key.slice(0, key.lastIndexOf("|"));
  const list = groups.get(g);
  if (list) list.push(kg);
  else groups.set(g, [kg]);
}
for (const list of groups.values()) list.sort((a, b) => a - b);
const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

/** Weighted least squares: y = c0 + c1 x + c2 x^2. */
function fitQuadratic(points: { x: number; y: number; w: number }[]) {
  const s = Array.from({ length: 5 }, (_, k) => points.reduce((a, p) => a + p.w * p.x ** k, 0));
  const t = Array.from({ length: 3 }, (_, k) => points.reduce((a, p) => a + p.w * p.y * p.x ** k, 0));
  const m = [
    [s[0], s[1], s[2], t[0]],
    [s[1], s[2], s[3], t[1]],
    [s[2], s[3], s[4], t[2]],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const r = m[j][i] / m[i][i];
      for (let k = i; k < 4; k++) m[j][k] -= r * m[i][k];
    }
  }
  const c = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let rest = m[i][3];
    for (let j = i + 1; j < 3; j++) rest -= m[i][j] * c[j];
    c[i] = rest / m[i][i];
  }
  return c.map((v) => Number(v.toFixed(6)));
}
const evalFit = (c: number[], bw: number) => Math.exp(c[0] + c[1] * Math.log(bw) + c[2] * Math.log(bw) ** 2);

const standards: Record<string, Record<string, { range: [number, number]; fits: Record<string, number[]> }>> = {};
const ageFactors: Record<string, Record<string, Record<string, number>>> = {};
const report: string[] = [];

for (const [code, sex] of Object.entries(SEXES)) {
  standards[sex] = {};
  ageFactors[sex] = {};
  for (const lift of Object.keys(LIFTS) as Lift[]) {
    const bins = [...groups.entries()]
      .filter(([g, list]) => g.startsWith(`${code}|${PRIME}|`) && g.endsWith(`|${lift}`) && list.length >= MIN_PER_BIN)
      .map(([g, list]) => ({ bw: Number(g.split("|")[2]), list }));
    const range: [number, number] = [Math.min(...bins.map((b) => b.bw)), Math.max(...bins.map((b) => b.bw))];
    const fits: Record<string, number[]> = {};
    for (const p of PERCENTILES) {
      fits[`p${p}`] = fitQuadratic(bins.map((b) => ({ x: Math.log(b.bw), y: Math.log(pct(b.list, p)), w: Math.sqrt(b.list.length) })));
    }
    standards[sex][lift] = { range, fits };

    // Each band's median against the prime median at the same bodyweight.
    ageFactors[sex][lift] = {};
    for (const band of AGE_BANDS) {
      const ratios = [...groups.entries()]
        .filter(([g, list]) => g.startsWith(`${code}|${band}|`) && g.endsWith(`|${lift}`) && list.length >= MIN_PER_AGE_BIN)
        .map(([g, list]) => {
          const bw = Math.min(range[1], Math.max(range[0], Number(g.split("|")[2])));
          return { r: pct(list, 50) / evalFit(fits.p50, bw), n: list.length };
        });
      const n = ratios.reduce((a, x) => a + x.n, 0);
      const f = ageFactors[sex][lift];
      if (band === PRIME) f[band] = 1;
      else if (n > 0) f[band] = Number((ratios.reduce((a, x) => a + x.r * x.n, 0) / n).toFixed(3));
      else {
        // Too few lifters: carry on the trend of the two bands before.
        const i = AGE_BANDS.indexOf(band);
        const [a, b] = [f[AGE_BANDS[i - 2]], f[AGE_BANDS[i - 1]]];
        f[band] = Number(((b * b) / a).toFixed(3));
      }
    }
    for (const bw of code === "M" ? [70, 80, 90, 100] : [55, 60, 70, 80]) {
      report.push(`${sex} ${lift} ${bw}kg: ${PERCENTILES.map((p) => `p${p} ${evalFit(fits[`p${p}`], bw).toFixed(1)}`).join(", ")}`);
    }
  }
}

const out = {
  source: "OpenPowerlifting (openpowerlifting.org), public domain",
  dataset: path.basename(file),
  built: new Date().toISOString().slice(0, 10),
  rows,
  note: "Raw, sanctioned meet results. kg at p = exp(c0 + c1 ln(bw) + c2 ln(bw)^2) for adults 24-39; multiply by ageFactors for other ages. Clamp bw to range.",
  standards,
  ageFactors,
};
const target = path.join(import.meta.dirname, "../seed/strength-standards.json");
await writeFile(target, `${JSON.stringify(out, null, 2)}\n`);
console.log(report.join("\n"));
console.log(JSON.stringify(ageFactors, null, 0));
console.log(`Wrote ${target}`);
