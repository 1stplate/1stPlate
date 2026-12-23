"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button, DetailList, ErrorText, Field, Input, PageHeader, SectionHeading, Select } from "@/components/ui";
import { KeyError, type SavedKey, useAiKey, useRemoveAiKey, useSaveAiKey } from "@/lib/ai-key";

type Choice = "anthropic" | "openai" | "other";

const NAMES: Record<Choice, string> = { anthropic: "Anthropic", openai: "OpenAI", other: "Other (OpenAI-compatible)" };

const choiceOf = (k: SavedKey): Choice => (k.provider === "anthropic" ? "anthropic" : k.baseUrl ? "other" : "openai");

const ERRORS: Record<string, string> = {
  key_rejected: "The provider turned this key down. Check it and try again.",
  unreachable: "Couldn't reach the provider. Check the server address and try again.",
  invalid_url: "That server address can't be used here.",
  invalid_input: "Fill in the missing fields.",
  failed: "Could not save. Try again.",
};

/** Use your own AI key for the coach and photo scans. */
export default function AiKeyPage() {
  const saved = useAiKey();
  const key = saved.data?.key ?? null;
  const [editing, setEditing] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title="Your AI key" eyebrow={<Link href="/profile">Profile</Link>} />
      <p className="text-sm text-muted">
        The <Link href="/coach" className="font-medium text-accent">coach</Link> and food photo scans use your key, with no daily limit. Your provider bills
        you for what they use. The key is stored encrypted and never shown again.
      </p>
      {saved.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{saved.isError && "Could not load your key. Reload to try again."}</ErrorText>
      {saved.data && (key && !editing ? <Saved saved={key} onChange={() => setEditing(true)} /> : <KeyForm saved={key} onDone={() => setEditing(false)} />)}
    </div>
  );
}

function Saved({ saved, onChange }: { saved: SavedKey; onChange: () => void }) {
  const remove = useRemoveAiKey();
  const [sure, setSure] = useState(false);
  return (
    <section className="flex flex-col gap-3">
      {!saved.readable && (
        <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm">
          Your saved key can&apos;t be read anymore, so 1stPlate is using its own again. Enter your key again.
        </p>
      )}
      <DetailList
        items={[
          { label: "Provider", value: NAMES[choiceOf(saved)] },
          ...(saved.baseUrl ? [{ label: "Server", value: saved.baseUrl }] : []),
          { label: "Model", value: saved.model ?? "1stPlate's defaults" },
          { label: "Key", value: saved.hint ? `…${saved.hint}` : "None" },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={onChange}>
          Change
        </Button>
        <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => (sure ? remove.mutate() : setSure(true))}>
          {sure ? "Tap again to remove" : "Remove key"}
        </Button>
      </div>
      <ErrorText>{remove.isError && "Could not remove it. Try again."}</ErrorText>
    </section>
  );
}

function KeyForm({ saved, onDone }: { saved: SavedKey | null; onDone: () => void }) {
  const save = useSaveAiKey();
  const [choice, setChoice] = useState<Choice>(saved ? choiceOf(saved) : "anthropic");
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? "");
  const [model, setModel] = useState(saved?.model ?? "");
  // The saved key is kept when the field is left blank, on the same provider and server.
  const canKeep = !!saved?.readable && choiceOf(saved) === choice && (choice !== "other" || saved.baseUrl === baseUrl.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate(
      {
        provider: choice === "anthropic" ? "anthropic" : "openai",
        ...((key.trim() || !canKeep) && { key: key.trim() }),
        baseUrl: choice === "other" ? baseUrl.trim() : null,
        model: model.trim() || null,
      },
      { onSuccess: onDone },
    );
  }

  const error = save.error instanceof KeyError ? save.error : null;
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <SectionHeading title={saved ? "Change your key" : "Add your key"} />
      <Field label="Provider">
        <Select value={choice} onChange={(e) => setChoice(e.target.value as Choice)}>
          {(Object.keys(NAMES) as Choice[]).map((c) => (
            <option key={c} value={c}>
              {NAMES[c]}
            </option>
          ))}
        </Select>
      </Field>
      {choice === "other" && (
        <Field label="Server address">
          <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="http://localhost:11434/v1" inputMode="url" autoComplete="off" required />
        </Field>
      )}
      <Field label="API key">
        <Input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={canKeep && saved?.hint ? `Saved (…${saved.hint}). Leave blank to keep it.` : choice === "other" ? "If your server needs one" : ""}
          autoComplete="off"
          required={!canKeep && choice !== "other"}
        />
      </Field>
      <Field label="Model">
        <Input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder={choice === "anthropic" ? "Leave blank for 1stPlate's defaults" : "The model's name"}
          autoComplete="off"
          required={choice !== "anthropic"}
        />
      </Field>
      {choice !== "anthropic" && (
        <p className="text-sm text-muted">The coach needs a model that can use tools, and photo scans one that can read images.</p>
      )}
      <ErrorText>
        {save.isError && (ERRORS[error?.code ?? "failed"] ?? ERRORS.failed)}
        {error?.code === "invalid_url" && error.detail ? ` (${error.detail})` : ""}
      </ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Checking…" : "Save key"}
        </Button>
        {saved && (
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
