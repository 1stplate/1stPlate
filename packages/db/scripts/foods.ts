// Builds seed/foods.json: the most popular foods from USDA and Open Food Facts.
//
//   node packages/db/scripts/foods.ts <folder>
//
// <folder> holds these downloads (see seed/README.md for the links):
//   FoodData_Central_survey_food_json_*.zip      USDA FNDDS, generic foods
//   FoodData_Central_foundation_food_json_*.zip  USDA Foundation, raw staples
//   FoodData_Central_branded_food_json_*.zip     USDA branded foods
//   DR1IFF_L.xpt                                 NHANES day-1 foods, for popularity
//   en.openfoodfacts.org.products.csv.gz         Open Food Facts, packaged foods
//
// Generic foods are ranked by how many NHANES respondents reported eating
// them; packaged foods by their Open Food Facts scan rank in one country.
// Each list is cut to its quota, then the two are interleaved by rank.
// Duplicates merge on barcode (USDA branded values win), then on names with
// word order and sizes ignored, when the brand matches and calories are close.
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { readXpt } from "./xpt.ts";
import { tidyServingName } from "./serving-name.ts";

const TOTAL = 10_000;
/** Generic foods reported by fewer NHANES respondents than this are left out. */
const MIN_REPORTS = 3;
/** Open Food Facts products must be scanned most in this country, and are ranked by its scans. */
const COUNTRY = "us";
/** Calories within this share (or 10 kcal per 100 g) count as "close". */
const KCAL_TOLERANCE = 0.1;

type Nutrients = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  saturatedFat?: number;
  /** Milligrams. Everything else is grams. */
  sodium?: number;
};
export type SeedFood = {
  /** "<source>:<source id>" of the row the values came from. */
  id: string;
  name: string;
  brand: string | null;
  /** Other names it was merged from ("Coke Zero"), for search. */
  aliases: string[];
  barcodes: string[];
  /** Per 100 g. */
  per100g: Nutrients;
  servings: { name: string; grams: number }[];
  /** 1 is the most popular. */
  rank: number;
  sources: string[];
};
type Candidate = Omit<SeedFood, "rank"> & { popularity: number };

const folder = process.argv[2];
if (!folder) throw new Error("Usage: node packages/db/scripts/foods.ts <folder>");
const files = await readdir(folder);
const find = (pattern: RegExp) => {
  const f = files.find((x) => pattern.test(x));
  if (!f) throw new Error(`${folder} has no file matching ${pattern}`);
  return path.join(folder, f);
};

/** Lines of the one file inside a zip, without unpacking it to disk. */
function zipLines(file: string) {
  const unzip = spawn("unzip", ["-p", file]);
  return createInterface({ input: unzip.stdout, crlfDelay: Infinity });
}
async function zipJson(file: string) {
  const parts: string[] = [];
  for await (const line of zipLines(file)) parts.push(line);
  return JSON.parse(parts.join("\n"));
}

