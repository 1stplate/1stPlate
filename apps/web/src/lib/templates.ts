import { useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import { dayKey } from "@/lib/schedule";

export type TemplateLibrary = InferResponseType<typeof api.templates.$get, 200>;
export type TemplateSummary = TemplateLibrary["templates"][number];
export type TemplateDetail = InferResponseType<(typeof api.templates)[":id"]["$get"], 200>;

export const templatesKey = ["templates"] as const;
/** Where template pages live. */
export const TEMPLATES_PATH = "/fitness/templates";

/** Folders and templates, in the user's order. */
export function useTemplates() {
  return useQuery({
    queryKey: templatesKey,
    queryFn: async () => (await ok(api.templates.$get())).json(),
  });
}

/** One template, or null when the id is unknown or malformed. */
export function useTemplate(id: string) {
  return useQuery({
    queryKey: [...templatesKey, id],
    queryFn: async () => {
      const res = await api.templates[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });
}

/**
 * "Today", "Yesterday", "6 days ago", "3 weeks ago"... Counts calendar days
 * in `timeZone`, so last night's workout is "Yesterday" the next morning.
 */
export function agoLabel(iso: string, timeZone: string, now = Date.now()) {
  const day = (t: number) => Date.parse(dayKey(new Date(t), timeZone));
  const days = Math.round((day(now) - day(Date.parse(iso))) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}
