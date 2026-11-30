// The web console as an installable app (PWA). The service worker in
// public/sw.js caches the console's code so it opens fast and survives a
// flaky connection; directory data always comes live from the server.
//
// When the Management Server is updated, the browser fetches the new worker
// in the background and this shows "Update ready, reload".
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { isDesktop } from "./api";
import { Button } from "../components/ui";
import { t } from "./i18n";

export function WebUpdateBanner() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (isDesktop || !("serviceWorker" in navigator) || import.meta.env.DEV) return;
    let reg: ServiceWorkerRegistration | undefined;
    const watch = (r: ServiceWorkerRegistration) => {
      if (r.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting);
      r.addEventListener("updatefound", () => {
        const w = r.installing;
        w?.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) setWaiting(w);
        });
      });
    };
    // Self-signed certificates make registration fail; the console still works.
    navigator.serviceWorker.register("/sw.js").then((r) => { reg = r; watch(r); }).catch(() => {});
    // Look for a new version every hour while the console stays open.
    const t = setInterval(() => void reg?.update().catch(() => {}), 60 * 60 * 1000);
    let reloading = false;
    const onChange = () => { if (!reloading) { reloading = true; location.reload(); } };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    return () => { clearInterval(t); navigator.serviceWorker.removeEventListener("controllerchange", onChange); };
  }, []);
  if (!waiting) return null;
  return (
    <div role="status" className="material elev-3 fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-2.5 text-sm">
      <span>{t("update.ready")}</span>
      <Button size="sm" variant="primary" icon={<RefreshCw className="size-3.5" />} onClick={() => waiting.postMessage("skip-waiting")}>{t("update.reload")}</Button>
    </div>
  );
}
