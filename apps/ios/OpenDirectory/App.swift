import SwiftUI

@main
struct OpenDirectoryApp: App {
    @StateObject private var session = Session()
    @StateObject private var updates = Updates()

    var body: some Scene {
        WindowGroup {
            Group {
                if let api = session.api { MainView(api: api) } else { SignInView() }
            }
            .environmentObject(session)
            .environmentObject(updates)
            .onOpenURL { session.open($0) }
            .task { await updates.checkIfDue() }
        }
    }
}

struct MainView: View {
    let api: Api
    @StateObject private var browse = Browse()
    var body: some View {
        // The layout follows this window's size, not the device (WindowShape.swift).
        AdaptiveFrame(browse: browse) { d in
            switch d {
            case .overview: OverviewView(api: api)
            case .users: UsersView(api: api)
            case .devices: DevicesView(api: api)
            case .audit: AuditView(api: api)
            case .about: AboutView()
            }
        }
        .environmentObject(browse)
    }
}

/// Loads a value, with pull to refresh and an error message.
struct Loader<T, Content: View>: View {
    let load: () async throws -> T
    @ViewBuilder let content: (T) -> Content
    @State private var value: T?
    @State private var error: String?
    @EnvironmentObject private var session: Session

    var body: some View {
        Group {
            if let value { content(value) }
            else if let error {
                VStack(spacing: 12) {
                    Text(error).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    Button("Try again") { Task { await run() } }
                }.padding()
            } else { ProgressView() }
        }
        .task { await run() }
        .refreshable { await run() }
    }

    func run() async {
        do { value = try await load(); error = nil } catch let e as Api.Failure where e.status == 401 {
            session.signOut()
        } catch { self.error = error.localizedDescription }
    }
}

struct OverviewView: View {
    let api: Api
    var body: some View {
        Loader(load: { try await api.get("/overview", as: Overview.self) }) { o in
            List {
                Section(o.domain ?? "") {
                    stat("Endpoints online", "desktopcomputer", .endpoints, "\(o.counts.endpoints_online) of \(o.counts.endpoints)", o.counts.endpoints_online == o.counts.endpoints ? .green : .blue)
                    stat("Not compliant", "checkmark.shield", .endpoints, "\(o.counts.endpoints_noncompliant)", o.counts.endpoints_noncompliant > 0 ? .red : .green)
                    stat("Not seen for 14 days", "clock", .endpoints, "\(o.counts.endpoints_stale)", nil)
                }
                Section {
                    stat("Users", "person.2", .directory, "\(o.counts.users_enabled) enabled of \(o.counts.users)", nil)
                    stat("Domain Admins", "person.badge.key", .directory, "\(o.counts.admins)", nil)
                    stat("Security groups", "person.3", .directory, "\(o.counts.groups)", nil)
                    stat("Organizational units", "folder", .directory, "\(o.counts.ous)", nil)
                    stat("Group Policy Objects", "doc.text", .policy, "\(o.counts.policies)", nil)
                    stat("Jobs running", "terminal", .endpoints, "\(o.counts.jobs_running)", nil)
                }
                Section("Recent activity") {
                    ForEach(o.recent_activity) { e in AuditRow(e: e) }
                }
            }
            .navigationTitle(o.organization ?? "Directory")
        }
        .navigationTitle("Overview")
    }

    func stat(_ title: String, _ symbol: String, _ section: AppSection, _ value: String, _ color: Color?) -> some View {
        HStack {
            Tile(symbol: symbol, section: section).padding(.trailing, 4)
            Text(title)
            Spacer()
            Text(value).foregroundStyle(.secondary)
            if let color { Circle().fill(color).frame(width: 9, height: 9) }
        }
    }
}

