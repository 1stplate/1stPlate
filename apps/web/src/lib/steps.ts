export const MAX_STEPS = 50;
export const MAX_STEP_LENGTH = 500;

/** A line without its leading number ("1.", "2)") or bullet. */
const clean = (line: string) => line.replace(/^\s*(?:\d{1,2}[.)]|[-*•])\s+/, "").trimStart();

/** Steps written one per line, without blank lines, numbers or bullets. */
export const parseSteps = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => clean(line).trim())
    .filter(Boolean);

/**
 * One step's text split at its line breaks. A single break (Enter) keeps both
 * sides, even blank, so there's a new step to type in; a pasted list drops blank lines.
 */
export function splitStep(text: string) {
  const lines = text.split(/\r?\n/);
  if (lines.length === 1) return lines;
  const cleaned = lines.map(clean);
  if (lines.length === 2) return cleaned;
  const filled = cleaned.filter((line) => line.trim());
  return filled.length > 0 ? filled : [""];
}
