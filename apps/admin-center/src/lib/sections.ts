// One color per section, for the icon tiles in the sidebar, card headers and
// empty states. design/icons/sections.json is the one list for every app.
import data from "../../../../design/icons/sections.json";

export const SECTION_COLOR: Record<string, string> = data.sections;
/** Settings cards each have their own color, because they all share one page. */
export const SETTING_COLOR: Record<keyof typeof data.settings, string> = data.settings;

const PAGES: Record<string, string> = {
  users: "Directory", groups: "Directory", ous: "Directory", delegation: "Directory", iam: "Directory", "conditional-access": "Directory", "password-policies": "Directory", "recycle-bin": "Directory",
  endpoints: "Endpoints", mobile: "Endpoints", enroll: "Endpoints", scripts: "Endpoints", patches: "Endpoints", vulnerabilities: "Endpoints", backups: "Endpoints", helpdesk: "Endpoints",
  gpos: "Policy",
  "security-alerts": "Monitoring", topology: "Monitoring", audit: "Monitoring", replication: "Monitoring",
  "domain-controller": "Integrations", integrations: "Integrations",
  "network-services": "Administration", lab: "Administration", settings: "Administration",
};

/** The color of the section a page belongs to, from its path (`/endpoints/123`). */
export function sectionColor(path: string): string {
  return SECTION_COLOR[PAGES[path.split(/[/?]/)[1] ?? ""] ?? ""]!;
}
