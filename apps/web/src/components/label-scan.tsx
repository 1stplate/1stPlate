"use client";

import { useRef } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText } from "@/components/ui";
import type { LabelDraft } from "@/lib/label";
import { useReadLabel, useScanStatus, useSetScans } from "@/lib/scan";

/** Asks the person to turn photo scans on, saying where the photo goes. */
export function ScanOptIn({ what }: { what: string }) {
  const turnOn = useSetScans();
  const sentTo = useScanStatus().data?.sentTo ?? "Anthropic";
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line p-3 text-sm">
      <p>
        {what} The photo is sent to {sentTo} to read and isn&apos;t kept.
      </p>
      <div>
        <Button type="button" variant="secondary" disabled={turnOn.isPending} onClick={() => turnOn.mutate(true)}>
          Turn on photo scans
        </Button>
      </div>
      <ErrorText>{turnOn.isError && "Could not turn it on. Try again."}</ErrorText>
    </div>
  );
}

/** A button that takes a photo (or picks one) and hands over the file, with today's scans left beside it. */
export function PhotoButton({ label, busy, onPhoto }: { label: string; busy?: string; onPhoto: (file: File) => void }) {
  const status = useScanStatus();
  const input = useRef<HTMLInputElement>(null);
  const today = status.data?.today;
  // No limit on the person's own key.
  const left = !today || today.limit === null || status.data?.ownKey ? null : Math.max(0, today.limit - today.used);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="secondary" disabled={Boolean(busy) || left === 0} onClick={() => input.current?.click()} className="flex items-center gap-2">
        <Icon name="camera" size={18} />
        {busy ?? label}
      </Button>
      {left !== null && <span className="text-sm text-muted">{left === 0 ? "No scans left today" : `${left} left today`}</span>}
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPhoto(file);
        }}
      />
    </div>
  );
}

/** Fill a food from a photo of its nutrition label. Shows nothing where scans aren't set up. */
export function LabelScan({ onRead }: { onRead: (draft: LabelDraft) => void }) {
  const status = useScanStatus();
  const read = useReadLabel();

  if (!status.data?.available) return null;
  if (!status.data.enabled) return <ScanOptIn what="Scan the label to fill this in." />;
  return (
    <div className="flex flex-col gap-2">
      <PhotoButton label="Scan label" busy={read.isPending ? "Reading label…" : undefined} onPhoto={(file) => read.mutate(file, { onSuccess: onRead })} />
      <ErrorText>{read.error?.message}</ErrorText>
      {read.isSuccess && <p className="text-sm text-muted">Check the values against the label before saving.</p>}
    </div>
  );
}
