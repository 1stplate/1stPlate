/**
 * Blood test markers. A result is a `measurement` with the metric
 * `blood:<key>`, stored in the marker's first unit (SI where there is one).
 * Other units convert as `stored = value * factor + offset`. Custom markers
 * use `blood:custom:<id>` and keep the value as entered.
 *
 * Ranges are general adult reference ranges, in the stored unit, for when the
 * lab's own range isn't entered. Either end may be open. They are a rough
 * guide, not medical advice.
 */

export type BloodUnit = { name: string; factor: number; offset?: number };
type Range = readonly [low: number | null, high: number | null];
type Marker = {
  label: string;
  group: BloodGroup;
  /** First is the stored unit (factor 1). */
  units: readonly BloodUnit[];
  /** The unit shown to people using imperial units, when it differs. */
  us?: string;
  range: Range | { female: Range; male: Range };
  /** Highest believable value in the stored unit: catches typos. */
  max: number;
};

export const BLOOD_GROUPS = {
  lipids: "Lipids",
  glucose: "Blood sugar",
  vitamins: "Vitamins and iron",
  thyroid: "Thyroid",
  hormones: "Hormones",
  inflammation: "Inflammation",
  liver: "Liver",
  kidney: "Kidney",
  blood: "Blood count",
  electrolytes: "Electrolytes",
  custom: "Your markers",
} as const;
export type BloodGroup = keyof typeof BLOOD_GROUPS;

const u = (name: string, factor = 1, offset?: number): BloodUnit => ({ name, factor, ...(offset !== undefined && { offset }) });
const mgdlChol = u("mg/dL", 0.02586);

