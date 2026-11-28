"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useState } from "react";
import { api, ok } from "@/lib/api";
import { DISCORD_URL } from "@/lib/links";
import { TIER_NAMES } from "@/lib/plans";
import { Button, DetailList, ErrorText, Field, Input, SectionHeading } from "./ui";

type Plan = InferResponseType<typeof api.plan.$get, 200>;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const perDay = (limit: number | null) => (limit === null ? "Unlimited" : `${limit} a day`);

export function usePlan() {
  return useQuery({
    queryKey: ["plan"],
    queryFn: async () => (await ok(api.plan.$get())).json(),
  });
}

/** The account's plan on the profile page. Hosted: tier and limits. Desktop and self-hosted: a licence key. */
export function PlanSection() {
  const plan = usePlan();
  if (!plan.data) return null;
  return plan.data.enforced ? <HostedPlan plan={plan.data} /> : <LocalPlan plan={plan.data} />;
}

function HostedPlan({ plan }: { plan: Plan }) {
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading
        title="Plan"
        description="The basics are free and always will be: logging, history, trends, goals, the API and export."
      />
      <DetailList
        items={[
          {
            label: "Plan",
            value: TIER_NAMES[plan.tier],
            note: plan.expiresAt ? `Until ${dateFormat.format(new Date(plan.expiresAt))}` : undefined,
          },
          { label: "Progress photos", value: perDay(plan.limits.progressPhotosPerDay), note: "Coming soon" },
        ]}
      />
      <p className="text-sm text-muted">
        Pro and Athlete add room for the things that cost us money to store, starting with progress photos. Paid plans
        aren&apos;t open yet. To try one while we test, ask in the{" "}
        <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-accent">
          Discord
        </a>
        .
      </p>
    </section>
  );
}

const keyErrors: Record<string, string> = {
  invalid: "That key isn't valid. Check you copied all of it.",
  expired: "That key has expired.",
};

function LocalPlan({ plan }: { plan: Plan }) {
  const queryClient = useQueryClient();
  const [key, setKey] = useState("");
  const [problem, setProblem] = useState<string>();
  const add = useMutation({
    mutationFn: async () => {
      const res = await api.plan.license.$put({ json: { key: key.trim() } });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(keyErrors[body.error ?? ""] ?? "Could not add the key. Try again.");
      }
      return res.json();
    },
    onMutate: () => setProblem(undefined),
    onError: (e) => setProblem(e.message),
    onSuccess: (data) => {
      queryClient.setQueryData(["plan"], data);
      setKey("");
    },
  });
  const remove = useMutation({
    mutationFn: async () => (await ok(api.plan.license.$delete())).json(),
    onSuccess: (data) => queryClient.setQueryData(["plan"], data),
  });
  const license = plan.license;

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading
        title="Plan"
        description="Everything that runs on your own computer or server is included, with no limits."
      />
      <DetailList
        items={[
          {
            label: "Licence key",
            value: license?.status === "active" ? TIER_NAMES[plan.tier] : license ? "No longer valid" : "None",
            note:
              license?.status === "active" && license.expiresAt
                ? `${license.email} · until ${dateFormat.format(new Date(license.expiresAt))}`
                : license?.status === "expired"
                  ? "Expired"
                  : undefined,
          },
        ]}
      />
      <p className="text-sm text-muted">
        A 1stPlate key will unlock hosted add-ons, like logging food from a photo, once they launch. You don&apos;t
        need one for anything that runs here.
      </p>
      {license ? (
        <div>
          <Button variant="secondary" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending ? "Removing…" : "Remove key"}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Field label="Add a key">
            <Input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="1sp1.…"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </Field>
          <div>
            <Button type="submit" disabled={add.isPending || !key.trim()}>
              {add.isPending ? "Checking…" : "Add key"}
            </Button>
          </div>
        </form>
      )}
      <ErrorText>{problem ?? (remove.isError && "Could not remove the key. Try again.")}</ErrorText>
    </section>
  );
}
