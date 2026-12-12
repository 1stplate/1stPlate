import { dailyScore } from "./_daily-score";

/** Daily stress check-ins, 1 (very low) to 5 (very high), keyed "stress:<YYYY-MM-DD>". */
const stress = dailyScore({ metric: "stress", prefix: "stress:", min: 1, max: 5 });

export const stressRoutes = stress.routes;
/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const stressInput = stress.input;