export const MARKERS = {
  total_cholesterol: { label: "Total cholesterol", group: "lipids", units: [u("mmol/L"), mgdlChol], us: "mg/dL", range: [null, 5.18], max: 50 },
  ldl: { label: "LDL", group: "lipids", units: [u("mmol/L"), mgdlChol], us: "mg/dL", range: [null, 2.59], max: 50 },
  hdl: { label: "HDL", group: "lipids", units: [u("mmol/L"), mgdlChol], us: "mg/dL", range: [1.04, null], max: 20 },
  triglycerides: { label: "Triglycerides", group: "lipids", units: [u("mmol/L"), u("mg/dL", 0.01129)], us: "mg/dL", range: [null, 1.69], max: 100 },
  apob: { label: "ApoB", group: "lipids", units: [u("g/L"), u("mg/dL", 0.01)], us: "mg/dL", range: [null, 0.9], max: 10 },
  glucose: { label: "Fasting glucose", group: "glucose", units: [u("mmol/L"), u("mg/dL", 0.05551)], us: "mg/dL", range: [3.9, 5.6], max: 60 },
  a1c: { label: "A1C", group: "glucose", units: [u("%"), u("mmol/mol", 1 / 10.929, 2.15)], range: [4, 5.6], max: 25 },
  insulin: { label: "Fasting insulin", group: "glucose", units: [u("pmol/L"), u("µIU/mL", 6)], us: "µIU/mL", range: [12, 150], max: 10000 },
  vitamin_d: { label: "Vitamin D (25-OH)", group: "vitamins", units: [u("nmol/L"), u("ng/mL", 2.496)], us: "ng/mL", range: [75, 250], max: 1000 },
  b12: { label: "Vitamin B12", group: "vitamins", units: [u("pmol/L"), u("pg/mL", 0.7378)], us: "pg/mL", range: [148, 664], max: 20000 },
  ferritin: { label: "Ferritin", group: "vitamins", units: [u("µg/L"), u("ng/mL")], us: "ng/mL", range: { female: [15, 150], male: [30, 400] }, max: 50000 },
  iron: { label: "Iron", group: "vitamins", units: [u("µmol/L"), u("µg/dL", 0.1791)], us: "µg/dL", range: [10.7, 30.4], max: 200 },
  tsh: { label: "TSH", group: "thyroid", units: [u("mIU/L"), u("µIU/mL")], range: [0.4, 4], max: 500 },
  free_t4: { label: "Free T4", group: "thyroid", units: [u("pmol/L"), u("ng/dL", 12.87)], us: "ng/dL", range: [12, 22], max: 200 },
  testosterone: {
    label: "Testosterone",
    group: "hormones",
    units: [u("nmol/L"), u("ng/dL", 0.03467)],
    us: "ng/dL",
    range: { female: [0.5, 2.4], male: [9.2, 31.8] },
    max: 500,
  },
  free_testosterone: {
    label: "Free testosterone",
    group: "hormones",
    units: [u("pmol/L"), u("pg/mL", 3.467)],
    us: "pg/mL",
    range: { female: [3.5, 29.5], male: [173, 728] },
    max: 20000,
  },
  estradiol: { label: "Estradiol", group: "hormones", units: [u("pmol/L"), u("pg/mL", 3.671)], us: "pg/mL", range: { female: [null, null], male: [37, 147] }, max: 50000 },
  shbg: { label: "SHBG", group: "hormones", units: [u("nmol/L")], range: { female: [18, 144], male: [10, 57] }, max: 1000 },
  hs_crp: { label: "hs-CRP", group: "inflammation", units: [u("mg/L"), u("mg/dL", 10)], range: [null, 3], max: 1000 },
  alt: { label: "ALT", group: "liver", units: [u("U/L")], range: [7, 56], max: 20000 },
  ast: { label: "AST", group: "liver", units: [u("U/L")], range: [10, 40], max: 20000 },
  creatinine: {
    label: "Creatinine",
    group: "kidney",
    units: [u("µmol/L"), u("mg/dL", 88.42)],
    us: "mg/dL",
    range: { female: [53, 97], male: [62, 115] },
    max: 5000,
  },
  egfr: { label: "eGFR", group: "kidney", units: [u("mL/min/1.73m²")], range: [60, null], max: 300 },
  hemoglobin: { label: "Hemoglobin", group: "blood", units: [u("g/L"), u("g/dL", 10)], us: "g/dL", range: { female: [120, 155], male: [135, 175] }, max: 300 },
  hematocrit: { label: "Hematocrit", group: "blood", units: [u("%"), u("L/L", 100)], range: { female: [36, 44], male: [41, 50] }, max: 100 },
  wbc: { label: "White blood cells", group: "blood", units: [u("10⁹/L"), u("10³/µL")], range: [4.5, 11], max: 500 },
  platelets: { label: "Platelets", group: "blood", units: [u("10⁹/L"), u("10³/µL")], range: [150, 400], max: 3000 },
  sodium: { label: "Sodium", group: "electrolytes", units: [u("mmol/L"), u("mEq/L")], range: [135, 145], max: 250 },
  potassium: { label: "Potassium", group: "electrolytes", units: [u("mmol/L"), u("mEq/L")], range: [3.5, 5], max: 20 },
} as const satisfies Record<string, Marker>;

export type MarkerKey = keyof typeof MARKERS;
export const MARKER_KEYS = Object.keys(MARKERS) as [MarkerKey, ...MarkerKey[]];

/** Quick-add sets for the draw form: the markers a common panel reports. */
export const PANELS: { label: string; markers: MarkerKey[] }[] = [
  { label: "Lipid panel", markers: ["total_cholesterol", "ldl", "hdl", "triglycerides"] },
  { label: "Blood sugar", markers: ["glucose", "a1c"] },
  { label: "Thyroid", markers: ["tsh", "free_t4"] },
  { label: "Blood count", markers: ["hemoglobin", "hematocrit", "wbc", "platelets"] },
];

export const BLOOD_PREFIX = "blood:";
const CUSTOM_PREFIX = "blood:custom:";

export const metricOf = (marker: MarkerKey) => `${BLOOD_PREFIX}${marker}`;
export const customMetric = (id: string) => `${CUSTOM_PREFIX}${id}`;
export const isBloodMetric = (metric: string | null | undefined): metric is `blood:${string}` => !!metric?.startsWith(BLOOD_PREFIX);

