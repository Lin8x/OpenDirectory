// Settings > Appearance > App icon. The choice is kept on this device. In the
// desktop app it changes the window, taskbar or Dock icon (src-tauri/src/icons.rs);
// in a browser it changes the tab icon. Pictures: public/app-icons, exported by
// scripts/icons.sh.
import { invoke } from "@tauri-apps/api/core";
import { isDesktop } from "./api";

export const APP_ICONS = [
  ["default", "Default"], ["dark", "Dark"], ["light", "Light"], ["minimal", "Minimal"],
  ["teal", "Teal"], ["forest", "Forest"], ["sunset", "Sunset"], ["grape", "Grape"],
] as const;
export type AppIcon = (typeof APP_ICONS)[number][0];

/** A saved name this version doesn't have falls back to the default. */
export const knownIcon = (v: string): AppIcon => APP_ICONS.find(([id]) => id === v)?.[0] ?? "default";

/** small: the simpler drawing, for 32 px and below. */
export const iconUrl = (v: AppIcon, small = false) => `/app-icons/${v}${small ? "-small" : ""}.svg`;

export async function applyAppIcon(v: AppIcon): Promise<void> {
  document.querySelector<HTMLLinkElement>("link#app-icon")?.setAttribute("href", iconUrl(v, true));
  if (isDesktop) await invoke("set_app_icon", { variant: v });
}

/** What switching changes on this system, and what it can't change. */
export function iconNote(): string {
  if (!isDesktop) return "Changes the browser tab icon. If you installed the web app, it keeps the icon it was installed with.";
  const ua = navigator.userAgent;
  if (/Windows/.test(ua)) return "Changes the window and taskbar icon while OpenDirectory is open. Windows can't switch the Start menu or a pinned shortcut, so those keep the default icon.";
  if (/Mac OS X/.test(ua)) return "Changes the Dock icon while OpenDirectory is open. Finder and the closed app in the Dock keep the default icon.";
  return "Changes the window and taskbar icon on X11. On Wayland the desktop always shows the installed icon, so it can't be switched there.";
}
