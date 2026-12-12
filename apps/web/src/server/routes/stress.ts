import { dailyScore } from "./_daily-score";

/** Daily stress check-ins, -2 (very low) to 2 (very high), keyed "stress:<YYYY-MM-DD>". */
const stress = dailyScore({ metric: "stress", prefix: "stress:", min: -2, max: 2 });

export const stressRoutes = stress.routes;
/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const stressInput = stress.input;
