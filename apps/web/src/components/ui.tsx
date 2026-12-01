import type { ComponentProps, FocusEvent, ReactNode } from "react";
import { DURATION_SUGGESTIONS, formatDuration } from "@/lib/units";

const control =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none " +
  "focus:border-accent disabled:opacity-60";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={`${control} ${props.className ?? ""}`} />;
}

/** Selects a field's text on focus, so typing replaces it. */
export function selectAll(e: FocusEvent<HTMLInputElement>) {
  const input = e.currentTarget;
  // iOS Safari drops a selection made during the focus event itself.
  requestAnimationFrame(() => {
    if (document.activeElement === input) input.select();
  });
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={`${control} ${props.className ?? ""}`} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={`${control} ${props.className ?? ""}`} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

const variants = {
  primary: "bg-accent text-on-accent hover:opacity-90",
  secondary: "border border-line hover:bg-raised",
  danger: "text-danger hover:bg-danger-soft",
};

export function Button({
  variant = "primary",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof variants }) {
  return (
    <button
      {...props}
      className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${variants[variant]} ${props.className ?? ""}`}
    />
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {children}
    </p>
  );
}

/** A page title with an optional mono eyebrow above it and actions to its right. */
export function PageHeader({
  title,
  eyebrow,
  children,
}: {
  title: string;
  eyebrow?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        {eyebrow && <span className="label">{eyebrow}</span>}
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{title}</h1>
      </div>
      {children}
    </header>
  );
}

/**
 * Heading for a section that shows saved values until the user chooses to
 * change them. `onEdit` adds the Edit action; leave it out while editing.
 */
export function SectionHeading({
  title,
  description,
  onEdit,
}: {
  title: string;
  description?: ReactNode;
  onEdit?: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="label">{title}</h2>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="-my-1 flex min-h-9 shrink-0 items-center rounded-md px-3 text-sm font-semibold text-accent hover:bg-raised"
        >
          Edit
        </button>
      )}
    </div>
  );
}

/** Saved values as label and value rows. A null value reads "Not set". */
export function DetailList({ items }: { items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-line rounded-xl border border-line bg-surface">
      {items.map((item) => (
        <div key={item.label} className="flex min-h-12 items-center justify-between gap-4 px-4 py-2.5">
          <dt className="text-sm text-muted">{item.label}</dt>
          <dd className="flex flex-col items-end text-right">
            {item.value === null ? (
              <span className="text-sm text-muted">Not set</span>
            ) : (
              <span className="text-sm font-medium">{item.value}</span>
            )}
            {item.note && <span className="text-xs text-muted">{item.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export const DURATION_LIST_ID = "duration-suggestions";

/**
 * Common times for any input with `list={DURATION_LIST_ID}`: the field stays
 * free text, and browsers offer these as a pick list. Render once per page.
 */
export function DurationSuggestions() {
  return (
    <datalist id={DURATION_LIST_ID}>
      {DURATION_SUGGESTIONS.map((s) => (
        <option key={s} value={formatDuration(s)} />
      ))}
    </datalist>
  );
}
