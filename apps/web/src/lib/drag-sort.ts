"use client";

import {
  type CSSProperties,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

/** Within this many pixels of the top or bottom of the window, a drag scrolls the page. */
const EDGE = 80;

type Drag = { from: number; to: number; dy: number };

type Start = {
  from: number;
  /** Page y of the pointer when the drag started. */
  startY: number;
  /** Page y of each item's middle when the drag started. */
  mids: number[];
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
 * near the window's edges. `onMove(from, to)` is called on release with the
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

  const dragging = drag !== null;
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

  const end = (commit: boolean) => {
    const d = latest.current;
    start.current = null;
    setDrag(null);
    if (commit && d && d.to !== d.from) onMove(d.from, d.to);
  };

  /** Spread on the drag handle of item `index`. */
  const handle = (index: number) => ({
    style: {
      touchAction: "none",
      cursor: dragging ? "grabbing" : "grab",
    } satisfies CSSProperties,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const rects = items.current.map((el) => el?.getBoundingClientRect());
      const own = rects[index];
      if (!own) return;
      const present = rects.filter((r) => r !== undefined);
      const top = Math.min(...present.map((r) => r.top)) + window.scrollY;
      const bottom = Math.max(...present.map((r) => r.bottom)) + window.scrollY;
      const ownTop = own.top + window.scrollY;
      start.current = {
        from: index,
        startY: e.clientY + window.scrollY,
        mids: rects.map((r) =>
          r ? r.top + window.scrollY + r.height / 2 : Infinity,
        ),
        room: own.height + gap,
        y: e.clientY,
        minDy: top - ownTop,
        maxDy: bottom - (ownTop + own.height),
        top,
        bottom,
      };
      setDrag({ from: index, to: index, dy: 0 });
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (!start.current) return;
      start.current.y = e.clientY;
      follow();
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
  });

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

  return { handle, item, dragging };
}
