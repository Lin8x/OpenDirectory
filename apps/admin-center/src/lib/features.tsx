// Optional Admin Center features (Settings › Features). Server mode turns the
// service desk tools off so only the directory and the server roles show.
// Turning a feature off hides it for everyone; its data stays on the server.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { EyeOff } from "lucide-react";
import { get, put } from "./api";
import { Card, EmptyState } from "../components/ui";

export interface Features {
  /** Help desk tickets and chat. */
  helpdesk: boolean;
}

const ALL_ON: Features = { helpdesk: true };
const CACHE = "od.features";

/** Server mode: every optional feature is off. */
export const isServerMode = (f: Features) => !f.helpdesk;
export const SERVER_MODE: Features = { helpdesk: false };

interface Ctx { features: Features; serverMode: boolean; save: (f: Features) => Promise<void> }
const FeaturesCtx = createContext<Ctx>({ features: ALL_ON, serverMode: false, save: async () => {} });

function cached(): Features {
  try { return { ...ALL_ON, ...JSON.parse(localStorage.getItem(CACHE) ?? "{}") }; } catch { return ALL_ON; }
}

export function FeaturesProvider({ children }: { children: ReactNode }) {
  // Start from the last known value so hidden pages don't flash in on launch.
  const [features, setFeatures] = useState<Features>(cached);
  const keep = useCallback((f: Features) => { setFeatures(f); localStorage.setItem(CACHE, JSON.stringify(f)); }, []);
  useEffect(() => {
    const load = () => get<Features>("/settings/features").then(keep).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [keep]);
  const save = useCallback(async (f: Features) => { keep(await put<Features>("/settings/features", f)); }, [keep]);
  const value = useMemo(() => ({ features, serverMode: isServerMode(features), save }), [features, save]);
  return <FeaturesCtx.Provider value={value}>{children}</FeaturesCtx.Provider>;
}

export const useFeatures = () => useContext(FeaturesCtx);

/** Shown instead of a page whose feature is turned off. */
export function FeatureOff({ name }: { name: string }) {
  const { serverMode } = useFeatures();
  return (
    <Card>
      <EmptyState icon={<EyeOff className="size-5" />} title={`${name} is turned off`}
        body={<>{serverMode ? "This Management Server is in server mode, so the help desk is hidden." : "A Domain Admin turned it off."} Its data is kept. Turn it back on in <Link to="/settings" className="text-accent hover:underline">Settings › Features</Link>.</>} />
    </Card>
  );
}