/** "blood:ldl" → { key: "ldl" }; "blood:custom:<id>" → { customId }; anything else → null. */
export function parseBloodMetric(metric: string): { key: MarkerKey } | { customId: string } | null {
  if (metric.startsWith(CUSTOM_PREFIX)) return { customId: metric.slice(CUSTOM_PREFIX.length) };
  const key = metric.slice(BLOOD_PREFIX.length);
  return metric.startsWith(BLOOD_PREFIX) && key in MARKERS ? { key: key as MarkerKey } : null;
}

export type Sex = "female" | "male";

/**
 * Everything needed to show and convert one marker, built-in or custom, in a
 * plain shape the API can return.
 */
export type MarkerInfo = {
  metric: string;
  label: string;
  group: BloodGroup;
  units: BloodUnit[];
  /** The stored unit. */
  unit: string;
  /** The default range in the stored unit, for this person's sex where it matters. */
  range: [number | null, number | null];
  max: number;
};

export function markerInfo(key: MarkerKey, sex: Sex | null): MarkerInfo {
  const m: Marker = MARKERS[key];
  const r = "female" in m.range ? (sex ? m.range[sex] : ([null, null] as const)) : m.range;
  return { metric: metricOf(key), label: m.label, group: m.group, units: [...m.units], unit: m.units[0]!.name, range: [r[0], r[1]], max: m.max };
}

export function customInfo(c: { id: string; name: string; unit: string; low: number | null; high: number | null }): MarkerInfo {
  return { metric: customMetric(c.id), label: c.name, group: "custom", units: [u(c.unit)], unit: c.unit, range: [c.low, c.high], max: Number.MAX_SAFE_INTEGER };
}

/** The unit a marker is shown in: the US one for imperial users, else the stored one. */
export function displayUnit(m: MarkerInfo, system: "metric" | "imperial"): BloodUnit {
  const us = m.metric.startsWith(CUSTOM_PREFIX) ? undefined : (MARKERS[m.metric.slice(BLOOD_PREFIX.length) as MarkerKey] as Marker | undefined)?.us;
  return (system === "imperial" && us && m.units.find((x) => x.name === us)) || m.units[0]!;
}

export const toStored = (value: number, unit: BloodUnit) => value * unit.factor + (unit.offset ?? 0);
export const fromStored = (value: number, unit: BloodUnit) => (value - (unit.offset ?? 0)) / unit.factor;

/** Rounded for reading: whole numbers from 100 up, else three significant figures. */
export function roundBlood(value: number): number {
  return Math.abs(value) >= 100 ? Math.round(value) : Number(value.toPrecision(3));
}

/** "2.59 mmol/L", "100 mg/dL". */
export const formatBlood = (stored: number, unit: BloodUnit) => `${roundBlood(fromStored(stored, unit))} ${unit.name}`;

export type Flag = "low" | "normal" | "high";

/** Where a stored value sits in a range; null without a range. */
export function flagOf(value: number, range: readonly [number | null, number | null]): Flag | null {
  const [low, high] = range;
  if (low === null && high === null) return null;
  if (low !== null && value < low) return "low";
  if (high !== null && value > high) return "high";
  return "normal";
}

/**
 * "3.9–5.6", "< 100", "> 40" in `unit`; null without a range. Whole numbers
 * from 10 up, since the built-in ranges convert to odd decimals (40.2 mg/dL).
 */
export function formatRange(range: readonly [number | null, number | null], unit: BloodUnit): string | null {
  const round = (v: number) => (Math.abs(v) >= 10 ? Math.round(v) : roundBlood(v));
  const [low, high] = range.map((v) => (v === null ? null : round(fromStored(v, unit))));
  if (low !== null && high !== null) return `${low}–${high}`;
  if (high !== null) return `< ${high}`;
  if (low !== null) return `> ${low}`;
  return null;
}
