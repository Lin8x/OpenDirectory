import Foundation
import Security
import SwiftUI

/// The signed-in server. The URL and pinned fingerprint live in
/// UserDefaults; the session token lives in the Keychain, on this device only.
@MainActor
final class Session: ObservableObject {
    @Published var api: Api?
    @Published var pendingURL = ""
    @Published var pendingFingerprint = ""

    private let defaults = UserDefaults.standard

    init() {
        if let u = defaults.string(forKey: "url"), let url = URL(string: u),
           let fp = defaults.string(forKey: "fingerprint"), let token = Keychain.get("token") {
            api = Api(url: url, fingerprint: fp, token: token)
        }
    }

    var savedURL: String { defaults.string(forKey: "url") ?? "" }
    var savedUser: String { defaults.string(forKey: "username") ?? "" }

    func signedIn(_ a: Api, username: String) {
        defaults.set(a.url.absoluteString, forKey: "url")
        defaults.set(a.fingerprint, forKey: "fingerprint")
        defaults.set(username, forKey: "username")
        if let t = a.token { Keychain.set("token", t) }
        api = a
    }

    func signOut() {
        let a = api
        Task { await a?.logout() }
        Keychain.delete("token")
        api = nil
    }

    /// opendirectory://connect?url=…&fingerprint=… prefills the sign-in screen.
    func open(_ url: URL) {
        guard url.scheme == "opendirectory", url.host == "connect",
              let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems else { return }
        pendingURL = q.first { $0.name == "url" }?.value ?? ""
        pendingFingerprint = q.first { $0.name == "fingerprint" }?.value ?? ""
    }
}

enum Keychain {
    private static func query(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "io.github.lin8x.OpenDirectory", kSecAttrAccount as String: key]
    }

    static func set(_ key: String, _ value: String) {
        delete(key)
        var q = query(key)
        q[kSecValueData as String] = Data(value.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }

    static func get(_ key: String) -> String? {
        var q = query(key)
        q[kSecReturnData as String] = true
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func delete(_ key: String) { SecItemDelete(query(key) as CFDictionary) }
}

func ago(_ iso: String?) -> String {
    guard let iso, !iso.isEmpty else { return "never" }
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let d = f.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
    guard let d else { return iso }
    return RelativeDateTimeFormatter().localizedString(for: d, relativeTo: Date())
}
