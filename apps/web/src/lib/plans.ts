/**
 * Plans and what each one allows. Shared by the server (which enforces) and
 * the UI (which explains), so it must stay free of server-only imports.
 *
 * The basics are free on every plan and always will be: logging, history,
 * trends, goals, the API and export. Limits exist only for things that cost
 * money to run on the hosted instance (and AI coach connections, a paid
 * feature there), and they apply only there (see
 * `server/plans.ts`). On the desktop app and self-hosted servers nothing here
 * limits anything.
 */
export const TIERS = ["free", "pro", "athlete"] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_NAMES: Record<Tier, string> = { free: "Free", pro: "Pro", athlete: "Athlete" };

export type Limits = {
  /** Progress photos a day, counted per calendar day in the user's time zone. Null: no limit. */
  progressPhotosPerDay: number | null;
  /** Overall strength score and levels for your age. */
  strengthInsights: boolean;
  /** Connecting AI coaches through the MCP server. */
  mcp: boolean;
};

export const LIMITS: Record<Tier, Limits> = {
  free: { progressPhotosPerDay: 2, strengthInsights: false, mcp: false },
  pro: { progressPhotosPerDay: 10, strengthInsights: true, mcp: true },
  athlete: { progressPhotosPerDay: null, strengthInsights: true, mcp: true },
};

/** What applies where plans are not enforced (desktop, self-hosted): everything, unlimited. */
export const NO_LIMITS: Limits = { progressPhotosPerDay: null, strengthInsights: true, mcp: true };

/** Longest a licence key may run, in days. Keys can't be revoked offline, so they expire instead. */
export const MAX_KEY_DAYS = 366;
