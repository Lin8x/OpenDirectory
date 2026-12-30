import { Navigate, Route, Routes } from "react-router-dom";
import { PrefsProvider, SessionProvider, useLearnMode, useSession } from "./lib/session";
import ClassicShell from "./components/ClassicShell";
import { Loading, ToastProvider } from "./components/ui";
import Shell from "./components/Shell";
import { RemoteSessions } from "./components/SessionTabs";
import { ConnectPage, Frame as CenterFrame, LoginPage, SetupWizard, UnreachablePage } from "./pages/Onboarding";
import { MfaRequired } from "./components/Mfa";
import OperatorConsole from "./pages/Operator";
import Delegation from "./pages/Delegation";
import AccessPolicies from "./pages/AccessPolicies";
import ConditionalAccess from "./pages/ConditionalAccess";
import { BlockedMachine } from "./components/Access";
import Overview from "./pages/Overview";
import Users from "./pages/Users";
import Groups from "./pages/Groups";
import OrgUnits from "./pages/OrgUnits";
import Endpoints from "./pages/Endpoints";
import EndpointDetail from "./pages/EndpointDetail";
import Enrollment from "./pages/Enrollment";
import { InternetAccess, InternetAccessWay } from "./pages/InternetAccess";
import Policies from "./pages/Policies";
import PolicyEditor from "./pages/PolicyEditor";
import Scripts from "./pages/Scripts";
import Patches from "./pages/Patches";
import SecurityAlerts from "./pages/SecurityAlerts";
import AlertPackets from "./pages/AlertPackets";
import Vulnerabilities from "./pages/Vulnerabilities";
import Backups from "./pages/Backups";
import BackupJobEditor from "./components/backups/JobEditor";
import ServerBackupJob from "./components/backups/ServerBackup";
import Mobile from "./pages/Mobile";
import HelpDesk from "./pages/HelpDesk";
import NetworkServices from "./pages/NetworkServices";
import RecycleBin from "./pages/RecycleBin";
import DomainController from "./pages/DomainController";
import Replication from "./pages/Replication";
import ReplicaList from "./pages/ReplicaList";
import PasswordPolicies from "./pages/PasswordPolicies";
import Integrations from "./pages/Integrations";
import Lab, { LiveTopology } from "./pages/Lab";
import ScriptEditor from "./pages/ScriptEditor";
import Audit from "./pages/Audit";
import Learn from "./pages/Learn";
import Guide from "./pages/Guide";
import Settings from "./pages/Settings";
import { UpdatesProvider } from "./lib/updates";
import { WebUpdateBanner } from "./lib/pwa";
import { BrandingProvider } from "./lib/branding";
import { DirectoryLinksProvider } from "./lib/directory";
import { FeatureOff, FeaturesProvider, useFeatures } from "./lib/features";

function Gate() {
  const { phase, me, signOut } = useSession();
  const { ui } = useLearnMode();
  const Frame = ui === "classic" ? ClassicShell : Shell;
  switch (phase) {
    case "loading": return <div className="grid h-full place-items-center"><Loading label="Starting OpenDirectory…" /></div>;
    case "connect": return <ConnectPage />;
    case "unreachable": return <UnreachablePage />;
    case "setup": return <SetupWizard />;
    case "login": return <LoginPage />;
    case "mfa": return <CenterFrame><MfaRequired /></CenterFrame>;
    case "ready":
      if (me?.limit?.level === "blocked") return <CenterFrame><BlockedMachine name={me.limit.machine.key === "unidentified" ? undefined : me.limit.machine.name} onBack={() => void signOut()} /></CenterFrame>;
      // Delegated operators get a console with only what they were given.
      if (me && !me.domain_admin) return <FeaturesProvider><RemoteSessions><OperatorConsole /></RemoteSessions></FeaturesProvider>;
      return (
        <FeaturesProvider>
        <DirectoryLinksProvider>
        <RemoteSessions>
        <Frame>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/users" element={<Users />} />
            <Route path="/groups" element={<Groups />} />
            <Route path="/ous" element={<OrgUnits />} />
            <Route path="/delegation" element={<Delegation />} />
            <Route path="/iam" element={<AccessPolicies />} />
            <Route path="/conditional-access" element={<ConditionalAccess />} />
            <Route path="/endpoints" element={<Endpoints />} />
            <Route path="/mobile" element={<Mobile />} />
            <Route path="/helpdesk" element={<HelpDeskRoute />} />
            <Route path="/endpoints/:id" element={<EndpointDetail />} />
            <Route path="/enroll" element={<Enrollment />} />
            <Route path="/gpos" element={<Policies />} />
            <Route path="/gpos/:id" element={<PolicyEditor />} />
            <Route path="/scripts" element={<Scripts />} />
            <Route path="/patches" element={<Patches />} />
            <Route path="/security-alerts" element={<SecurityAlerts />} />
            <Route path="/security-alerts/:id/packets" element={<AlertPackets />} />
            <Route path="/vulnerabilities" element={<Vulnerabilities />} />
            <Route path="/scripts/:id" element={<ScriptEditor />} />
            <Route path="/audit" element={<Audit />} />
            <Route path="/recycle-bin" element={<RecycleBin />} />
            <Route path="/password-policies" element={<PasswordPolicies />} />
            <Route path="/backups" element={<Backups />} />
            <Route path="/backups/jobs/new" element={<BackupJobEditor />} />
            <Route path="/backups/jobs/:id" element={<BackupJobEditor />} />
            <Route path="/network-services" element={<NetworkServices />} />
            <Route path="/domain-controller" element={<DomainController />} />
            <Route path="/replication" element={<Replication />} />
            <Route path="/replication/backup/:id" element={<ServerBackupJob />} />
            <Route path="/replication/replicas" element={<ReplicaList />} />
            <Route path="/integrations" element={<Integrations />} />
            <Route path="/lab" element={<Lab />} />
            <Route path="/topology" element={<LiveTopology />} />
            <Route path="/learn" element={<Learn />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="/guide/:slug" element={<Guide />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/internet-access" element={<InternetAccess />} />
            <Route path="/internet-access/:kind" element={<InternetAccessWay />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Frame>
        </RemoteSessions>
        </DirectoryLinksProvider>
        </FeaturesProvider>
      );
  }
}

function HelpDeskRoute() {
  const { features } = useFeatures();
  return features.helpdesk ? <HelpDesk /> : <FeatureOff name="Help Desk" />;
}

export default function App() {
  return (
    <PrefsProvider>
      <ToastProvider>
        <UpdatesProvider>
          <SessionProvider>
            <BrandingProvider>
              <Gate />
              <WebUpdateBanner />
            </BrandingProvider>
          </SessionProvider>
        </UpdatesProvider>
      </ToastProvider>
    </PrefsProvider>
  );
}
