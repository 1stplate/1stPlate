/**
 * The 1stplate mark: a plate seen face-on (weight plate or dinner plate) with
 * the 1 stamped where the bar goes through. The rim takes the text colour and
 * the 1 takes the finish's accent. app/icon.svg and the PNG icons in public/
 * draw the same geometry; keep them in step.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="7" className="fill-raised stroke-line" strokeWidth="1" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M12.75 12.5L16.75 10v12.5" fill="none" className="stroke-accent" strokeWidth="2.75" />
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-base font-semibold tracking-tight">1stplate</span>
    </span>
  );
}
