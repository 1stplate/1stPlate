import { fromHevy, fromStrong } from "./convert.ts";
import { parse } from "./parse.ts";
import type { Document, Options } from "./types.ts";

export { fromHevy, fromStrong, parseLocal } from "./convert.ts";
export { parseCsv } from "./csv.ts";
export { FORMAT, MAX_EXERCISES, MAX_SETS, parse } from "./parse.ts";
export { stringify } from "./stringify.ts";
export { isTimeZone } from "./time.ts";
export type * from "./types.ts";

export type Format = "fitness-md" | "strong" | "hevy";

/** Which format a file is in, from its first lines. Null when it is none of them. */
export function detect(text: string): Format | null {
  const head = text.replace(/^﻿/, "").trimStart();
  if (head.startsWith("---") || head.startsWith("#")) return "fitness-md";
  const header = head.slice(0, head.search(/\r?\n|$/)).toLowerCase();
  if (header.includes("exercise_title")) return "hevy";
  if (header.includes("exercise name") && header.includes("set order")) return "strong";
  return null;
}

/** Reads any supported file. `format` overrides detection. */
export function read(text: string, options: Options & { format?: Format } = {}): { format: Format | null; doc: Document } {
  const format = options.format ?? detect(text);
  if (format === "strong") return { format, doc: fromStrong(text, options) };
  if (format === "hevy") return { format, doc: fromHevy(text, options) };
  if (format === "fitness-md") return { format, doc: parse(text, options) };
  return {
    format: null,
    doc: {
      source: null,
      workouts: [],
      templates: [],
      measurements: [],
      problems: [{ line: 1, level: "error", message: "This isn't a fitness.md file or a Strong or Hevy export." }],
    },
  };
}
