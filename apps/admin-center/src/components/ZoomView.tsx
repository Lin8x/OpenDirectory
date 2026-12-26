// Zoom and pan for a remote screen, on every screen size (like MeshCentral's
// zoom in the remote desktop). The picture is fitted to the window at 100%;
// zooming makes its box larger than the window, and the window scrolls over
// it. The players (stream canvas, noVNC, Guacamole) fit themselves to that
// box, so their pointer maths keep working without any CSS transform.
//
// Mouse: Ctrl+wheel (or a trackpad pinch) zooms at the pointer; the
// scrollbars move around. Touch: pinch to zoom, drag to move around when
// zoomed (or with two fingers at any zoom), tap to click, hold to right-click.
// Touches never reach the players directly; taps and drags are replayed to
// them as mouse events, so all three protocols behave the same.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 6;
const STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6];

export interface ZoomApi {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  /** One remote pixel per screen pixel, if the picture's size is known. */
  actual: () => void;
}

const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** The remote picture's size in pixels: the first canvas in the view. */
function pictureSize(el: HTMLElement): [number, number] | null {
  const c = el.querySelector("canvas");
  return c && c.width > 1 && c.height > 1 ? [c.width, c.height] : null;
}

type Pt = { x: number; y: number };

export const ZoomView = forwardRef<ZoomApi, { children: ReactNode; onZoom: (z: number) => void; input: boolean }>(function ZoomView({ children, onZoom, input }, ref) {
  const outer = useRef<HTMLDivElement>(null);
  const [z, setZ] = useState(1);
  const zRef = useRef(1);
  // Where to keep still while zooming (in the window), applied after render.
  const focal = useRef<{ at: Pt; content: Pt } | null>(null);

  const zoomTo = useCallback((next: number, at?: Pt) => {
    const el = outer.current;
    if (!el) return;
    next = clamp(next);
    const p = at ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    // The content point under `p`, as a fraction of the scrollable area.
    focal.current = { at: p, content: { x: (el.scrollLeft + p.x) / el.scrollWidth, y: (el.scrollTop + p.y) / el.scrollHeight } };
    zRef.current = next;
    setZ(next);
    onZoom(next);
  }, [onZoom]);

  useLayoutEffect(() => {
    const el = outer.current, f = focal.current;
    if (!el || !f) return;
    el.scrollLeft = f.content.x * el.scrollWidth - f.at.x;
    el.scrollTop = f.content.y * el.scrollHeight - f.at.y;
    focal.current = null;
  }, [z]);

  // The window and the picture: the zoomed box keeps the picture's shape, so
  // there are no black bars to move around in.
  const [view, setView] = useState<[number, number]>([0, 0]);
  const [pic, setPic] = useState<[number, number] | null>(null);
  useEffect(() => {
    const el = outer.current!;
    const ro = new ResizeObserver(() => setView([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    const t = setInterval(() => {
      const s = pictureSize(el);
      setPic((p) => (s && (!p || p[0] !== s[0] || p[1] !== s[1]) ? s : p));
    }, 500);
    return () => { ro.disconnect(); clearInterval(t); };
  }, []);
  const fitScale = pic && view[0] ? Math.min(view[0] / pic[0], view[1] / pic[1]) : 0;
  const box = fitScale ? { width: pic![0] * fitScale * z, height: pic![1] * fitScale * z } : { width: `${z * 100}%`, height: `${z * 100}%` };

  useImperativeHandle(ref, () => ({
    zoomIn: () => zoomTo(STEPS.find((s) => s > zRef.current + 0.01) ?? ZOOM_MAX),
    zoomOut: () => zoomTo([...STEPS].reverse().find((s) => s < zRef.current - 0.01) ?? ZOOM_MIN),
    fit: () => zoomTo(1),
    actual: () => {
      const el = outer.current;
      const size = el && pictureSize(el);
      if (!el || !size) return;
      // At 100% the picture is fitted; this undoes the fit.
      const fit = Math.min(el.clientWidth / size[0], el.clientHeight / size[1]);
      zoomTo(1 / fit);
    },
  }), [zoomTo]);

  // Mouse wheel: Ctrl+wheel (and trackpad pinch, which browsers send as
  // Ctrl+wheel) zooms; other wheel turns go to the remote computer, so the
  // view itself mustn't scroll with them.
  useEffect(() => {
    const el = outer.current!;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const r = el.getBoundingClientRect();
        zoomTo(zRef.current * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025)), { x: e.clientX - r.left, y: e.clientY - r.top });
        return;
      }
      e.preventDefault(); // the remote gets it; don't scroll the view
    };
    el.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => el.removeEventListener("wheel", onWheel, { capture: true });
  }, [zoomTo]);

  // Touch gestures.
  useEffect(() => {
    const el = outer.current!;
    const pts = new Map<number, Pt>();
    let start: { p: Pt; t: number; scroll: Pt } | null = null;
    let mode: "none" | "tap" | "pan" | "drag" | "pinch" = "none";
    let pinch: { d: number; z: number; mid: Pt; scroll: Pt } | null = null;
    let hold: ReturnType<typeof setTimeout> | null = null;
    let held = false;
    const local = (e: { clientX: number; clientY: number }): Pt => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    // Replay a mouse action to whatever player is under the point.
    const mouse = (type: "move" | "down" | "up", clientX: number, clientY: number, button = 0) => {
      if (!input) return;
      const target = document.elementFromPoint(clientX, clientY);
      if (!target || !el.contains(target)) return;
      const buttons = type === "up" ? 0 : button === 2 ? 2 : 1;
      const common = { bubbles: true, cancelable: true, composed: true, clientX, clientY, button, buttons, view: window };
      target.dispatchEvent(new PointerEvent(`pointer${type}`, { ...common, pointerType: "mouse", pointerId: 1, isPrimary: true }));
      target.dispatchEvent(new MouseEvent(`mouse${type}`, common));
    };
    const cancelHold = () => { if (hold) clearTimeout(hold); hold = null; };

    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      e.preventDefault();
      e.stopPropagation();
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        start = { p: { x: e.clientX, y: e.clientY }, t: Date.now(), scroll: { x: el.scrollLeft, y: el.scrollTop } };
        mode = "tap";
        held = false;
        cancelHold();
        // Hold still to right-click.
        hold = setTimeout(() => {
          if (mode !== "tap" || !start) return;
          held = true;
          navigator.vibrate?.(15);
          mouse("move", start.p.x, start.p.y);
          mouse("down", start.p.x, start.p.y, 2);
          mouse("up", start.p.x, start.p.y, 2);
        }, 550);
      } else if (pts.size === 2) {
        cancelHold();
        if (mode === "drag" && start) mouse("up", start.p.x, start.p.y);
        const [a, b] = [...pts.values()];
        const mid = local({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zRef.current, mid, scroll: { x: el.scrollLeft, y: el.scrollTop } };
        mode = "pinch";
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || !pts.has(e.pointerId)) return;
      e.preventDefault();
      e.stopPropagation();
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (mode === "pinch" && pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = local({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
        const next = clamp(pinch.z * (d / Math.max(1, pinch.d)));
        // Zoom around the fingers, and move with them.
        const prev = pinch.mid;
        pinch.mid = mid;
        if (Math.abs(next - zRef.current) > 0.001) zoomTo(next, mid);
        requestAnimationFrame(() => { el.scrollLeft -= mid.x - prev.x; el.scrollTop -= mid.y - prev.y; });
        return;
      }
      if (!start || pts.size !== 1) return;
      const dx = e.clientX - start.p.x, dy = e.clientY - start.p.y;
      if (mode === "tap" && Math.hypot(dx, dy) > 8) {
        cancelHold();
        if (held) { mode = "none"; return; }
        // Zoomed in, a drag moves around; at 100% there's nowhere to move, so it drags on the remote screen.
        if (zRef.current > 1.01 || !input) mode = "pan";
        else { mode = "drag"; mouse("move", start.p.x, start.p.y); mouse("down", start.p.x, start.p.y); }
      }
      if (mode === "pan") { el.scrollLeft = start.scroll.x - dx; el.scrollTop = start.scroll.y - dy; }
      else if (mode === "drag") mouse("move", e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || !pts.has(e.pointerId)) return;
      e.preventDefault();
      e.stopPropagation();
      pts.delete(e.pointerId);
      cancelHold();
      if (mode === "tap" && start && !held && e.type === "pointerup") {
        mouse("move", start.p.x, start.p.y);
        mouse("down", start.p.x, start.p.y);
        mouse("up", start.p.x, start.p.y);
      } else if (mode === "drag") mouse("up", e.clientX, e.clientY);
      if (pts.size === 0) { mode = "none"; start = null; pinch = null; }
      else if (mode === "pinch" && pts.size === 1) {
        // One finger left after a pinch: carry on moving around with it.
        const [p] = [...pts.values()];
        start = { p, t: Date.now(), scroll: { x: el.scrollLeft, y: el.scrollTop } };
        mode = "pan";
        pinch = null;
      }
    };
    // Keep touches (and the compatibility mouse events browsers make from
    // them) away from the players' own touch handling.
    const stopTouch = (e: TouchEvent) => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
    const opts = { capture: true, passive: false } as const;
    el.addEventListener("pointerdown", down, opts);
    el.addEventListener("pointermove", move, opts);
    el.addEventListener("pointerup", up, opts);
    el.addEventListener("pointercancel", up, opts);
    for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) el.addEventListener(t, stopTouch, opts);
    return () => {
      cancelHold();
      el.removeEventListener("pointerdown", down, opts);
      el.removeEventListener("pointermove", move, opts);
      el.removeEventListener("pointerup", up, opts);
      el.removeEventListener("pointercancel", up, opts);
      for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) el.removeEventListener(t, stopTouch, opts);
    };
  }, [input, zoomTo]);

  return (
    <div ref={outer} className="absolute inset-0 touch-none overflow-auto overscroll-contain" data-zoom={z.toFixed(2)}>
      <div className="flex min-h-full min-w-full items-center justify-center" style={{ width: "max-content" }}>
        <div className="relative shrink-0" style={box}>{children}</div>
      </div>
    </div>
  );
});

/** Whether this device's main pointer is a finger (phones, tablets). */
export const coarsePointer = () => typeof window !== "undefined" && (!!window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
