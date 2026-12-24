/** What a client can let a coach see. Training is on to start with; the rest is off. */
export const SHARES = [
  { id: "training", label: "Training", note: "Workouts and programs. Lets them add workouts and programs too." },
  { id: "body", label: "Weight and body", note: "Weight, measurements, VO2 max and heart rate." },
  { id: "sleep", label: "Sleep", note: "Nights and scores." },
  { id: "food", label: "Food", note: "Daily calories and macros." },
  { id: "mood", label: "Mood and stress", note: "Daily scores, not your notes." },
  { id: "photos", label: "Progress photos", note: "All of them." },
] as const;

export type ShareId = (typeof SHARES)[number]["id"];
export type Shares = Record<ShareId, boolean>;
export const DEFAULT_SHARES: Shares = { training: true, body: false, sleep: false, food: false, mood: false, photos: false };

export const INVITE_DAYS = 7;
/** Holds an invite while someone signs in or signs up. */
export const PENDING_INVITE_KEY = "1stplate:pending-invite";
