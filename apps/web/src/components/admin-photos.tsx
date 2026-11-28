"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useEffect, useState } from "react";
import { api, ok } from "@/lib/api";
import { POSE_LABELS } from "@/lib/photos";
import type { AdminUser } from "./admin-users";
import { Button, ErrorText, Field, Textarea } from "./ui";

type AdminPhoto = InferResponseType<(typeof api.admin.users)[":id"]["photos"]["$get"], 200>["photos"][number];

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const statusLabels: Record<AdminPhoto["status"], string> = {
  ready: "Visible",
  removed: "Removed",
  quarantined: "Quarantined",
};

/**
 * An account's progress photos, for acting on a report: details by default,
 * the image only on request (and every view is logged). Quarantined photos
 * are preserved but never shown, here or anywhere.
 */
export function AdminPhotos({ user }: { user: AdminUser }) {
  const query = useQuery({
    queryKey: ["admin", "photos", user.id],
    queryFn: async () => (await ok(api.admin.users[":id"].photos.$get({ param: { id: user.id } }))).json(),
  });
  const photos = query.data?.photos;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Progress photos</h2>
      {query.isError && <ErrorText>Could not load photos.</ErrorText>}
      {photos?.length === 0 && <p className="text-sm text-muted">None.</p>}
      {photos && photos.length > 0 && (
        <>
          <p className="text-sm text-muted">
            Photos are private to their owner. Open one only to act on a report; each view is recorded in the
            account&apos;s history. Quarantine anything that may be illegal: it is kept as evidence, hidden from
            everyone including its owner, and the account is put under legal hold.
          </p>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {photos.map((p) => (
              <li key={p.id} className="p-3">
                <PhotoRow photo={p} userId={user.id} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function PhotoRow({ photo, userId }: { photo: AdminPhoto; userId: string }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<"remove" | "quarantine" | "restore">();
  const [reason, setReason] = useState("");
  const [imageUrl, setImageUrl] = useState<string>();
  useEffect(() => () => void (imageUrl && URL.revokeObjectURL(imageUrl)), [imageUrl]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "photos", userId] });
    queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
  };
  const view = useMutation({
    mutationFn: async () => {
      const res = await ok(api.admin.photos[":id"].image.$get({ param: { id: photo.id } }));
      return URL.createObjectURL(await res.blob());
    },
    onSuccess: (url) => {
      setImageUrl(url);
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
  });
  const act = useMutation({
    mutationFn: async () => {
      const param = { id: photo.id };
      if (form === "restore") return (await ok(api.admin.photos[":id"].restore.$post({ param, json: { reason } }))).json();
      return (
        await ok(api.admin.photos[":id"].remove.$post({ param, json: { reason, quarantine: form === "quarantine" } }))
      ).json();
    },
    onSuccess: () => {
      setForm(undefined);
      setReason("");
      setImageUrl(undefined);
      refresh();
    },
  });

  const deleted = photo.deletedAt !== null;
  const viewable = photo.status !== "quarantined" && !deleted;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-mono text-xs text-muted">{photo.id.slice(0, 8)}</span>
        <span>{POSE_LABELS[photo.pose]}</span>
        <span className="text-muted">Uploaded {timeFormat.format(new Date(photo.createdAt))}</span>
        <span className={photo.status === "ready" ? "text-muted" : "font-medium text-danger"}>
          {statusLabels[photo.status]}
          {deleted && " · deleted by user"}
        </span>
        <span className="ml-auto flex gap-1">
          {viewable && !imageUrl && (
            <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={view.isPending} onClick={() => view.mutate()}>
              {view.isPending ? "Opening…" : "View"}
            </Button>
          )}
          {!form && !deleted && photo.status === "ready" && (
            <>
              <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setForm("remove")}>
                Remove
              </Button>
              <Button variant="danger" className="px-2.5 py-1 text-xs" onClick={() => setForm("quarantine")}>
                Quarantine
              </Button>
            </>
          )}
          {!form && !deleted && photo.status !== "ready" && (
            <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setForm("restore")}>
              Restore
            </Button>
          )}
        </span>
      </div>
      {photo.statusReason && photo.status !== "ready" && (
        <p className="text-xs text-muted">
          {photo.statusReason}
          {photo.statusByEmail && ` (${photo.statusByEmail}${photo.statusAt ? `, ${timeFormat.format(new Date(photo.statusAt))}` : ""})`}
        </p>
      )}
      {imageUrl && (
        <div className="flex flex-col items-start gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL of a private image */}
          <img src={imageUrl} alt="Photo under review" className="max-h-96 rounded-lg border border-line" />
          <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setImageUrl(undefined)}>
            Hide
          </Button>
        </div>
      )}
      <ErrorText>{view.isError && "Could not open the photo."}</ErrorText>
      {form && (
        <form
          className="flex flex-col gap-2 rounded-lg border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            act.mutate();
          }}
        >
          <p className="text-sm text-muted">
            {form === "remove" && "The owner sees that the photo was removed, with your reason. The file is kept until they delete it."}
            {form === "quarantine" &&
              "The photo is preserved, served to nobody and hidden from its owner, and the account is put under legal hold. Suspected child sexual abuse material must also be reported to NCMEC's CyberTipline."}
            {form === "restore" && "The photo becomes visible to its owner again. A legal hold placed with a quarantine stays until you lift it."}
          </p>
          <Field label="Reason (recorded in the account's history)">
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />
          </Field>
          <ErrorText>{act.isError && "Could not save. Reload and try again."}</ErrorText>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant={form === "quarantine" ? "danger" : "primary"} disabled={act.isPending || reason.trim().length < 3}>
              {form === "remove" ? "Remove photo" : form === "quarantine" ? "Quarantine photo" : "Restore photo"}
            </Button>
            <Button type="button" variant="secondary" disabled={act.isPending} onClick={() => setForm(undefined)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
