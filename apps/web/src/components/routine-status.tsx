import { type OccurrenceStatus, statusLabels } from "@/lib/schedule";

const styles: Record<OccurrenceStatus, string> = {
  done: "bg-accent-soft text-accent",
  upcoming: "bg-raised text-muted",
  due: "bg-accent text-on-accent",
  overdue: "bg-danger-soft text-danger",
  missed: "bg-raised text-muted line-through",
};

/** A small pill: Done, Upcoming, Due now, Past due or Missed. */
export function RoutineStatus({ status }: { status: OccurrenceStatus }) {
  return (
    <span className={`rounded-full px-2 py-0.5 font-mono text-[0.6875rem] font-medium whitespace-nowrap ${styles[status]}`}>
      {statusLabels[status]}
    </span>
  );
}
