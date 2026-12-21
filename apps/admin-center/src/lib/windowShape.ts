import { useSyncExternalStore } from "react";
import spec from "../../../window-shapes.json";

/**
 * Adaptive layout: the Admin Center picks its layout from the space the
 * window actually has (width and height), never from the device type. The
 * breakpoints live in apps/window-shapes.json, shared with the Android and
 * iOS apps, so every screen switches at the same sizes.
 *
 * The current shape is also written to <html data-shape="…" data-nav="…">,
 * so CSS and the Tailwind variants in index.css (narrow:, medium:, short:,
 * very-short:, very-wide:, nav-bottom:, nav-rail:, nav-sidebar:) follow it.
 */
export type WindowShape = "narrow" | "medium" | "wide" | "very-wide" | "short-wide" | "very-short";
export type NavStyle = "bottom" | "rail" | "sidebar";

export const BREAKPOINTS = spec;

export function shapeOf(width: number, height: number): WindowShape {
  const { width: w, height: h, tall } = spec;
  if (height < h.veryShort) return "very-short";
  if (height < h.short) return "short-wide";
  if (width < w.compact || (width / height <= tall.maxAspect && width < tall.maxWidth)) return "narrow";
  if (width < w.expanded) return "medium";
  if (width < w.extraLarge) return "wide";
  return "very-wide";
}

export function navFor(shape: WindowShape): NavStyle {
  return shape === "narrow" ? "bottom" : shape === "wide" || shape === "very-wide" ? "sidebar" : "rail";
}

export interface WindowState {
  shape: WindowShape;
  nav: NavStyle;
  width: number;
  height: number;
  /** True while an on-screen keyboard covers part of the window. */
  keyboard: boolean;
}

const measure = (): WindowState => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const vv = window.visualViewport;
  // The on-screen keyboard shrinks the visual viewport, not the window, so
  // it never flips the layout while someone is typing.
  const keyboard = !!vv && height - vv.height * vv.scale > 120 && isTyping();
  const shape = shapeOf(width, height);
  return { shape, nav: navFor(shape), width, height, keyboard };
};

const isTyping = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
};

let state: WindowState | null = null;
const listeners = new Set<() => void>();

function apply(next: WindowState) {
  const root = document.documentElement;
  root.dataset.shape = next.shape;
  root.dataset.nav = next.nav;
  root.toggleAttribute("data-keyboard", next.keyboard);
  const vv = window.visualViewport;
  // Height the app may use: above the on-screen keyboard when it's open.
  root.style.setProperty("--app-height", `${Math.round(next.keyboard && vv ? vv.height : next.height)}px`);
}

function update() {
  const next = measure();
  const prev = state;
  state = next;
  apply(next);
  if (!prev || prev.shape !== next.shape || prev.keyboard !== next.keyboard || prev.width !== next.width || prev.height !== next.height) {
    listeners.forEach((l) => l());
  }
  if (next.keyboard && (!prev || !prev.keyboard)) keepFocusVisible();
}

/** Scrolls the focused field above the on-screen keyboard. */
function keepFocusVisible() {
  const a = document.activeElement as HTMLElement | null;
  requestAnimationFrame(() => a?.scrollIntoView?.({ block: "center", behavior: "smooth" }));
}

let installed = false;
/** Starts tracking the window. Called once before the first render, so the first frame already has the right layout. */
export function installWindowShape() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  let frame = 0;
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
  window.addEventListener("resize", schedule);
  window.visualViewport?.addEventListener("resize", schedule);
  document.addEventListener("focusin", schedule);
  document.addEventListener("focusout", schedule);
  update();
}

const subscribe = (l: () => void) => { installWindowShape(); listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => { if (!state) installWindowShape(); return state!; };

/** The window's current shape. Re-renders only when the shape, size or keyboard changes. */
export function useWindowShape(): WindowState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Just the shape, for components that don't care about exact pixels. */
export function useShape(): WindowShape {
  return useSyncExternalStore(subscribe, () => snapshot().shape, () => snapshot().shape);
}
