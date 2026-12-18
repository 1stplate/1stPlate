"use client";

import { useRef } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText } from "@/components/ui";
import type { LabelDraft } from "@/lib/label";
import { useReadLabel, useScanStatus, useSetScans } from "@/lib/scan";

/** Fill a food from a photo of its nutrition label. Shows nothing where scans aren't set up. */
export function LabelScan({ onRead }: { onRead: (draft: LabelDraft) => void }) {
  const status = useScanStatus();
  const turnOn = useSetScans();
  const read = useReadLabel();
  const input = useRef<HTMLInputElement>(null);

  if (!status.data?.available) return null;
  const { enabled, today } = status.data;

  if (!enabled) {
    return (
      <div className="flex flex-col gap-2 rounded-md border border-line p-3 text-sm">
        <p>Scan the label to fill this in. The photo is sent to Anthropic to read and isn&apos;t kept.</p>
        <div>
          <Button type="button" variant="secondary" disabled={turnOn.isPending} onClick={() => turnOn.mutate(true)}>
            Turn on label scans
          </Button>
        </div>
        <ErrorText>{turnOn.isError && "Could not turn it on. Try again."}</ErrorText>
      </div>
    );
  }

  const left = today.limit === null ? null : Math.max(0, today.limit - today.used);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={read.isPending || left === 0}
          onClick={() => input.current?.click()}
          className="flex items-center gap-2"
        >
          <Icon name="camera" size={18} />
          {read.isPending ? "Reading label…" : "Scan label"}
        </Button>
        {left !== null && <span className="text-sm text-muted">{left === 0 ? "No scans left today" : `${left} left today`}</span>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) read.mutate(file, { onSuccess: onRead });
        }}
      />
      <ErrorText>{read.error?.message}</ErrorText>
      {read.isSuccess && <p className="text-sm text-muted">Check the values against the label before saving.</p>}
    </div>
  );
}
