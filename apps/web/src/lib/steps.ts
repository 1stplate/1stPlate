export const MAX_STEPS = 50;
export const MAX_STEP_LENGTH = 500;

/** Steps typed or pasted one per line, without blank lines, numbers ("1.", "2)") or bullets. */
export const parseSteps = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d{1,2}[.)]|[-*•])\s+/, "").trim())
    .filter(Boolean);
