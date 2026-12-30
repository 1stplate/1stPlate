"use client";

import {
  type CSSProperties,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

/** Within this many pixels of the top or bottom of the window, a drag scrolls the page. */
const EDGE = 80;
/** A press becomes a drag after moving this many pixels. */
const SLOP = 4;

/** iOS selects nearby text on a long press unless the touch itself is cancelled; pointer events still fire. */
const cancelTouch = (e: TouchEvent) => e.preventDefault();

type Drag = { from: number; to: number; dy: number };

type Start = {
  from: number;
  /** Page y of the pointer when the drag started. */
  startY: number;
  /** Page y of each item's middle when the drag started. */
  mids: number[];
  /** Page y of each item's top and bottom when the drag started. */
  edges: { top: number; bottom: number }[];
  /** How far the others move to make room: the dragged item's height plus the gap. */
  room: number;
  /** The pointer's latest window y. */
  y: number;
  /** How far the item may move up (negative) and down and stay within the list. */
  minDy: number;
  maxDy: number;
  /** Page y of the list's top and bottom. */
  top: number;
  bottom: number;
};

/**
 * Reorder a vertical list by dragging a handle. Works with touch, mouse and pen
 * (pointer events: HTML drag and drop barely works on phones). While dragging,
 * the item follows the pointer, the others slide aside, and the page scrolls
 * near the window's edges. Items should render short while `dragging`: the list
 * keeps its height and pads its top, so the grabbed one stays under the pointer.
 * `onMove(from, to)` is called on release with the
 * index the item ends up at.
 */
export function useDragSort(
  onMove: (from: number, to: number) => void,
  gap = 12,
) {
  const items = useRef<(HTMLElement | null)[]>([]);
  const start = useRef<Start | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const latest = useRef<Drag | null>(null);
  /** Where a handle was pressed, until it moves far enough to be a drag. */
  const press = useRef<{ index: number; y: number } | null>(null);
  const listEl = useRef<HTMLOListElement | null>(null);
  /** The list's held height and top padding while its items are short. */
  const [fold, setFold] = useState<{ height: number; pad: number } | null>(null);
  const setDrag = useCallback((d: Drag | null) => {
    latest.current = d;
    setDragState(d);
  }, []);

  const follow = useCallback(() => {
    const s = start.current;
    if (!s) return;
    const y = s.y + window.scrollY;
    const to = s.mids.filter((m, i) => i !== s.from && m < y).length;
    const dy = Math.min(s.maxDy, Math.max(s.minDy, y - s.startY));
    setDrag({ from: s.from, to, dy });
  }, [setDrag]);

  const dragging = fold !== null;
  useEffect(() => {
    if (!dragging) return;
    let frame = 0;
    const tick = () => {
      const s = start.current;
      if (!s) return;
      const h = window.innerHeight;
      // Scroll only while the list's end in that direction is out of view.
      const speed =
        s.y < EDGE && window.scrollY > s.top - EDGE
          ? -(EDGE - s.y) / 4
          : s.y > h - EDGE && window.scrollY + h < s.bottom + EDGE
            ? (s.y - (h - EDGE)) / 4
            : 0;
      if (speed) {
        window.scrollBy(0, speed);
        follow();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [dragging, follow]);

  /** Shorten the items, then measure them and start dragging item `index`. */
  const begin = (index: number, el: HTMLElement, pressY: number, y: number) => {
    const height = listEl.current?.offsetHeight ?? 0;
    const before = el.getBoundingClientRect().top;
    flushSync(() => setFold({ height, pad: 0 }));
    const pad = Math.max(0, before - el.getBoundingClientRect().top);
    flushSync(() => setFold({ height, pad }));

    const rects = items.current.map((x) => x?.getBoundingClientRect());
    const own = rects[index];
    if (!own) return setFold(null);
    const present = rects.filter((r) => r !== undefined);
    const top = Math.min(...present.map((r) => r.top)) + window.scrollY;
    const bottom = Math.max(...present.map((r) => r.bottom)) + window.scrollY;
    const ownTop = own.top + window.scrollY;
    start.current = {
      from: index,
      startY: pressY + window.scrollY,
      mids: rects.map((r) => (r ? r.top + window.scrollY + r.height / 2 : Infinity)),
      edges: rects.map((r) => ({ top: (r?.top ?? 0) + window.scrollY, bottom: (r?.bottom ?? 0) + window.scrollY })),
      room: own.height + gap,
      y,
      minDy: top - ownTop,
      maxDy: bottom - (ownTop + own.height),
      top,
      bottom,
    };
    follow();
  };

  const end = (commit: boolean) => {
    press.current = null;
    const s = start.current;
    const d = latest.current;
    if (!s) return;
    start.current = null;
    const moved = commit && d !== null && d.to !== d.from;
    const to = moved ? d.to : s.from;
    // Where the item lands among the short ones: the place it takes, not where the pointer let go.
    const own = s.edges[s.from];
    const landing = (to > s.from ? s.edges[to].bottom - (own.bottom - own.top) : s.edges[to].top) - window.scrollY;
    flushSync(() => {
      setDrag(null);
      setFold(null);
      if (moved) onMove(d.from, d.to);
    });
    // The items are full height again, which may have shifted it: keep it there.
    const shift = (items.current[to]?.getBoundingClientRect().top ?? landing) - landing;
    // A pixel or so is only a divider line that moved, not worth a scroll.
    if (Math.abs(shift) > 2) window.scrollBy(0, shift);
  };

  /** Spread on the drag handle of item `index`. */
  const handle = (index: number) => ({
    ref: (el: HTMLElement | null) => {
      // React's own touch listeners are passive, so they can't cancel.
      el?.addEventListener("touchstart", cancelTouch, { passive: false });
      return () => {
        el?.removeEventListener("touchstart", cancelTouch);
      };
    },
    style: {
      touchAction: "none",
      cursor: dragging ? "grabbing" : "grab",
    } satisfies CSSProperties,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      press.current = { index, y: e.clientY };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (start.current) {
        start.current.y = e.clientY;
        return follow();
      }
      const p = press.current;
      if (!p || Math.abs(e.clientY - p.y) < SLOP) return;
      press.current = null;
      begin(p.index, e.currentTarget, p.y, e.clientY);
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
  });

  /** Spread on the list. */
  const list = {
    ref: listEl,
    // Without this the browser scrolls to make up for the items changing height.
    style: { overflowAnchor: "none", ...(fold && { minHeight: fold.height, paddingTop: fold.pad, userSelect: "none", WebkitUserSelect: "none" }) } satisfies CSSProperties,
  };

  /** Spread on item `index` itself. */
  const item = (index: number) => {
    let style: CSSProperties | undefined;
    if (drag) {
      const room = start.current?.room ?? 0;
      if (index === drag.from) {
        style = {
          transform: `translateY(${drag.dy}px)`,
          position: "relative",
          zIndex: 10,
        };
      } else {
        const shift =
          drag.from < drag.to && index > drag.from && index <= drag.to
            ? -room
            : drag.to < drag.from && index >= drag.to && index < drag.from
              ? room
              : 0;
        style = {
          transform: `translateY(${shift}px)`,
          transition: "transform 150ms ease",
        };
      }
    }
    return {
      ref: (el: HTMLElement | null) => {
        items.current[index] = el;
      },
      style,
      "data-dragging": drag?.from === index || undefined,
    };
  };

  return { list, handle, item, dragging };
}
