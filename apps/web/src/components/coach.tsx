"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, PageHeader, SectionHeading, Textarea } from "@/components/ui";
import {
  type Change,
  type Chat,
  type CoachStatus,
  SendError,
  sendMessage,
  useAfterReply,
  useChat,
  useChats,
  useCoachStatus,
  useDeleteAllChats,
  useDeleteChat,
  useNewChat,
  useSetCoach,
  useSettleChange,
} from "@/lib/coach";

const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

/** Messages left today on this instance's key, or null when there's no limit (or the person uses their own key). */
const leftToday = (s: CoachStatus) => (s.ownKey || s.today.limit === null ? null : Math.max(0, s.today.limit - s.today.used));

const ownKeyLink = (
  <Link href="/profile/ai-key" className="font-medium text-accent">
    Use your own AI key
  </Link>
);

/** Use ChatGPT, Claude or another AI app instead, through Profile → Connections. */
function ConnectCard() {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">Use ChatGPT or Claude</h2>
      <p className="text-sm text-muted">Connect the AI app you already use, and coach from there with the same data.</p>
      <div>
        <Link href="/profile/connections" className="text-sm font-medium text-accent">
          Set up a connection
        </Link>
      </div>
    </section>
  );
}

/** Asks the person to turn the coach on, saying what it sees and where it goes. */
function TurnOn({ sentTo }: { sentTo: string }) {
  const set = useSetCoach();
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <h2 className="text-base font-semibold">Your AI coach</h2>
      <p className="text-sm">
        Ask about your training, food and goals, or tell it what you did and it logs it. It can read and change everything in 1stPlate, including
        blood work and medications.
      </p>
      <p className="text-sm text-muted">
        Your messages and the data it reads are sent to {sentTo} to answer you. Changes show with an Undo button, and it asks before deleting anything. It
        isn&apos;t medical advice.
      </p>
      <div>
        <Button type="button" disabled={set.isPending} onClick={() => set.mutate(true)}>
          Turn on the coach
        </Button>
      </div>
      <ErrorText>{set.isError && "Could not turn it on. Try again."}</ErrorText>
    </section>
  );
}

/** The Coach area's home: turning it on, chats, and other ways to coach. */
export function CoachHome() {
  const status = useCoachStatus();
  const s = status.data;
  // Pro or Athlete on this instance's key, or the person's own key.
  const usable = !!s?.available && (s.ownKey || s.today.limit !== 0);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title="Coach" />
      {status.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{status.isError && "Could not load the coach. Reload to try again."}</ErrorText>
      {s && !s.available && (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm">
          The AI coach isn&apos;t set up on this server. {ownKeyLink}, or connect ChatGPT or Claude.
        </p>
      )}
      {s?.available && !usable && (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm">
          The AI coach is part of the Pro plan.{" "}
          <Link href="/profile" className="font-medium text-accent">
            See your plan
          </Link>
          , or{" "}
          <Link href="/profile/ai-key" className="font-medium text-accent">
            use your own AI key
          </Link>
          .
        </p>
      )}
      {usable && !s.enabled && <TurnOn sentTo={s.sentTo} />}
      {usable && s.enabled && <Chats status={s} />}
      {s && <ConnectCard />}
      {s?.enabled && <Settings />}
    </div>
  );
}

