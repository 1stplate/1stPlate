"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button, DetailList, ErrorText, Field, Input, SectionHeading, Select } from "@/components/ui";
import {
  canUseOpenRouter,
  fetchModels,
  goToOpenRouter,
  KeyError,
  type ModelOption,
  type SavedKey,
  useAiKey,
  useRemoveAiKey,
  useSavedModels,
  useSaveAiKey,
} from "@/lib/ai-key";
import { api, ok } from "@/lib/api";
import { claudeConnectUrl } from "@/lib/claude";
import { type CoachStatus, useStartCoach } from "@/lib/coach";

const NAMES: Record<SavedKey["service"], string> = { anthropic: "Anthropic", openai: "OpenAI", openrouter: "OpenRouter", other: "Other (OpenAI-compatible)" };

const ERRORS: Record<string, string> = {
  key_rejected: "The provider turned this key down. Check it and try again.",
  unreachable: "Couldn't reach the provider. Try again.",
  invalid_url: "That server address can't be used here.",
  invalid_input: "Fill in the missing fields.",
  failed: "That didn't work. Try again.",
};

function KeyErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  const known = error instanceof KeyError ? error : null;
  return (
    <ErrorText>
      {ERRORS[known?.code ?? "failed"] ?? ERRORS.failed}
      {known?.code === "invalid_url" && known.detail ? ` (${known.detail})` : ""}
    </ErrorText>
  );
}

/** Choose which AI runs the coach. Choosing one turns the coach on. */
export function AiSetup({ status }: { status: CoachStatus }) {
  const saved = useAiKey();
  const start = useStartCoach();
  const [switching, setSwitching] = useState(false);
  const key = saved.data?.key ?? null;
  return (
    <div className="flex flex-col gap-6">
      {saved.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{saved.isError && "Could not load your AI. Reload to try again."}</ErrorText>
      {key && <Current saved={key} status={status} start={start} onSwitch={() => setSwitching(!switching)} />}
      {saved.data && (!key || switching) && <Choices status={status} saved={key} start={start} />}
      <ErrorText>{start.isError && "Could not turn the coach on. Try again."}</ErrorText>
    </div>
  );
}

type Start = ReturnType<typeof useStartCoach>;

function Card({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-sm text-muted">{children}</p>
      </div>
      {action}
    </li>
  );
}

const linkButton = "rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-raised";

function Choices({ status, saved, start }: { status: CoachStatus; saved: SavedKey | null; start: Start }) {
  const [leaving, setLeaving] = useState(false);
  const connections = useQuery({ queryKey: ["connections"], queryFn: async () => (await ok(api.connections.$get())).json() });
  const claude = claudeConnectUrl(connections.data?.mcpUrl ?? null);
  // With an own key saved, 1stPlate's AI comes back by removing it.
  const hosted = status.available && !status.ownKey;
  const limit = status.today.limit;
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Choose your AI" />
      <p className="text-sm text-muted">
        The coach can read and change everything in 1stPlate, including blood work and medications. Your messages and the data it reads go to the AI you
        choose. You can undo changes, and it asks before deleting. It isn&apos;t medical advice.
      </p>
      <ul className="flex flex-col gap-3">
        {hosted && limit !== 0 && (
          <Card
            title="1stPlate's AI"
            action={
              <Button type="button" disabled={start.isPending} onClick={() => start.mutate()}>
                Turn on the coach
              </Button>
            }
          >
            Nothing to set up. Sent to {status.sentTo}.{limit !== null && ` ${limit} messages a day.`}
          </Card>
        )}
        {canUseOpenRouter() && (
          <Card
            title="OpenRouter"
            action={
              <Button
                type="button"
                variant={hosted && limit !== 0 ? "secondary" : "primary"}
                disabled={leaving}
                onClick={() => {
                  setLeaving(true);
                  void goToOpenRouter().catch(() => setLeaving(false));
                }}
              >
                Sign in with OpenRouter
              </Button>
            }
          >
            Use Claude, GPT, Gemini and others. You pay OpenRouter for what you use.
          </Card>
        )}
        {claude && (
          <Card
            title="The Claude app"
            action={
              <a href={claude} target="_blank" rel="noopener noreferrer" className={linkButton}>
                Connect Claude
              </a>
            }
          >
            Coach from Claude on the plan you have, even Free. Add the connector, then sign in here. No Undo for changes made there.
          </Card>
        )}
      </ul>
      {hosted && limit === 0 && (
        <p className="text-sm text-muted">
          1stPlate&apos;s own AI is part of the Pro plan.{" "}
          <Link href="/profile" className="font-medium text-accent">
            See your plan
          </Link>
        </p>
      )}
      <details className="rounded-xl border border-line bg-surface p-4">
        <summary className="cursor-pointer text-sm font-semibold">Advanced: use an API key</summary>
        <div className="pt-4">
          <KeyForm saved={saved} onSaved={() => start.mutate()} />
        </div>
      </details>
      <p className="text-sm text-muted">
        Use Claude Code or another AI app?{" "}
        <Link href="/profile/connections" className="font-medium text-accent">
          Set up a connection
        </Link>
      </p>
    </section>
  );
}