struct UsersView: View {
    let api: Api
    @EnvironmentObject private var browse: Browse
    var body: some View {
        Loader(load: { try await api.get("/users", as: [User].self) }) { users in
            let shown = users.filter { browse.userQuery.isEmpty || "\($0.display_name) \($0.username) \($0.email) \($0.department)".localizedCaseInsensitiveContains(browse.userQuery) }
            List(shown) { u in
                HStack(alignment: .top, spacing: 12) {
                    Avatar(name: u.display_name.isEmpty ? u.username : u.display_name).padding(.top, 2)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack {
                            Text(u.display_name.isEmpty ? u.username : u.display_name)
                            if u.role == "admin" { Text("Admin").font(.caption2).padding(.horizontal, 6).background(.blue.opacity(0.15), in: Capsule()) }
                            if !u.enabled { Text("Disabled").font(.caption2).foregroundStyle(.secondary) }
                        }
                        Text([u.username, u.title, u.department].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(.secondary)
                        Text("Last sign-in \(ago(u.last_login_at))").font(.caption).foregroundStyle(.tertiary)
                    }
                }
            }
            .overlay { if shown.isEmpty { EmptyState(symbol: "person.2", section: .directory, title: users.isEmpty ? "No users yet" : "No users match", message: users.isEmpty ? "Create users in the Admin Center to see them here." : "Try another search.") } }
            .searchable(text: $browse.userQuery)
        }
        .navigationTitle("Users")
    }
}

struct DevicesView: View {
    let api: Api
    @EnvironmentObject private var browse: Browse
    var body: some View {
        Loader(load: { try await api.get("/endpoints", as: [Endpoint].self) }) { list in
            let shown = list.filter { browse.deviceQuery.isEmpty || "\($0.hostname) \($0.inventory?.os_name ?? $0.os) \($0.public_ip)".localizedCaseInsensitiveContains(browse.deviceQuery) }
            List(shown) { e in
                HStack(alignment: .top) {
                    Circle().fill(e.online ? Color.green : Color.gray).frame(width: 9, height: 9).padding(.top, 6)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(e.hostname)
                        Text("\(e.inventory?.os_name ?? e.os) · agent \(e.agent_version)").font(.footnote).foregroundStyle(.secondary)
                        Text(e.online ? "Online" : "Last seen \(ago(e.last_seen_at))").font(.caption).foregroundStyle(.tertiary)
                        if e.noncompliant > 0 { Text("\(e.noncompliant) settings not compliant").font(.caption).foregroundStyle(.red) }
                    }
                }
            }
            .overlay { if shown.isEmpty { EmptyState(symbol: "desktopcomputer", section: .endpoints, title: list.isEmpty ? "No devices yet" : "No devices match", message: list.isEmpty ? "Enroll a computer in the Admin Center to see it here." : "Try another search.") } }
            .searchable(text: $browse.deviceQuery)
        }
        .navigationTitle("Devices")
    }
}

struct AuditRow: View {
    let e: AuditEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(e.action) · \(e.target)")
            Text("\(e.actor), \(ago(e.at))").font(.footnote).foregroundStyle(.secondary)
            if !e.details.isEmpty { Text(e.details).font(.caption).foregroundStyle(.tertiary) }
        }
    }
}

struct AuditView: View {
    let api: Api
    @EnvironmentObject private var browse: Browse
    var body: some View {
        Loader(load: { try await api.get("/audit?limit=200", as: [AuditEntry].self) }) { list in
            let shown = list.filter { browse.auditQuery.isEmpty || "\($0.action) \($0.target) \($0.actor) \($0.details)".localizedCaseInsensitiveContains(browse.auditQuery) }
            List(shown) { AuditRow(e: $0) }
                .overlay { if shown.isEmpty { EmptyState(symbol: "list.bullet.rectangle", section: .monitoring, title: list.isEmpty ? "No entries yet" : "No entries match", message: list.isEmpty ? "Changes to the directory show up here." : "Try another search.") } }
                .searchable(text: $browse.auditQuery)
        }
        .navigationTitle("Audit log")
    }
}

struct AboutView: View {
    @EnvironmentObject private var updates: Updates
    @EnvironmentObject private var session: Session

