import { hc } from "hono/client";
import type { Api } from "@/server/api";

/** Typed client for /api/v1. Browser only. */
export const api = hc<Api>(globalThis.location?.origin ?? "http://localhost").api.v1;

/** Await a response and narrow it to the success case, throwing on any non-2xx status. */
export async function ok<T extends { ok: boolean; status: number }>(
  pending: Promise<T>,
): Promise<Extract<T, { ok: true }>> {
  const res = await pending;
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res as Extract<T, { ok: true }>;
}
