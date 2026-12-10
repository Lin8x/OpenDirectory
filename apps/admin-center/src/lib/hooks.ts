import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { get } from "./api";

/**
 * Scroll a page container back to the top whenever the route changes, so
 * each page opens at its top instead of inheriting the previous page's
 * scroll position. A layout effect runs before any page's own effects, so
 * pages that scroll to an anchor (the Guide's ?s=section) still win.
 * Pass `extra` for in-page navigation that doesn't change the URL.
 */
export function useScrollReset<T extends HTMLElement>(extra?: unknown) {
  const ref = useRef<T>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    ref.current?.scrollTo({ top: 0, left: 0 });
  }, [pathname, extra]);
  return ref;
}

/**
 * Keep the page where it is when a button, tab or filter is clicked.
 * Switching a tab often swaps the content for a short "Loading…" state for
 * a moment; the page gets shorter, the browser clamps the scroll position,
 * and when the content comes back the page is at the top. On every click
 * inside the scroller we pin the content's current height for a moment so
 * nothing collapses, then let go. Route changes still go to the top
 * (useScrollReset), because the pin is dropped when the path changes.
 */
export function useKeepScrollOnClick(scroller: RefObject<HTMLElement | null>, content: RefObject<HTMLElement | null>, holdMs = 1500) {
  const { pathname } = useLocation();
  const timer = useRef<number | undefined>(undefined);
  const release = useCallback(() => {
    window.clearTimeout(timer.current);
    if (content.current) content.current.style.minHeight = "";
  }, [content]);
  useLayoutEffect(() => release, [pathname, release]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onClick = () => {
      const c = content.current;
      if (!c || el.scrollTop === 0) return;
      c.style.minHeight = `${c.offsetHeight}px`;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(release, holdMs);
    };
    el.addEventListener("click", onClick, true);
    return () => { el.removeEventListener("click", onClick, true); release(); };
  }, [scroller, content, holdMs, release]);
}

/** Fetch a GET endpoint, with reload and optional polling. */
export function useQuery<T>(path: string | null, opts: { poll?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async (quiet = false) => {
    if (!path) return;
    const n = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const d = await get<T>(path);
      if (n === seq.current) { setData(d); setError(null); }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!opts.poll || !path) return;
    const t = setInterval(() => void load(true), opts.poll);
    return () => clearInterval(t);
  }, [opts.poll, path, load]);

  return { data, error, loading, reload: () => load(true), setData };
}

export function useLocalStorage<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; }
  });
  useEffect(() => { localStorage.setItem(key, JSON.stringify(v)); }, [key, v]);
  return [v, setV] as const;
}