// ---- Names ---------------------------------------------------------------

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;
const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
/** Sizes and pack counts say nothing about what the food is. */
const SIZE = /^\d+([.,]\d+)?(fl|oz|floz|ml|l|g|kg|lb|lbs|ct|pk|pack|count)?$|^(fl|oz|ml|ct|pk|pack|count|bottle|bottles|can|cans)$/;
/** Words that don't change what a product is. */
const FILLER = new Set(["and", "with", "the", "of", "a", "in", "original", "taste", "classic", "regular", "soda", "cola", "brand"]);
/** Company words in brand names: "Coca-Cola Services SA/NV" is "Coca-Cola". */
const COMPANY = new Set(["inc", "llc", "ltd", "co", "company", "corp", "corporation", "services", "sa", "nv", "srl", "gmbh", "kft", "usa", "us", "the", "brands", "brand"]);
/** Other spellings of the same thing, applied before matching. */
const ALIASES: [RegExp, string][] = [
  [/\bcoca cola\b|\bcocacola\b/g, "coke"],
  [/\bzero (sugar|calorie)\b|\bsugar free\b/g, "zero"],
  [/\bchick peas?\b/g, "chickpea"],
];
/** Words that turn a food into a different one; never treated as typos of each other. */
const OPPOSITES = /^(un|non|no|low|lite|light|diet|zero|reduced|extra|free|less)/;
function words(s: string) {
  let t = plain(s)
    .replace(/[^a-z0-9.,]+/g, " ")
    .replace(/(\d)\s+(fl|oz|ml|l|g|kg|lb|ct|pk)\b/g, "$1$2");
  for (const [from, to] of ALIASES) t = t.replace(from, to);
  return t
    .split(" ")
    .map((w) => w.replace(/^[.,]+|[.,]+$/g, ""))
    .filter((w) => w && !FILLER.has(w) && !SIZE.test(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}
function brandKey(b: string | null) {
  if (!b) return "";
  return words(b.replace(/[-/]/g, " "))
    .filter((w) => !COMPANY.has(w))
    .join("");
}
/** Words of the name, minus the brand's, sorted: "Coke Zero" and "Zero Coke" get the same key. */
function nameKey(name: string, brand: string | null) {
  const own = new Set(brand ? words(brand.replace(/[-/]/g, " ")) : []);
  return [...new Set(words(name.replace(/-/g, " ")).filter((x) => !own.has(x)))].sort();
}
/** Edits needed to turn one word into the other. */
function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const here = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = here;
    }
  }
  return row[b.length]!;
}
/** Same word, or a one-letter typo of a long word ("cheerio", "cherios"). */
function sameWord(a: string, b: string) {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || OPPOSITES.test(a) !== OPPOSITES.test(b)) return false;
  return distance(a, b) <= 1;
}
/** The same words, in any order, allowing typos. No word may be missing or extra. */
function sameName(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const left = [...b];
  for (const w of a) {
    const i = left.findIndex((x) => sameWord(w, x));
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}
/** Brands match when equal, or when one is the other plus more words ("Coke" and "Coke HBC Hungary"). */
const sameBrand = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
const closeKcal = (a: number, b: number) => Math.abs(a - b) <= Math.max(10, KCAL_TOLERANCE * Math.max(a, b));

/** USDA survey names carry coding notes ("NS as to form", "NFS") that mean nothing to people. */
function usdaName(s: string) {
  return s
    .split(", ")
    .filter((part) => !/^(NS|NFS)\b/.test(part))
    .join(", ")
    .replace(/\s+NFS\b/g, "")
    .trim();
}
/** All-caps names ("COKE ZERO") read better in title case. */
function tidy(s: string) {
  let t = s.replace(/\s+/g, " ").trim();
  // Sizes at the end: "Coke Zero, 67.6 fl oz", "Thumbs Up 750ml".
  const size = /[\s,-]+\d+([.,]\d+)?\s*(fl\.?\s*oz|oz|ml|l|g|kg|lbs?|ct|pk|pack|count)\.?$/i;
  while (size.test(t)) t = t.replace(size, "");
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}
/** Barcodes as 13 digits, so a UPC-A and its EAN-13 form match. */
function gtin(code: string) {
  const d = code.replace(/\D/g, "").replace(/^0+/, "");
  if (d.length < 6 || d.length > 13) return null;
  return d.padStart(13, "0");
}

// ---- Nutrients -----------------------------------------------------------

const NUTRIENT_IDS: Record<number, keyof Nutrients> = {
  1003: "protein",
  1004: "fat",
  1005: "carbs",
  1079: "fiber",
  2000: "sugar",
  1258: "saturatedFat",
  1093: "sodium",
};
/** Alcohol, in grams: only used to check calories, not stored. */
const ALCOHOL_ID = 1018;
/** Energy, then the two Atwater energies Foundation foods use instead. */
const ENERGY_IDS = [1008, 2047, 2048];
type FdcNutrient = { nutrient: { id: number; unitName: string }; amount?: number };

function fdcNutrients(list: FdcNutrient[]): Nutrients | null {
  const out: Partial<Nutrients> = {};
  for (const n of list) {
    const key = NUTRIENT_IDS[n.nutrient.id];
    if (key && typeof n.amount === "number") out[key] = round(n.amount);
  }
  for (const id of ENERGY_IDS) {
    const e = list.find((n) => n.nutrient.id === id && n.nutrient.unitName.toLowerCase() === "kcal");
    if (e && typeof e.amount === "number") {
      out.kcal = round(e.amount, 1);
      break;
    }
  }
  const alcohol = list.find((n) => n.nutrient.id === ALCOHOL_ID)?.amount;
  return sane(out, typeof alcohol === "number" ? alcohol : 0) ? out : null;
}

/** Whole and believable: macros within 100 g, and calories roughly what the macros (and any alcohol, in g) give. */
function sane(n: Partial<Nutrients>, alcohol = 0): n is Nutrients {
  const { kcal, protein, carbs, fat } = n;
  if ([kcal, protein, carbs, fat].some((v) => typeof v !== "number" || !Number.isFinite(v) || v < 0)) return false;
  if (kcal! > 900 || protein! + carbs! + fat! > 101) return false;
  const fromMacros = 4 * protein! + 4 * carbs! + 9 * fat!;
  // Fibre and sugar alcohols leave room either way. Alcohol (7 kcal/g) is
  // tried both ways, as some products list it wrongly.
  const close = (expected: number) => Math.abs(kcal! - expected) <= Math.max(25, 0.3 * Math.max(kcal!, expected));
  return close(fromMacros) || close(fromMacros + 7 * alcohol);
}

// ---- USDA generic foods --------------------------------------------------

async function nhanesReports() {
  const seen = new Set<string>();
  const reports = new Map<number, number>();
  for await (const r of readXpt(find(/^DR1IFF_L\.xpt$/i), ["SEQN", "DR1IFDCD"])) {
    const key = `${r.SEQN}:${r.DR1IFDCD}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const code = r.DR1IFDCD as number;
    reports.set(code, (reports.get(code) ?? 0) + 1);
  }
  return reports;
}

type FdcPortion = {
  portionDescription?: string;
  modifier?: string;
  amount?: number;
  measureUnit?: { name: string };
  gramWeight: number;
};
/** Drop gram amounts repeated in serving names ("1 Tbsp (17 g)"), then duplicates. */
function tidyServings(list: SeedFood["servings"]) {
  const out: SeedFood["servings"] = [];
  for (const s of list) {
    const name = tidyServingName(s.name.replace(/\s*\(\s*[\d.]+\s*(g|gr|grams?|ml)\s*\)\s*$/i, "").replace(/\s+/g, " ").trim() || `${s.grams} g`);
    const close = (x: { grams: number }) => Math.abs(x.grams - s.grams) <= 1;
    if (out.some((x) => close(x) && (x.name.toLowerCase() === name.toLowerCase() || /^1 serving$/i.test(name)))) continue;
    out.push({ name, grams: s.grams });
  }
  return out.slice(0, 10);
}

function portions(list: FdcPortion[] = []) {
  const out: { name: string; grams: number }[] = [];
  for (const p of list) {
    if (!(p.gramWeight > 0)) continue;
    let name = p.portionDescription;
    if (!name) {
      const unit = p.measureUnit?.name;
      const useful = unit && !["undetermined", "RACC"].includes(unit);
      name = [p.amount ?? 1, useful ? unit : null, p.modifier].filter(Boolean).join(" ");
    }
    if (!name || /not specified/i.test(name) || out.some((x) => x.name === name)) continue;
    out.push({ name, grams: round(p.gramWeight, 1) });
  }
  return out;
}

async function genericFoods() {
  const reports = await nhanesReports();
  const survey: { foodCode: string; fdcId: number; description: string; foodNutrients: FdcNutrient[]; foodPortions: FdcPortion[] }[] = (
    await zipJson(find(/^FoodData_Central_survey_food_json_.*\.zip$/))
  ).SurveyFoods;
  const out: Candidate[] = [];
  for (const f of survey) {
    const count = reports.get(Number(f.foodCode)) ?? 0;
    if (count < MIN_REPORTS) continue;
    const per100g = fdcNutrients(f.foodNutrients);
    if (!per100g) continue;
    out.push({
      id: `usda-fndds:${f.foodCode}`,
      name: usdaName(f.description),
      brand: null,
      aliases: [],
      barcodes: [],
      per100g,
      servings: portions(f.foodPortions),
      popularity: count,
      sources: ["usda-fndds"],
    });
  }
  out.sort((a, b) => b.popularity - a.popularity);

  // Foundation foods have no popularity of their own; they go after the
  // reported foods, unless one already says the same thing.
  const foundation: { fdcId: number; description: string; foodNutrients: FdcNutrient[]; foodPortions: FdcPortion[] }[] = (
    await zipJson(find(/^FoodData_Central_foundation_food_json_.*\.zip$/))
  ).FoundationFoods;
  const keys = new Map(out.map((c) => [nameKey(c.name, null).join(" "), c]));
  let merged = 0;
  for (const f of foundation) {
    const per100g = fdcNutrients(f.foodNutrients);
    if (!per100g) continue;
    const name = usdaName(f.description);
    const same = keys.get(nameKey(name, null).join(" "));
    if (same && closeKcal(same.per100g.kcal, per100g.kcal)) {
      same.sources.push("usda-foundation");
      merged++;
      continue;
    }
    out.push({
      id: `usda-foundation:${f.fdcId}`,
      name,
      brand: null,
      aliases: [],
      barcodes: [],
      per100g,
      servings: portions(f.foodPortions),
      popularity: 0,
      sources: ["usda-foundation"],
    });
  }
  return { foods: out, stats: { fndds: survey.length, nhanesFoods: reports.size, foundation: foundation.length, foundationMerged: merged } };
}

// ---- Packaged foods ------------------------------------------------------

const num = (s: string | undefined) => (s === undefined || s === "" ? undefined : Number(s));

/**
 * Popularity in COUNTRY from tags like "top-1000-us-scans-2024": points for
 * each year's tier (4 for the top 100, down to 1 for the top 100,000), with
 * total unique scans as a tie-break. Zero unless COUNTRY is where the product
 * is scanned most in some year.
 */
function countryPopularity(tags: string, scans: number) {
  const list = tags.split(",");
  if (!list.some((t) => t.startsWith(`top-country-${COUNTRY}-scans-`))) return 0;
  let points = 0;
  for (const t of list) {
    const m = t.match(new RegExp(`^top-(\\d+)-${COUNTRY}-scans-\\d{4}$`));
    if (m) points += 1 + Math.log10(100_000 / Number(m[1]));
  }
  return points + Math.min(scans, 99_999) / 100_000;
}

async function offProducts() {
  const input = createReadStream(find(/^en\.openfoodfacts\.org\.products\.csv\.gz$/)).pipe(createGunzip());
  let header: string[] | null = null;
  let col: Record<string, number> = {};
  const out: Candidate[] = [];
  let rows = 0;
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    const cells = line.split("\t");
    if (!header) {
      header = cells;
      col = Object.fromEntries(header.map((h, i) => [h, i]));
      continue;
    }
    rows++;
    const get = (name: string) => cells[col[name]!];
    const popularity = countryPopularity(get("popularity_tags") ?? "", num(get("unique_scans_n")) ?? 0);
    if (!popularity) continue;
    const name = (get("product_name") ?? "").trim();
    const code = gtin(get("code") ?? "");
    if (!name || !code) continue;
    const per100g: Partial<Nutrients> = {
      kcal: num(get("energy-kcal_100g")),
      protein: num(get("proteins_100g")),
      carbs: num(get("carbohydrates_100g")),
      fat: num(get("fat_100g")),
    };
    // Alcohol is % by volume here; ethanol is 0.789 g per ml.
    const abv = num(get("alcohol_100g"));
    if (!sane(per100g, abv !== undefined && abv > 0 && abv <= 100 ? abv * 0.789 : 0)) continue;
    const extra = { fiber: "fiber_100g", sugar: "sugars_100g", saturatedFat: "saturated-fat_100g" } as const;
    for (const [k, c] of Object.entries(extra)) {
      const v = num(get(c));
      if (v !== undefined && v >= 0 && v <= 100) per100g[k as keyof typeof extra] = round(v);
    }
    const sodium = num(get("sodium_100g"));
    if (sodium !== undefined && sodium >= 0 && sodium <= 100) per100g.sodium = round(sodium * 1000, 1);
    for (const k of ["kcal", "protein", "carbs", "fat"] as const) per100g[k] = round(per100g[k]!, k === "kcal" ? 1 : 2);
    const servingGrams = num(get("serving_quantity"));
    const servingName = (get("serving_size") ?? "").trim();
    const brand = (get("brands") ?? "").split(",")[0]!.trim() || null;
    out.push({
      id: `open-food-facts:${code}`,
      name: tidy(name),
      brand: brand && tidy(brand),
      aliases: [],
      barcodes: [code],
      per100g,
      servings: servingGrams && servingGrams > 0 && servingGrams < 5000 ? [{ name: servingName || "1 serving", grams: round(servingGrams, 1) }] : [],
      popularity,
      sources: ["open-food-facts"],
    });
  }
  out.sort((a, b) => b.popularity - a.popularity);
  return { foods: out, rows };
}

/**
 * Folds products that are the same food: same brand, close calories, and the
 * same words in any order (allowing typos). The most popular one keeps its
 * name and values; popularity adds up and barcodes are kept.
 */
function dedupe(foods: Candidate[]) {
  // Matching brands share their first four letters, so only those are compared.
  const buckets = new Map<string, { brand: string; key: string[]; food: Candidate }[]>();
  const kept: Candidate[] = [];
  const merges: [string, string][] = [];
  for (const food of foods) {
    const brand = brandKey(food.brand);
    const key = nameKey(food.name, food.brand);
    const groups = buckets.get(brand.slice(0, 4)) ?? [];
    buckets.set(brand.slice(0, 4), groups);
    const same = groups.find(
      (g) => sameBrand(g.brand, brand) && closeKcal(g.food.per100g.kcal, food.per100g.kcal) && sameName(g.key, key),
    );
    if (same) {
      same.food.popularity += food.popularity;
      for (const b of food.barcodes) if (!same.food.barcodes.includes(b)) same.food.barcodes.push(b);
      for (const s of food.servings) if (!same.food.servings.some((x) => x.name === s.name)) same.food.servings.push(s);
      const known = [same.food.name, ...same.food.aliases].map((n) => n.toLowerCase());
      if (!known.includes(food.name.toLowerCase())) same.food.aliases.push(food.name);
      merges.push([`${same.food.name} (${same.food.brand})`, `${food.name} (${food.brand})`]);
      continue;
    }
    groups.push({ brand, key, food });
    kept.push(food);
  }
  kept.sort((a, b) => b.popularity - a.popularity);
  return { kept, merges };
}

/** USDA branded values replace Open Food Facts ones where the barcodes match. */
async function applyUsdaBranded(foods: Candidate[]) {
  const byCode = new Map<string, Candidate>();
  for (const f of foods) for (const b of f.barcodes) byCode.set(b, f);
  const done = new Set<Candidate>();
  for await (const raw of zipLines(find(/^FoodData_Central_branded_food_json_.*\.zip$/))) {
    const m = raw.match(/"gtinUpc":"(\d+)"/);
    if (!m) continue;
    const code = gtin(m[1]!);
    const food = code && byCode.get(code);
    if (!food || done.has(food)) continue;
    const f = JSON.parse(raw.replace(/,\s*$/, ""));
    const per100g = fdcNutrients(f.foodNutrients);
    if (!per100g || !closeKcal(per100g.kcal, food.per100g.kcal)) continue;
    done.add(food);
    food.per100g = per100g;
    food.id = `usda-branded:${f.fdcId}`;
    food.sources.unshift("usda-branded");
    if (f.servingSize > 0 && f.servingSizeUnit?.toLowerCase() === "g") {
      const name = f.householdServingFullText || `${f.servingSize} g`;
      food.servings = [{ name, grams: round(f.servingSize, 1) }, ...food.servings.filter((s) => s.name !== name)];
    }
  }
  return done.size;
}

// ---- Build ---------------------------------------------------------------

const generic = await genericFoods();
console.log("USDA:", generic.stats, "generic candidates", generic.foods.length);

const off = await offProducts();
console.log(`Open Food Facts: ${off.rows} rows, ${off.foods.length} usable products scanned most in ${COUNTRY}`);
// Dedupe more than the quota needs, since merging shrinks the list.
const { kept: packagedAll, merges } = dedupe(off.foods.slice(0, TOTAL * 3));
console.log(`Merged ${off.foods.slice(0, TOTAL * 3).length - packagedAll.length} duplicate products`);

const genericCount = Math.min(generic.foods.length, Math.round(TOTAL * 0.35));
const packaged = packagedAll.slice(0, TOTAL - genericCount);
const fromUsda = await applyUsdaBranded(packaged);
console.log(`USDA branded values used for ${fromUsda} of ${packaged.length} packaged foods`);

// Interleave by rank within each list, so neither list buries the other.
const lists = [generic.foods.slice(0, genericCount), packaged];
const ranked = lists
  .flatMap((list) => list.map((food, i) => ({ food, at: i / list.length })))
  .sort((a, b) => a.at - b.at)
  .map(({ food: { popularity: _p, ...food } }, i): SeedFood => ({ ...food, servings: tidyServings(food.servings), rank: i + 1 }));

const target = path.join(import.meta.dirname, "../seed/foods.json");
await writeFile(target, `${JSON.stringify(ranked)}\n`);
await writeFile(path.join(folder, "merges.txt"), merges.map(([a, b]) => `${a}  <=  ${b}`).join("\n"));
console.log(`Wrote ${ranked.length} foods to ${target}; merges listed in ${path.join(folder, "merges.txt")}`);
