import { AI_SHARE, SHARES, type Shares } from "@/lib/people";

/** Checkboxes for what a coach may see. */
export function SharePicker({ value, disabled, onChange }: { value: Shares; disabled?: boolean; onChange: (shares: Shares) => void }) {
  return (
    <fieldset disabled={disabled} className="flex flex-col">
      <legend className="pb-1 text-sm font-medium">What your coach can see</legend>
      {[...SHARES, AI_SHARE].map((s) => (
        <label key={s.id} className="flex min-h-12 cursor-pointer items-center gap-3 py-1.5">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-(--color-accent)"
            checked={value[s.id] ?? false}
            onChange={(e) => onChange({ ...value, [s.id]: e.target.checked })}
          />
          <span className="flex min-w-0 flex-col">
            <span className="text-sm">{s.label}</span>
            <span className="text-xs text-muted">{s.note}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
