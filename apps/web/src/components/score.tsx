/** A 0 to 100 score as a ring with the number inside. */
export function ScoreRing({ score, label, size = 120 }: { score: number; label?: string; size?: number }) {
  const r = 44;
  const around = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={`${score} out of 100${label ? `, ${label}` : ""}`} className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" className="stroke-raised" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          className="stroke-accent"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * around} ${around}`}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-3xl leading-none font-medium tracking-tight">{score}</span>
        {label && <span className="mt-1 text-xs text-muted">{label}</span>}
      </span>
    </div>
  );
}

/** What makes up a score, each part as a bar. */
export function ScoreParts({ parts }: { parts: { key: string; label: string; score: number; detail?: string | null }[] }) {
  return (
    <ul className="flex min-w-0 flex-1 flex-col gap-2.5">
      {parts.map((p) => (
        <li key={p.key} className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span>{p.label}</span>
            <span className="text-right font-mono text-xs text-muted">{p.detail ?? p.score}</span>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden="true">
            <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(2, p.score)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
