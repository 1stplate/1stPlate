import type { ComponentProps, ReactNode } from "react";
import { DURATION_SUGGESTIONS, formatDuration } from "@/lib/units";

const control =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none " +
  "focus:border-accent disabled:opacity-60";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={`${control} ${props.className ?? ""}`} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={`${control} ${props.className ?? ""}`} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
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
