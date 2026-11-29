"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useEffect, useState } from "react";
import { api, ok } from "@/lib/api";
import { Button, ErrorText, Field, Textarea } from "./ui";

type Review = InferResponseType<(typeof api.admin)["lift-reviews"]["$get"], 200>["reviews"][number];

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Elite lifts waiting for a verdict. Hidden when there are none. */
export function AdminLiftReviews() {
  const query = useQuery({
    queryKey: ["admin", "lift-reviews"],
    queryFn: async () => (await ok(api.admin["lift-reviews"].$get())).json(),
  });
  const reviews = query.data?.reviews;
  if (query.isError) return <ErrorText>Could not load lift reviews.</ErrorText>;
  if (!reviews?.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Lift reviews ({reviews.length})</h2>
      <p className="text-sm text-muted">Check the video shows the full set at the stated weight. The video is deleted after your verdict.</p>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {reviews.map((r) => (
          <li key={r.id} className="p-3">
            <ReviewRow review={r} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReviewRow({ review: r }: { review: Review }) {
  const queryClient = useQueryClient();
  const [videoUrl, setVideoUrl] = useState<string>();
  const [note, setNote] = useState("");
  useEffect(() => () => void (videoUrl && URL.revokeObjectURL(videoUrl)), [videoUrl]);

  const load = useMutation({
    mutationFn: async () => {
      const res = await ok(api.admin["lift-reviews"][":id"].video.$get({ param: { id: r.id } }));
      return URL.createObjectURL(await res.blob());
    },
    onSuccess: setVideoUrl,
  });
  const decide = useMutation({
    mutationFn: async (approve: boolean) =>
      (await ok(api.admin["lift-reviews"][":id"].$post({ param: { id: r.id }, json: { approve, note: note || undefined } }))).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "lift-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
  });
  const who = [r.lifter.sex, r.lifter.age !== null && `${r.lifter.age} yrs`, r.lifter.bodyweightKg !== null && `${r.lifter.bodyweightKg} kg`]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">
          {r.exercise}: {r.weightKg} kg × {r.reps}
        </span>
        <span className="text-xs text-muted">{timeFormat.format(new Date(r.createdAt))}</span>
      </div>
      <p className="text-sm text-muted">
        {r.name} ({r.email}){who && ` · ${who}`} · Estimated 1RM {Math.round(r.e1rmKg)} kg
      </p>
      {videoUrl ? (
        <video src={videoUrl} controls className="max-h-[60vh] w-full rounded-lg bg-black" />
      ) : (
        <div>
          <Button variant="secondary" disabled={load.isPending} onClick={() => load.mutate()}>
            {load.isPending ? "Loading video…" : "Watch video"}
          </Button>
        </div>
      )}
      <ErrorText>{load.isError && "Could not load the video."}</ErrorText>
      <Field label="Note to the lifter (required to reject)">
        <Textarea rows={2} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ErrorText>{decide.isError && "Could not save. Try again."}</ErrorText>
      <div className="flex gap-2">
        <Button disabled={decide.isPending || !videoUrl} onClick={() => decide.mutate(true)}>
          Approve
        </Button>
        <Button variant="danger" disabled={decide.isPending || !videoUrl || note.trim().length === 0} onClick={() => decide.mutate(false)}>
          Reject
        </Button>
      </div>
    </div>
  );
}
