"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { SharePicker } from "@/components/share-picker";
import { Button, ErrorText, Input, selectAll } from "@/components/ui";
import { formatDay } from "@/lib/goals";
import { DEFAULT_SHARES, INVITE_DAYS, type Shares } from "@/lib/people";
import { type InviteKind, PEOPLE_PATH, type People as PeopleData, usePeople, usePeopleMutations } from "@/lib/people-data";
import { useProfile } from "@/lib/profile";
import { agoLabel } from "@/lib/templates";

const KINDS: { kind: InviteKind; label: string; note: string }[] = [
  { kind: "buddy", label: "Workout buddy", note: "You see each other's workouts." },
  { kind: "coach", label: "My coach", note: "They see what you share and can add workouts and programs." },
  { kind: "client", label: "Someone I coach", note: "They choose what you see." },
];
const inviteName = { buddy: "Buddy invite", coach: "Coach invite", client: "Client invite" } as const;

/** People page: buddies, coaches and clients, and inviting them. */
export function People() {
  const people = usePeople();
  const timeZone = useProfile().data?.timezone;
  const { cancelInvite } = usePeopleMutations();
  const [inviting, setInviting] = useState(false);
  if (people.isError) return <ErrorText>Could not load your people. Reload to try again.</ErrorText>;
  if (!people.data || !timeZone) return <p className="text-sm text-muted">Loading…</p>;
  const of = (role: PeopleData["people"][number]["role"]) => people.data.people.filter((p) => p.role === role);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">People</h1>
        {!inviting && (
          <Button type="button" onClick={() => setInviting(true)}>
            Invite
          </Button>
        )}
      </div>
      {inviting && <Invite onDone={() => setInviting(false)} />}
      {people.data.people.length === 0 && !inviting && (
        <p className="text-sm text-muted">Invite a workout buddy or a coach. Nobody sees anything until you connect.</p>
      )}
      <Group title="Coaches" people={of("coach")} timeZone={timeZone} />
      <Group title="Clients" people={of("client")} timeZone={timeZone} />
      <Group title="Buddies" people={of("buddy")} timeZone={timeZone} />

      {people.data.invites.length > 0 && (
        <section aria-label="Open invites" className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">Open invites</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {people.data.invites.map((i) => (
              <li key={i.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">{inviteName[i.kind]}</span>
                  <span className="text-xs text-muted">Works until {formatDay(i.expiresAt.slice(0, 10))}</span>
                </span>
                <Button type="button" variant="danger" disabled={cancelInvite.isPending} onClick={() => cancelInvite.mutate(i.id)}>
                  Cancel
                </Button>
              </li>
            ))}
          </ul>
          <ErrorText>{cancelInvite.isError && "Could not cancel. Try again."}</ErrorText>
        </section>
      )}
    </div>
  );
}

function Group({ title, people, timeZone }: { title: string; people: PeopleData["people"]; timeZone: string }) {
  if (people.length === 0) return null;
  const detail = (p: PeopleData["people"][number]) =>
    p.role === "coach"
      ? "See or change what you share"
      : p.lastWorkoutAt
        ? `Last workout ${agoLabel(p.lastWorkoutAt, timeZone).toLowerCase()}`
        : p.role === "client" && !p.shares?.training
          ? "Training not shared"
          : "No workouts yet";
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {people.map((p) => (
          <li key={p.id}>
            <Link href={`${PEOPLE_PATH}/${p.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-raised">
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
                {p.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">{p.name}</span>
                <span className="text-xs text-muted">{detail(p)}</span>
              </span>
              <Icon name="chevron" size={16} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Makes a link to send. The link is shown once. */
function Invite({ onDone }: { onDone: () => void }) {
  const { invite } = usePeopleMutations();
  const [kind, setKind] = useState<InviteKind>("buddy");
  const [shares, setShares] = useState<Shares>(DEFAULT_SHARES);
  const [copied, setCopied] = useState(false);
  const card = "flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5";

  if (invite.data)
    return (
      <section aria-label="Invite link" className={card}>
        <p className="text-sm">
          Send this link. It works once, for {INVITE_DAYS} days.
        </p>
        <Input readOnly aria-label="Invite link" value={invite.data.url} onFocus={selectAll} />
        <div className="flex gap-2">
          <Button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(invite.data.url);
                setCopied(true);
              } catch {
                // Blocked by the browser: the link is there to copy by hand.
              }
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </Button>
          <Button type="button" variant="secondary" onClick={onDone}>
            Done
          </Button>
        </div>
      </section>
    );

  return (
    <form
      aria-label="Invite someone"
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        invite.mutate({ kind, ...(kind === "coach" && { shares }) });
      }}
    >
      <fieldset className="flex flex-col">
        <legend className="pb-1 text-sm font-medium">Who are you inviting?</legend>
        {KINDS.map((k) => (
          <label key={k.kind} className="flex min-h-12 cursor-pointer items-center gap-3 py-1.5">
            <input type="radio" name="kind" className="size-5 shrink-0 accent-(--color-accent)" checked={kind === k.kind} onChange={() => setKind(k.kind)} />
            <span className="flex min-w-0 flex-col">
              <span className="text-sm">{k.label}</span>
              <span className="text-xs text-muted">{k.note}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {kind === "coach" && <SharePicker value={shares} onChange={setShares} />}
      <ErrorText>{invite.isError && "Could not make a link. Cancel some open invites or try again."}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={invite.isPending}>
          Make link
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
