/** One thing in an ordered list that keeps its id between edits. */
type Row = { id: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** `mine` where it changed since `base`, else `theirs`. */
export const pick = <T>(base: T, mine: T, theirs: T): T => (same(mine, base) ? theirs : mine);

/**
 * Two edits of one list, both made from `base`. Rows added on either side
 * stay, rows deleted on either side go, and a row changed on both is merged
 * by `both`. The order is `mine` if it was reordered here, else `theirs`.
 */
export function mergeRows<T extends Row>(base: T[], mine: T[], theirs: T[], both: (base: T, mine: T, theirs: T) => T): T[] {
  const byId = (rows: T[]) => new Map(rows.map((r) => [r.id, r]));
  const [b, m, t] = [byId(base), byId(mine), byId(theirs)];
  const kept = (id: string) => (m.has(id) && t.has(id)) || !b.has(id);
  const ids = (rows: T[]) => rows.map((r) => r.id);
  const reordered = !same(ids(mine).filter((id) => b.has(id)), ids(base).filter((id) => m.has(id)));
  const [lead, rest] = reordered ? [mine, theirs] : [theirs, mine];
  const order = [...new Set([...ids(lead), ...ids(rest)])].filter(kept);
  return order.map((id) => {
    const [x, y] = [m.get(id), t.get(id)];
    if (!x || !y) return (x ?? y)!;
    return both(b.get(id) ?? y, x, y);
  });
}
