export type UnitSystem = "metric" | "imperial";

const LB_PER_KG = 2.204_622_621_8;
const MI_PER_KM = 0.621_371_192;

/** Round to at most `places` decimals and drop trailing zeros. */
const trim = (n: number, places: number) => String(Number(n.toFixed(places)));

export const weightUnit = (u: UnitSystem) => (u === "imperial" ? "lb" : "kg");
export const distanceUnit = (u: UnitSystem) => (u === "imperial" ? "mi" : "km");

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

/** "90", "1:30" or "1:02:30" → seconds. Undefined if it does not parse. */
export const parseDuration = (text: string) => {
  const parts = text.trim().split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return undefined;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
};
