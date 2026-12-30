/** What a client can let a coach see. Training is on to start with; the rest is off. */
export const SHARES = [
  { id: "training", label: "Training", note: "Workouts and programs. Lets them add workouts and programs too." },
  { id: "body", label: "Weight and body", note: "Weight, measurements, VO2 max and heart rate." },
  { id: "sleep", label: "Sleep", note: "Nights and scores." },
  { id: "food", label: "Food", note: "Daily calories and macros." },
  { id: "mood", label: "Mood and stress", note: "Daily scores, not your notes." },
  { id: "photos", label: "Progress photos", note: "All of them." },
] as const;

/** Lets the coach's AI read what is ticked too. */
export const AI_SHARE = { id: "ai", label: "Let their AI read this", note: "Sends it to the AI your coach picks. Never photos." } as const;

export type ShareId = (typeof SHARES)[number]["id"];
/** `ai`: the coach's AI may read what is shared too, except photos. Off until the client turns it on. */
export type Shares = Record<ShareId, boolean> & { ai?: boolean };
export const DEFAULT_SHARES: Required<Shares> = { training: true, body: false, sleep: false, food: false, mood: false, photos: false, ai: false };

export const INVITE_DAYS = 7;
/** Holds an invite while someone signs in or signs up. */
export const PENDING_INVITE_KEY = "1stplate:pending-invite";
