import Foundation
import UIKit

/// In-app updates on iOS. Apple doesn't let an app replace itself, so
/// "Update now" opens whatever installed it:
/// - TestFlight or the App Store, once the app is listed there;
/// - AltStore or SideStore, through the OpenDirectory source, for the
///   sideloaded .ipa;
/// - otherwise the release page with the new .ipa.
///
/// The check reads latest.json from the newest GitHub release, once a day
/// when the app opens (with jitter), or when you tap Check for updates.
@MainActor
final class Updates: ObservableObject {
    static let repo = "Lin8x/OpenDirectory"
    static let altSource = "https://github.com/Lin8x/OpenDirectory/releases/latest/download/altstore-source.json"
    /// Set once the app is on TestFlight / the App Store.
    static let testFlightURL: URL? = nil
    static let appStoreURL: URL? = nil

    @Published var latest: String?
    @Published var notes: String?
    @Published var status = ""
    @Published var checking = false

    private let defaults = UserDefaults.standard
    var interval: String {
        get { defaults.string(forKey: "updates.interval") ?? "daily" }
        set { defaults.set(newValue, forKey: "updates.interval"); objectWillChange.send() }
    }
    var channel: String {
        get { defaults.string(forKey: "updates.channel") ?? "stable" }
        set { defaults.set(newValue, forKey: "updates.channel"); objectWillChange.send() }
    }
    var lastChecked: Date? { defaults.object(forKey: "updates.lastChecked") as? Date }
    var current: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0" }

    /// How this copy was installed, as far as iOS lets an app tell.
    var source: String {
        if Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt" { return "TestFlight" }
        if Self.appStoreURL != nil, Bundle.main.appStoreReceiptURL.map({ FileManager.default.fileExists(atPath: $0.path) }) == true { return "App Store" }
        return "Sideloaded (.ipa)"
    }

    func checkIfDue() async {
        let every: TimeInterval = interval == "weekly" ? 7 * 86400 : 86400
        guard interval != "manual" else { return }
        let jitter = TimeInterval(abs(UIDevice.current.identifierForVendor?.hashValue ?? 0) % 3600)
        if let last = lastChecked, Date().timeIntervalSince(last) < every + jitter { return }
        await check()
    }

    func check() async {
        checking = true
        defer { checking = false }
        let path = channel == "beta" ? "releases/download/beta-channel/latest.json" : "releases/latest/download/latest.json"
        do {
            let (d, _) = try await URLSession.shared.data(from: URL(string: "https://github.com/\(Self.repo)/\(path)")!)
            let j = try JSONSerialization.jsonObject(with: d) as? [String: Any] ?? [:]
            let v = ((j["version"] as? String) ?? "").replacingOccurrences(of: "v", with: "")
            defaults.set(Date(), forKey: "updates.lastChecked")
            if Self.newer(v, than: current) {
                latest = v
                notes = j["notes"] as? String
                status = "Version \(v) is available."
            } else {
                latest = nil
                status = "You're up to date."
            }
        } catch {
            status = "Couldn't check for updates: \(error.localizedDescription)"
        }
    }

    static func newer(_ a: String, than b: String) -> Bool {
        func parts(_ v: String) -> ([Int], String?) {
            let s = v.split(separator: "-", maxSplits: 1).map(String.init)
            return (s[0].split(separator: ".").map { Int($0) ?? 0 }, s.count > 1 ? s[1] : nil)
        }
        guard !a.isEmpty else { return false }
        let (na, pa) = parts(a), (nb, pb) = parts(b)
        for i in 0..<max(na.count, nb.count) {
            let x = i < na.count ? na[i] : 0, y = i < nb.count ? nb[i] : 0
            if x != y { return x > y }
        }
        switch (pa, pb) {
        case (nil, .some): return true
        case let (.some(x), .some(y)): return x > y
        default: return false
        }
    }

    /// Opens the right place to install the update.
    func updateNow() {
        let app = UIApplication.shared
        if source == "TestFlight", let u = Self.testFlightURL { app.open(u); return }
        if source == "App Store", let u = Self.appStoreURL { app.open(u); return }
        let enc = Self.altSource.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? Self.altSource
        for scheme in ["sidestore", "altstore"] {
            if let u = URL(string: "\(scheme)://source?url=\(enc)"), app.canOpenURL(u) { app.open(u); return }
        }
        app.open(URL(string: "https://github.com/\(Self.repo)/releases/latest")!)
    }
}