function Chats({ status }: { status: CoachStatus }) {
  const router = useRouter();
  const chats = useChats();
  const create = useNewChat();
  const left = leftToday(status);
  const start = () => create.mutate(undefined, { onSuccess: (chat) => router.push(`/coach/${chat.id}`) });
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={create.isPending} onClick={start} className="flex items-center gap-2">
          <Icon name="plus" size={16} />
          New chat
        </Button>
        {left !== null && <span className="text-sm text-muted">{left === 0 ? "No messages left today" : `${left} messages left today`}</span>}
        {status.ownKey && (
          <Link href="/profile/ai-key" className="text-sm text-muted hover:text-foreground">
            On your own AI key
          </Link>
        )}
      </div>
      <ErrorText>{create.isError && "Could not start a chat. Try again."}</ErrorText>
      {chats.data && chats.data.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {chats.data.map((chat) => (
            <li key={chat.id}>
              <Link href={`/coach/${chat.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-raised">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{chat.title ?? "New chat"}</span>
                <span className="text-xs text-muted">{dateFormat.format(new Date(chat.updatedAt))}</span>
                <Icon name="chevron" size={16} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Settings() {
  const set = useSetCoach();
  const deleteAll = useDeleteAllChats();
  const [sure, setSure] = useState(false);
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading title="Settings" description="Turning it off keeps your chats. Deleting them is for good." />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={set.isPending} onClick={() => set.mutate(false)}>
          Turn off the coach
        </Button>
        <Button
          type="button"
          variant="danger"
          disabled={deleteAll.isPending}
          onClick={() => (sure ? deleteAll.mutate(undefined, { onSuccess: () => setSure(false) }) : setSure(true))}
        >
          {sure ? "Tap again to delete all chats" : "Delete all chats"}
        </Button>
      </div>
      <ErrorText>{(set.isError || deleteAll.isError) && "That didn't work. Try again."}</ErrorText>
    </section>
  );
}

const SUGGESTIONS = ["How did my training go this week?", "Am I on track for my goals?", "I had two eggs and toast for breakfast"];

const ERRORS: Record<string, string> = {
  refused: "The coach can't help with that.",
  too_long: "That took too many steps. Try asking in smaller parts.",
  limit_reached: "You've used today's coach messages.",
  busy: "The coach is still answering.",
  coach_off: "The coach is turned off.",
  coach_needs_plan: "The AI coach is part of the Pro plan.",
  coach_unavailable: "The AI coach isn't set up on this server.",
  failed: "Something went wrong. Try again.",
  own_key_failed: "Your AI key didn't work. Check it in Profile, under Your AI key.",
};

/** `after`: how many saved messages came before this one. */
type Pending = { after: number; text: string; reply: string; reading: string | null; changes: Change[] };

/** One chat: the conversation, the reply as it's written, and the box to type in. */
export function ChatView({ id }: { id: string }) {
  const chat = useChat(id);
  const status = useCoachStatus();
  const afterReply = useAfterReply();
  const router = useRouter();
  const remove = useDeleteChat();
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const saved = chat.data?.messages ?? [];
  // The saved copy of a pending message can load before the pending one is cleared; don't show both.
  const messages = pending ? saved.slice(0, pending.after) : saved;
  // A block body: scrollIntoView can return a promise, which an effect mustn't.
  useEffect(() => {
    void end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, pending?.reply, pending?.changes.length]);

  /** Resolves to false when the message didn't go through. */
  async function send(text: string) {
    let sent = true;
    setError(null);
    setPending({ after: saved.length, text, reply: "", reading: null, changes: [] });
    try {
      await sendMessage(id, text, (e) => {
        if (e.type === "text") setPending((p) => p && { ...p, reply: p.reply + e.delta, reading: null });
        else if (e.type === "tool") setPending((p) => p && { ...p, reading: e.title });
        else if (e.type === "change") setPending((p) => p && { ...p, reading: null, changes: [...p.changes, e.change] });
        else if (e.type === "error") setError(ERRORS[e.error] ?? ERRORS.failed);
      });
    } catch (err) {
      sent = false;
      setError(ERRORS[err instanceof SendError ? err.code : "failed"] ?? ERRORS.failed);
    }
    // Swap the streamed reply for the saved one once it has loaded.
    await afterReply();
    setPending(null);
    return sent;
  }

  if (chat.isPending) return <p className="text-sm text-muted">Loading…</p>;
  if (chat.isError) return <ErrorText>Could not load this chat. Reload to try again.</ErrorText>;
  if (!chat.data) return <p className="text-sm text-muted">This chat does not exist.</p>;

  const busy = pending !== null || chat.data.running;
  const left = status.data ? leftToday(status.data) : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Link href="/coach" className="text-sm text-muted hover:text-foreground">
          ← Coach
        </Link>
        <Button
          type="button"
          variant="danger"
          disabled={remove.isPending || busy}
          onClick={() => (sure ? remove.mutate(id, { onSuccess: () => router.push("/coach") }) : setSure(true))}
        >
          {sure ? "Tap again to delete" : "Delete chat"}
        </Button>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">{chat.data.title ?? "New chat"}</h1>

      <ol className="flex flex-col gap-4" aria-label="Conversation">
        {messages.map((m, i) => (
          <Message key={i} chatId={id} role={m.role} text={m.text} changes={m.changes} />
        ))}
        {pending && (
          <>
            <Message chatId={id} role="user" text={pending.text} changes={[]} />
            <Message chatId={id} role="assistant" text={pending.reply} changes={pending.changes} reading={pending.reading ?? (pending.reply ? null : "Thinking")} />
          </>
        )}
        {!pending && chat.data.running && <li className="text-sm text-muted">The coach is still answering…</li>}
      </ol>

      {messages.length === 0 && !pending && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => void send(s)} className="rounded-full border border-line px-3 py-1.5 text-sm hover:bg-raised">
              {s}
            </button>
          ))}
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      <Composer disabled={busy || left === 0} onSend={send} />
      {left !== null && <p className="text-xs text-muted">{left === 0 ? "No messages left today." : `${left} messages left today.`}</p>}
      <div ref={end} />
    </div>
  );
}

function Message({ chatId, role, text, changes, reading }: { chatId: string; role: Chat["messages"][number]["role"]; text: string; changes: Change[]; reading?: string | null }) {
  if (role === "user") {
    return (
      <li className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent-soft px-4 py-2.5 text-sm whitespace-pre-wrap">
        <span className="sr-only">You: </span>
        {text}
      </li>
    );
  }
  return (
    <li className="flex max-w-[95%] flex-col gap-2">
      <span className="sr-only">Coach: </span>
      {changes.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label="Changes">
          {changes.map((c) => (
            <ChangeCard key={c.id} chatId={chatId} change={c} />
          ))}
        </ul>
      )}
      {text && <p className="text-sm whitespace-pre-wrap">{text}</p>}
      {reading && (
        <p className="text-sm text-muted" aria-live="polite">
          {reading === "Thinking" ? "Thinking…" : `Reading ${reading.toLowerCase()}…`}
        </p>
      )}
    </li>
  );
}

/** A change the coach made, with Undo; or a delete waiting for a yes or no. */
function ChangeCard({ chatId, change }: { chatId: string; change: Change }) {
  const settle = useSettleChange(chatId);
  // What the last tap returned, until the chat reloads with it.
  const [settled, setSettled] = useState<Change | null>(null);
  const shown = settled ?? change;
  const act = (action: "undo" | "confirm" | "decline") => settle.mutate({ id: change.id, action }, { onSuccess: setSettled });

  return (
    <li className="flex flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2">
      <div className="flex items-center gap-3">
        {shown.status === "done" && <Icon name="check" size={16} className="shrink-0 text-accent" />}
        <span className={`min-w-0 flex-1 text-sm ${shown.status === "undone" ? "text-muted line-through" : ""}`}>{shown.summary}</span>
        {shown.status === "done" && shown.canUndo && (
          <button type="button" disabled={settle.isPending} onClick={() => act("undo")} className="text-sm font-semibold text-accent disabled:opacity-50">
            Undo
          </button>
        )}
        {shown.status === "undone" && <span className="text-xs text-muted">Undone</span>}
        {shown.status === "declined" && <span className="text-xs text-muted">Kept</span>}
      </div>
      {shown.status === "confirm" && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="danger" disabled={settle.isPending} onClick={() => act("confirm")}>
            Delete
          </Button>
          <Button type="button" variant="secondary" disabled={settle.isPending} onClick={() => act("decline")}>
            Keep
          </Button>
        </div>
      )}
      <ErrorText>{settle.isError && (settle.error.message === "undo_failed" ? "Couldn't undo: it changed since." : "That didn't work. Try again.")}</ErrorText>
    </li>
  );
}

function Composer({ disabled, onSend }: { disabled: boolean; onSend: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const submit = async () => {
    const t = text.trim();
    if (!t || disabled) return;
    setText("");
    // Give the words back if they weren't sent, unless something new was typed.
    if (!(await onSend(t))) setText((now) => now || t);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter starts a new line.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Textarea
        aria-label="Message"
        placeholder="Ask your coach, or tell it what you did"
        rows={2}
        maxLength={4000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        className="flex-1"
      />
      <Button type="submit" disabled={disabled || !text.trim()}>
        Send
      </Button>
    </form>
  );
}
