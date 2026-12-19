"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, DetailList, ErrorText, Field, Input, PageHeader, SectionHeading, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { devicePush, deviceLabel, pushKeys, pushSupport, rememberEndpoint, subscribe, unsubscribe } from "@/lib/push";

type Data = InferResponseType<typeof api.notifications.$get, 200>;
type Settings = Data["settings"];
const KEY = ["notifications"];

const LEADS = [0, 5, 10, 15, 30, 60];
const leadLabel = (n: number) => (n === 0 ? "At the routine's time" : n === 60 ? "1 hour before" : `${n} minutes before`);

/** Turn notifications on for this device and choose when they're sent. */
export default function NotificationsPage() {
  const data = useQuery({ queryKey: KEY, queryFn: async () => (await ok(api.notifications.$get())).json() });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Notifications" eyebrow={<Link href="/profile">Profile</Link>} />
      {data.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{data.isError && "Could not load your notification settings."}</ErrorText>
      {data.data &&
        (data.data.publicKey ? (
          <>
            <ThisDevice data={data.data} publicKey={data.data.publicKey} />
            <SettingsSection settings={data.data.settings} />
            <Devices data={data.data} />
          </>
        ) : (
          <p className="text-sm text-muted">Notifications aren&apos;t set up on this server.</p>
        ))}
    </div>
  );
}