function Models({ models, value, onChange, empty }: { models: ModelOption[]; value: string; onChange: (id: string) => void; empty: string | null }) {
  // OpenRouter's "latest" names always point at a maker's newest model.
  const latest = models.filter((m) => m.id.startsWith("~"));
  const rest = models.filter((m) => !m.id.startsWith("~"));
  const option = (m: ModelOption) => (
    <option key={m.id} value={m.id}>
      {m.name}
      {m.images === false ? " (no photo scans)" : ""}
    </option>
  );
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} required={empty === null}>
      {empty !== null ? <option value="">{empty}</option> : !value && <option value="">Choose a model</option>}
      {value && !models.some((m) => m.id === value) && <option value={value}>{value}</option>}
      {latest.length > 0 && <optgroup label="Always the newest">{latest.map(option)}</optgroup>}
      {latest.length > 0 ? <optgroup label="All models">{rest.map(option)}</optgroup> : rest.map(option)}
    </Select>
  );
}

const DEFAULTS = "1stPlate's defaults";

/** The AI in use: its model, and changing or removing it. */
function Current({ saved, status, start, onSwitch }: { saved: SavedKey; status: CoachStatus; start: Start; onSwitch: () => void }) {
  const remove = useRemoveAiKey();
  const save = useSaveAiKey();
  const models = useSavedModels(saved);
  const [sure, setSure] = useState(false);
  const model = save.isPending ? (save.variables.model ?? "") : (saved.model ?? "");
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading title="Your AI" description="Runs the coach and food photo scans, with no daily limit." />
      {!saved.readable && (
        <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm">
          Your saved key can&apos;t be read anymore. Choose your AI again.
        </p>
      )}
      <DetailList
        items={[
          { label: "Provider", value: NAMES[saved.service] },
          ...(saved.service === "other" ? [{ label: "Server", value: saved.baseUrl ?? "" }] : []),
          { label: "Key", value: saved.hint ? `…${saved.hint}` : "None" },
        ]}
      />
      {saved.readable && (
        <Field label="Model">
          <Models
            models={models.data ?? []}
            value={model}
            onChange={(id) => save.mutate({ provider: saved.provider, baseUrl: saved.baseUrl, model: id || null })}
            empty={saved.provider === "anthropic" ? DEFAULTS : null}
          />
        </Field>
      )}
      <p role="status" className="text-xs text-muted empty:hidden">
        {save.isPending ? "Saving…" : save.isSuccess ? "Saved" : ""}
      </p>
      <KeyErrorText error={save.error ?? models.error} />
      <div className="flex flex-wrap gap-2">
        {!status.enabled && status.ownKey && (
          <Button type="button" disabled={start.isPending} onClick={() => start.mutate()}>
            Turn on the coach
          </Button>
        )}
        <Button type="button" variant="secondary" onClick={onSwitch}>
          Use a different AI
        </Button>
        <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => (sure ? remove.mutate() : setSure(true))}>
          {sure ? "Tap again to remove" : "Remove"}
        </Button>
      </div>
      {!status.enabled && status.ownKey && <p className="text-sm text-muted">Your messages and the data the coach reads are sent to {status.sentTo}.</p>}
      <ErrorText>{remove.isError && "Could not remove it. Try again."}</ErrorText>
    </section>
  );
}

type Choice = "anthropic" | "openai" | "other";

/** Paste a key: it is checked first, then its models are listed to pick from. */
function KeyForm({ saved, onSaved }: { saved: SavedKey | null; onSaved: () => void }) {
  const save = useSaveAiKey();
  const [choice, setChoice] = useState<Choice>(saved && saved.service !== "openrouter" ? saved.service : "anthropic");
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(saved?.service === "other" ? (saved.baseUrl ?? "") : "");
  const [model, setModel] = useState("");
  /** Set once the key has been checked; anything it depends on changing clears it. */
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);

  function changed() {
    setModels(null);
    setModel("");
    setProblem(null);
    save.reset();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const about = { provider: choice === "anthropic" ? ("anthropic" as const) : ("openai" as const), key: key.trim(), baseUrl: choice === "other" ? baseUrl.trim() : null };
    // Anthropic has a default model, so there is nothing to pick.
    if (choice === "anthropic" || models) return save.mutate({ ...about, model: model.trim() || null }, { onSuccess: onSaved });
    setChecking(true);
    setProblem(null);
    try {
      setModels(await fetchModels(about));
    } catch (err) {
      setProblem(err);
    }
    setChecking(false);
  }

  const busy = checking || save.isPending;
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Provider">
        <Select
          value={choice}
          disabled={busy}
          onChange={(e) => {
            setChoice(e.target.value as Choice);
            changed();
          }}
        >
          {(["anthropic", "openai", "other"] as const).map((c) => (
            <option key={c} value={c}>
              {NAMES[c]}
            </option>
          ))}
        </Select>
      </Field>
      {choice === "other" && (
        <Field label="Server address">
          <Input
            value={baseUrl}
            disabled={busy}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              changed();
            }}
            placeholder="http://localhost:11434/v1"
            inputMode="url"
            autoComplete="off"
            required
          />
        </Field>
      )}
      <Field label="API key">
        <Input
          type="password"
          value={key}
          disabled={busy}
          onChange={(e) => {
            setKey(e.target.value);
            changed();
          }}
          placeholder={choice === "other" ? "If your server needs one" : ""}
          autoComplete="off"
          required={choice !== "other"}
        />
      </Field>
      {models && (
        <Field label="Model">
          {models.length > 0 ? (
            <Models models={models} value={model} onChange={setModel} empty={null} />
          ) : (
            <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="The model's name" autoComplete="off" required />
          )}
        </Field>
      )}
      {models && <p className="text-sm text-muted">The coach needs a model that can use tools, and photo scans one that can read images.</p>}
      <KeyErrorText error={problem ?? save.error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : choice === "anthropic" || models ? "Save key" : "Choose a model"}
        </Button>
        <span className="text-xs text-muted">Stored encrypted and never shown again.</span>
      </div>
    </form>
  );
}
