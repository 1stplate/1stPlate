"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button, ErrorText, Field, PageHeader, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { useProfile } from "@/lib/profile";
import { applyTheme, type Theme, THEMES } from "@/lib/theme";

type ProfilePatch = { unitSystem?: "metric" | "imperial"; timezone?: string; theme?: Theme };

export default function ProfilePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await ok(api.me.$get())).json(),
  });
  const profile = useProfile();
  const save = useMutation({
    mutationFn: async (json: ProfilePatch) => (await ok(api.profile.$patch({ json }))).json(),
    // Show a new finish straight away; put the old one back if the save fails.
    onMutate: (json) => {
      const previous = profile.data?.theme;
      if (json.theme) applyTheme(json.theme);
      return { previous };
    },
    onError: (_err, json, context) => {
      if (json.theme && context?.previous) applyTheme(context.previous);
    },
    onSuccess: (data) => queryClient.setQueryData(["profile"], data),
  });

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    router.push("/sign-in");
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Profile" eyebrow={me.data?.email} />

      {profile.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{profile.isError && "Could not load your settings."}</ErrorText>

      {profile.data && (
        <>
          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="label">Appearance</h2>
              <p className="text-sm text-muted">Light or dark follows your device. Pick the finish.</p>
            </div>
            <div role="radiogroup" aria-label="Finish" className="grid gap-3 sm:grid-cols-3">
              {THEMES.map((t) => {
                const selected = profile.data.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-theme={t.id}
                    disabled={save.isPending}
                    onClick={() => save.mutate({ theme: t.id })}
                    className={`flex flex-col gap-3 rounded-xl border bg-background p-3 text-left text-foreground ${
                      selected ? "border-accent ring-1 ring-accent" : "border-line hover:border-muted"
                    }`}
                  >
                    <span className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-2.5">
                      <span className="flex items-center justify-between">
                        <span className="h-1.5 w-10 rounded-full bg-foreground/80" />
                        <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[0.5625rem] text-accent">PR</span>
                      </span>
                      <span className="h-1.5 w-16 rounded-full bg-muted/60" />
                      <span className="mt-1 h-5 w-14 rounded-md bg-accent" />
                    </span>
                    <span className="flex flex-col gap-0.5 px-0.5">
                      <span className="text-sm font-semibold">{t.name}</span>
                      <span className="text-xs text-muted">{t.blurb}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="flex max-w-md flex-col gap-4">
            <h2 className="label">Preferences</h2>
            <Field label="Units">
              <Select
                value={profile.data.unitSystem}
                disabled={save.isPending}
                onChange={(e) => save.mutate({ unitSystem: e.target.value as ProfilePatch["unitSystem"] })}
              >
                <option value="metric">Metric (kg, km)</option>
                <option value="imperial">Imperial (lb, mi)</option>
              </Select>
            </Field>
            <Field label="Time zone">
              <Select
                value={profile.data.timezone}
                disabled={save.isPending}
                onChange={(e) => save.mutate({ timezone: e.target.value })}
              >
                {[...new Set(["UTC", profile.data.timezone, ...Intl.supportedValuesOf("timeZone")])].map((tz) => (
                  <option key={tz} value={tz}>
                    {tz.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            </Field>
          </section>
          <ErrorText>{save.isError && "Could not save. Try again."}</ErrorText>
        </>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="label">Account</h2>
        {me.data && <p className="text-sm text-muted">{me.data.name}</p>}
        <div>
          <Button variant="secondary" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </section>
    </div>
  );
}
