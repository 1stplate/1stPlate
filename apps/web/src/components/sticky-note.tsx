"use client";

/** The user's note on an exercise, kept between workouts. */
export function StickyNote({ name, value, onChange, onClear }: { name: string; value: string; onChange: (note: string) => void; onClear?: () => void }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-amber-500/15 px-3 py-2">
      <span className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-amber-600">Sticky note</span>
        {value && onClear && (
          <button type="button" className="text-xs text-muted hover:text-foreground" onClick={onClear}>
            Clear
          </button>
        )}
      </span>
      <textarea
        aria-label={`Sticky note for ${name}`}
        value={value}
        maxLength={1000}
        rows={1}
        placeholder="Seat height, grip, cues…"
        onChange={(e) => onChange(e.target.value)}
        className="field-sizing-content resize-none bg-transparent text-sm outline-none placeholder:text-muted"
      />
    </div>
  );
}