    var body: some View {
        List {
            Section("App") {
                LabeledContent("Version", value: updates.current)
                LabeledContent("Installed", value: updates.source)
                if let d = updates.lastChecked { LabeledContent("Last checked", value: ago(ISO8601DateFormatter().string(from: d))) }
            }
            Section("Updates") {
                Picker("Check automatically", selection: Binding(get: { updates.interval }, set: { updates.interval = $0 })) {
                    Text("Every day").tag("daily"); Text("Every week").tag("weekly"); Text("Never").tag("manual")
                }
                Picker("Channel", selection: Binding(get: { updates.channel }, set: { updates.channel = $0 })) {
                    Text("Stable").tag("stable"); Text("Beta").tag("beta")
                }
                if let v = updates.latest {
                    Button("Update to \(v)") { updates.updateNow() }
                    if let n = updates.notes { Text(n).font(.footnote).foregroundStyle(.secondary) }
                } else {
                    Button(updates.checking ? "Checking…" : "Check for updates") { Task { await updates.check() } }.disabled(updates.checking)
                }
                if !updates.status.isEmpty { Text(updates.status).font(.footnote).foregroundStyle(.secondary) }
            }
            AppIconSection()
            Section {
                Text("iOS doesn't let apps update themselves. Update opens TestFlight or the App Store once OpenDirectory is listed there, and until then AltStore or SideStore with the OpenDirectory source, so the new version installs in one tap.")
                    .font(.footnote).foregroundStyle(.secondary)
                Text("Every .ipa is listed in the release's signed SHA256SUMS (release key 4B51 2DE1 32A9 FA7A BE6B CD91 43CC 60D1 FA77 EB79). See docs/verify.md.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            if session.api != nil {
                Section { Button("Sign out", role: .destructive) { session.signOut() } }
            }
        }
        .navigationTitle("About and updates")
    }
}

struct SignInView: View {
    @EnvironmentObject private var session: Session
    @State private var url = ""
    @State private var fingerprint = ""
    @State private var username = ""
    @State private var password = ""
    @State private var otp = ""
    @State private var busy = false
    @State private var error: String?
    @State private var confirm: (Api, String)?
    @State private var showAbout = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Sign in to your Management Server to see your directory, devices and audit log. This app is read-only.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                Section("Server") {
                    TextField("https://od.example.com:8443", text: $url).textInputAutocapitalization(.never).keyboardType(.URL).autocorrectionDisabled()
                    TextField("TLS fingerprint (optional)", text: $fingerprint).textInputAutocapitalization(.never).autocorrectionDisabled().font(.system(.footnote, design: .monospaced))
                }
                Section("Account") {
                    TextField("Username", text: $username).textInputAutocapitalization(.never).autocorrectionDisabled().textContentType(.username)
                    SecureField("Password", text: $password).textContentType(.password)
                    TextField("Authenticator code (if used)", text: $otp).keyboardType(.numberPad).textContentType(.oneTimeCode)
                }
                if let error { Section { Text(error).foregroundStyle(.red) } }
                Section {
                    Button(busy ? "Signing in…" : "Sign in") { Task { await signIn() } }.disabled(busy || url.isEmpty || username.isEmpty)
                }
                Section { Button("About and updates") { showAbout = true } }
            }
            .navigationTitle("OpenDirectory")
            .sheet(isPresented: $showAbout) { NavigationStack { AboutView() } }
            .alert("Trust this server?", isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } })) {
                Button("Trust") { if let c = confirm { Task { await finish(c.0) } } }
                Button("Cancel", role: .cancel) { confirm = nil }
            } message: {
                Text("Its certificate fingerprint is\n\nsha256:\(confirm?.1 ?? "")\n\nCompare it with Settings → Server & connection in the Admin Center.")
            }
            .onAppear {
                if url.isEmpty { url = session.pendingURL.isEmpty ? session.savedURL : session.pendingURL }
                if fingerprint.isEmpty { fingerprint = session.pendingFingerprint }
                if username.isEmpty { username = session.savedUser }
            }
        }
    }

    func signIn() async {
        busy = true
        defer { busy = false }
        error = nil
        var s = url.trimmingCharacters(in: .whitespaces)
        if !s.hasPrefix("https://") { s = "https://" + s }
        guard let u = URL(string: s.trimmingCharacters(in: CharacterSet(charactersIn: "/"))) else { error = "That address isn't valid."; return }
        do {
            let seen = try await Api.probe(u)
            let given = Api.normalize(fingerprint)
            if !given.isEmpty && given != seen {
                error = "The server's certificate fingerprint is sha256:\(seen), which doesn't match the one you entered."
                return
            }
            let a = Api(url: u, fingerprint: seen)
            if given.isEmpty { confirm = (a, seen) } else { await finish(a) }
        } catch { self.error = error.localizedDescription }
    }

    func finish(_ a: Api) async {
        confirm = nil
        busy = true
        defer { busy = false }
        do {
            try await a.login(username: username.trimmingCharacters(in: .whitespaces), password: password, otp: otp.trimmingCharacters(in: .whitespaces))
            session.signedIn(a, username: username.trimmingCharacters(in: .whitespaces))
        } catch { self.error = error.localizedDescription }
    }
}
