import { dailyScore } from "./_daily-score";

/** Daily mood check-ins, -2 (awful) to 2 (great), keyed "day:<YYYY-MM-DD>". */
const mood = dailyScore({ metric: "mood", prefix: "day:", min: -2, max: 2 });

export const writeMood = mood.write;
export const clearMood = mood.clear;
export const moodOn = mood.on;
export const moodRoutes = mood.routes;
/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const moodInput = mood.input;
