export type UnitSystem = "metric" | "imperial";

const LB_PER_KG = 2.204_622_621_8;
const MI_PER_KM = 0.621_371_192;

/** Round to at most `places` decimals and drop trailing zeros. */
const trim = (n: number, places: number) => String(Number(n.toFixed(places)));

export const weightUnit = (u: UnitSystem) => (u === "imperial" ? "lb" : "kg");
export const distanceUnit = (u: UnitSystem) => (u === "imperial" ? "mi" : "km");

/** Display units per stored unit, for rounding chart ticks in the units people see. */
export const weightScale = (u: UnitSystem) => (u === "imperial" ? LB_PER_KG : 1);
export const distanceScale = (u: UnitSystem) => (u === "imperial" ? MI_PER_KM : 1) / 1000;

export const formatWeight = (kg: number, u: UnitSystem) =>
  trim(u === "imperial" ? kg * LB_PER_KG : kg, 2);

/** Kilograms from a weight typed in the user's unit; storage keeps 3 decimals. */
export const toKg = (value: number, u: UnitSystem) =>
  Number((u === "imperial" ? value / LB_PER_KG : value).toFixed(3));

export const formatDistance = (m: number, u: UnitSystem) =>
  trim((m / 1000) * (u === "imperial" ? MI_PER_KM : 1), 3);

export const toMetres = (value: number, u: UnitSystem) =>
  Number(((u === "imperial" ? value / MI_PER_KM : value) * 1000).toFixed(2));

/** 90 → "1:30". */
export const formatDuration = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

/** Unit words people type: 1h, 2 min, 30s, 1m 30s, 1.5 min. */
const UNIT_DURATION =
  /^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:ins?|inutes?)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ecs?|econds?)?)?$/;

/**
 * Seconds from "90", "1:30", "1:02:30", or with units ("30s", "2m", "1m 30s",
 * "1.5 min", "1h"). Undefined if it does not parse.
 */
export const parseDuration = (text: string) => {
  const t = text.trim().toLowerCase();
  if (!t) return undefined;
  // Phone number pads have no colon, so "1.30" or "1,30" means 1:30. Two digits after
  // each dot, so "1.5" reads as a mistake rather than 1:05.
  const colons = /^\d+([.,]\d\d){1,2}$/.test(t) ? t.replace(/[.,]/g, ":") : t;
  const parts = colons.split(":");
  if (parts.length <= 3 && parts.every((p) => /^\d+$/.test(p))) {
    return parts.reduce((total, p) => total * 60 + Number(p), 0);
  }
  const m = UNIT_DURATION.exec(t);
  if (!m || (!m[1] && !m[2] && !m[3])) return undefined;
  return Math.round(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0));
};

/** Times offered beside a time field; typing anything else still works. */
export const DURATION_SUGGESTIONS = [15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 600, 900, 1200, 1800, 2700, 3600];

/** Unit for weighing food, its own setting beside the unit system. */
export type FoodUnit = "g" | "oz";

const foodUnitKg = (u: FoodUnit) => (u === "oz" ? 0.028_349_523_125 : 0.001);

/** Kilograms from a food weight in grams or ounces. */
export const foodToKg = (value: number, u: FoodUnit) => value * foodUnitKg(u);
/** A food weight in grams or ounces, as a bare number. */
export const formatFood = (kg: number, u: FoodUnit, places = 1) => trim(kg / foodUnitKg(u), places);

const M_PER_IN = 0.0254;

/** Tape measurements: centimetres or inches. */
export const sizeUnit = (u: UnitSystem) => (u === "imperial" ? "in" : "cm");

export const formatSize = (m: number, u: UnitSystem) => trim(u === "imperial" ? m / M_PER_IN : m * 100, 1);

export const sizeScale = (u: UnitSystem) => (u === "imperial" ? 1 / M_PER_IN : 100);

/** Metres from a tape measurement typed in the user's unit. */
export const sizeToMetres = (value: number, u: UnitSystem) =>
  Number((u === "imperial" ? value * M_PER_IN : value / 100).toFixed(4));

/** Height in the user's units: centimetres, or feet and inches. */
export const heightParts = (m: number, u: UnitSystem) => {
  if (u === "metric") return { cm: String(Math.round(m * 100)), ft: "", inch: "" };
  const total = Math.round(m / M_PER_IN);
  return { cm: "", ft: String(Math.floor(total / 12)), inch: String(total % 12) };
};

/** Metres from typed height fields; undefined if they do not parse, null if empty. */
export const parseHeight = (p: { cm: string; ft: string; inch: string }, u: UnitSystem) => {
  if (u === "metric") {
    if (!p.cm.trim()) return null;
    const cm = Number(p.cm);
    return Number.isFinite(cm) && cm > 0 ? Number((cm / 100).toFixed(3)) : undefined;
  }
  if (!p.ft.trim() && !p.inch.trim()) return null;
  const ft = Number(p.ft || 0);
  const inch = Number(p.inch || 0);
  if (!Number.isFinite(ft) || !Number.isFinite(inch) || ft < 0 || inch < 0) return undefined;
  return Number(((ft * 12 + inch) * M_PER_IN).toFixed(3));
};

const L_PER_FL_OZ = 0.029_573_53;

export const waterUnit = (u: UnitSystem) => (u === "imperial" ? "oz" : "L");
/** Litres in the user's unit: "1.25" L or "42" fl oz. */
export const formatWater = (l: number, u: UnitSystem) => (u === "imperial" ? trim(l / L_PER_FL_OZ, 0) : trim(l, 2));
/** Litres from water typed in the user's unit. */
export const toLitres = (value: number, u: UnitSystem) =>
  Number((u === "imperial" ? value * L_PER_FL_OZ : value).toFixed(3));
/** One glass and one bottle, in litres. */
export const waterServings = (u: UnitSystem) =>
  u === "imperial"
    ? [
        { label: "8 oz", litres: toLitres(8, u) },
        { label: "16 oz", litres: toLitres(16, u) },
      ]
    : [
        { label: "250 ml", litres: 0.25 },
        { label: "500 ml", litres: 0.5 },
      ];
