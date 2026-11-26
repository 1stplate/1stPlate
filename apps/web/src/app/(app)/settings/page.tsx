"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button, ErrorText, Field, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

type ProfilePatch = { unitSystem?: "metric" | "imperial"; timezone?: string };

export default function SettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await ok(api.me.$get())).json(),
  });
  const profile = useQuery({
    queryKey: ["profile"],
    queryFn: async () => (await ok(api.profile.$get())).json(),
  });
  const save = useMutation({
    mutationFn: async (json: ProfilePatch) => (await ok(api.profile.$patch({ json }))).json(),
    onSuccess: (data) => queryClient.setQueryData(["profile"], data),
  });

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    router.push("/sign-in");
  }

  return (
    <div className="flex max-w-md flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">Preferences</h2>
        {profile.isPending && <p className="text-sm text-zinc-500">Loading…</p>}
        <ErrorText>{profile.isError && "Could not load your settings."}</ErrorText>
        {profile.data && (
          <>
            <Field label="Units">
              <Select
                value={profile.data.unitSystem}
                disabled={save.isPending}
                onChange={(e) =>
                  save.mutate({ unitSystem: e.target.value as ProfilePatch["unitSystem"] })
                }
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
                {[...new Set(["UTC", profile.data.timezone, ...Intl.supportedValuesOf("timeZone")])].map(
                  (tz) => (
                    <option key={tz} value={tz}>
                      {tz.replaceAll("_", " ")}
                    </option>
                  ),
                )}
              </Select>
            </Field>
            <ErrorText>{save.isError && "Could not save. Try again."}</ErrorText>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Account</h2>
        {me.data && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {me.data.name} · {me.data.email}
          </p>
        )}
        <div>
          <Button variant="secondary" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </section>
    </div>
  );
}