function ThisDevice({ data, publicKey }: { data: Data; publicKey: string }) {
  const queryClient = useQueryClient();
  const [support] = useState(pushSupport);
  // This device's push address, once we've asked the browser for it.
  const [endpoint, setEndpoint] = useState<string | null>();
  const [result, setResult] = useState<string>();

  useEffect(() => {
    if (support !== "ok") return;
    void devicePush().then(async (sub) => {
      // Subscribed in the browser but unknown to the server (e.g. removed elsewhere): tell the server again.
      if (sub && !data.devices.some((d) => d.endpoint === sub.endpoint)) {
        await ok(api.notifications.devices.$post({ json: { ...pushKeys(sub), label: deviceLabel() } }))
          .then(() => rememberEndpoint(sub.endpoint))
          .catch(() => {});
        void queryClient.invalidateQueries({ queryKey: KEY });
      }
      setEndpoint(sub?.endpoint ?? null);
    });
    // Only on first load: later changes come from the buttons below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [support]);

  const turnOn = useMutation({
    mutationFn: async () => {
      const sub = await subscribe(publicKey);
      await ok(api.notifications.devices.$post({ json: { ...pushKeys(sub), label: deviceLabel() } }));
      rememberEndpoint(sub.endpoint);
      return sub.endpoint;
    },
    onSuccess: (e) => {
      setEndpoint(e);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const turnOff = useMutation({
    mutationFn: async () => {
      const gone = await unsubscribe();
      if (gone) await ok(api.notifications.devices.remove.$post({ json: { endpoint: gone } }));
      rememberEndpoint(null);
    },
    onSuccess: () => {
      setEndpoint(null);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const test = useMutation({
    mutationFn: async () => {
      // Save this device again first, in case the server dropped it.
      const sub = await devicePush();
      if (sub) {
        await ok(api.notifications.devices.$post({ json: { ...pushKeys(sub), label: deviceLabel() } }));
        rememberEndpoint(sub.endpoint);
      }
      return (await ok(api.notifications.test.$post())).json();
    },
    onSuccess: (r) => {
      setResult(r.sent > 0 ? "Sent. It should arrive in a few seconds." : "Nothing was sent. Turn notifications off and on again.");
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });

  const denied = typeof Notification !== "undefined" && Notification.permission === "denied";
  const on = Boolean(endpoint);

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="This device" />
      {support === "ios-browser" ? (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm">
          On iPhone and iPad, add 1stPlate to your Home Screen first: tap Share, then Add to Home Screen. Open it from there and come back here.
        </p>
      ) : support === "none" ? (
        <p className="text-sm text-muted">This browser can&apos;t show notifications.</p>
      ) : denied && !on ? (
        <p className="text-sm text-muted">Notifications are blocked for 1stPlate. Allow them in your browser or phone settings, then come back.</p>
      ) : (
        endpoint !== undefined && (
          <div className="flex flex-col gap-3">
            <p className="text-sm">{on ? "Notifications are on for this device." : "Notifications are off for this device."}</p>
            <div className="flex flex-wrap gap-2">
              {on ? (
                <>
                  <Button variant="secondary" disabled={test.isPending} onClick={() => test.mutate()}>
                    {test.isPending ? "Sending…" : "Send a test"}
                  </Button>
                  <Button variant="secondary" disabled={turnOff.isPending} onClick={() => turnOff.mutate()}>
                    Turn off
                  </Button>
                </>
              ) : (
                <Button disabled={turnOn.isPending} onClick={() => turnOn.mutate()}>
                  {turnOn.isPending ? "Turning on…" : "Turn on notifications"}
                </Button>
              )}
            </div>
            {result && <p className="text-sm text-muted">{result}</p>}
          </div>
        )
      )}
      <ErrorText>
        {(turnOn.isError && (turnOn.error.message === "denied" ? "Notifications weren't allowed." : "Could not turn on notifications. Try again.")) ||
          (turnOff.isError && "Could not turn off notifications. Try again.") ||
          (test.isError && "Could not send a test. Try again.")}
      </ErrorText>
    </section>
  );
}

function SettingsSection({ settings }: { settings: Settings }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(settings);
  const [quiet, setQuiet] = useState(Boolean(settings.quietFrom));
  const save = useMutation({
    mutationFn: async (json: Partial<Settings>) => (await ok(api.notifications.settings.$patch({ json }))).json(),
    onSuccess: (s) => {
      queryClient.setQueryData<Data>(KEY, (old) => old && { ...old, settings: s });
      setEditing(false);
    },
  });

  function edit() {
    setDraft(settings);
    setQuiet(Boolean(settings.quietFrom));
    save.reset();
    setEditing(true);
  }

  const quietHours = settings.quietFrom && settings.quietTo ? `${settings.quietFrom} to ${settings.quietTo}` : "Off";

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading
        title="Reminders"
        description={
          <>
            Sent for{" "}
            <Link href="/dashboard/routines" className="font-medium text-accent">
              routines
            </Link>{" "}
            with days and a time, and at 9:00 on your{" "}
            <Link href="/readiness/weekly" className="font-medium text-accent">
              weekly check-in
            </Link>{" "}
            day.
          </>
        }
        onEdit={editing ? undefined : edit}
      />
      {editing ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({
              routineReminders: draft.routineReminders,
              checkInReminders: draft.checkInReminders,
              leadMinutes: draft.leadMinutes,
              quietFrom: quiet ? (draft.quietFrom ?? "22:00") : null,
              quietTo: quiet ? (draft.quietTo ?? "07:00") : null,
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Routines">
              <Select value={draft.routineReminders ? "on" : "off"} onChange={(e) => setDraft({ ...draft, routineReminders: e.target.value === "on" })}>
                <option value="on">On</option>
                <option value="off">Off</option>
              </Select>
            </Field>
            <Field label="When">
              <Select value={draft.leadMinutes} onChange={(e) => setDraft({ ...draft, leadMinutes: Number(e.target.value) })}>
                {LEADS.map((n) => (
                  <option key={n} value={n}>
                    {leadLabel(n)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Weekly check-in">
              <Select value={draft.checkInReminders ? "on" : "off"} onChange={(e) => setDraft({ ...draft, checkInReminders: e.target.value === "on" })}>
                <option value="on">On</option>
                <option value="off">Off</option>
              </Select>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} /> Quiet hours
          </label>
          {quiet && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="From">
                <Input type="time" required value={draft.quietFrom ?? "22:00"} onChange={(e) => setDraft({ ...draft, quietFrom: e.target.value })} />
              </Field>
              <Field label="To">
                <Input type="time" required value={draft.quietTo ?? "07:00"} onChange={(e) => setDraft({ ...draft, quietTo: e.target.value })} />
              </Field>
            </div>
          )}
          {quiet && <p className="-mt-2 text-xs text-muted">Nothing is sent during quiet hours.</p>}
          <ErrorText>{save.isError && "Could not save. Try again."}</ErrorText>
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="secondary" disabled={save.isPending} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <DetailList
          items={[
            { label: "Routines", value: settings.routineReminders ? "On" : "Off" },
            { label: "When", value: leadLabel(settings.leadMinutes) },
            { label: "Weekly check-in", value: settings.checkInReminders ? "On" : "Off" },
            { label: "Quiet hours", value: quietHours },
          ]}
        />
      )}
    </section>
  );
}

function Devices({ data }: { data: Data }) {
  const queryClient = useQueryClient();
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    if (pushSupport() === "ok") void devicePush().then((s) => setMine(s?.endpoint ?? null));
  }, [data.devices]);
  const remove = useMutation({
    mutationFn: async (id: string) => ok(api.notifications.devices[":id"].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const others = data.devices.filter((d) => d.endpoint !== mine);
  if (others.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Other devices" description="These get notifications too." />
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {others.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{d.label}</span>
              <span className="text-xs text-muted">Since {new Date(d.createdAt).toLocaleDateString()}</span>
            </span>
            <button
              type="button"
              className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-danger hover:bg-raised disabled:opacity-50"
              disabled={remove.isPending}
              onClick={() => remove.mutate(d.id)}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <ErrorText>{remove.isError && "Could not remove. Try again."}</ErrorText>
    </section>
  );
}
