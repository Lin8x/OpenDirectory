import CryptoKit
import Foundation
import Security

/// The Management Server API over HTTPS, with the server certificate pinned
/// by its SHA-256 fingerprint, the same one the Admin Center and agents pin.
/// The app is read-only: after signing in it only sends GET requests.
final class Api: NSObject, URLSessionDelegate {
    struct Failure: LocalizedError {
        let message: String
        var status = 0
        var errorDescription: String? { message }
    }

    let url: URL
    let fingerprint: String
    var token: String?
    /// Set by `probe`: the fingerprint the server presented.
    private(set) var seen: String?
    private var probing = false
    private lazy var session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)

    init(url: URL, fingerprint: String, token: String? = nil) {
        self.url = url
        self.fingerprint = Api.normalize(fingerprint)
        self.token = token
    }

    static func normalize(_ fp: String) -> String {
        var s = fp.trimmingCharacters(in: .whitespaces).lowercased()
        if s.hasPrefix("sha256:") { s.removeFirst(7) }
        return s.replacingOccurrences(of: ":", with: "")
    }

    static func sha256(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              let trust = challenge.protectionSpace.serverTrust,
              let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
              let leaf = chain.first
        else { return completionHandler(.cancelAuthenticationChallenge, nil) }
        let got = Api.sha256(SecCertificateCopyData(leaf) as Data)
        if probing {
            seen = got
            return completionHandler(.cancelAuthenticationChallenge, nil)
        }
        // The certificate is usually self-signed: the fingerprint is the whole check, and it fails closed.
        if got == fingerprint {
            completionHandler(.useCredential, URLCredential(trust: trust))
        } else {
            completionHandler(.cancelAuthenticationChallenge, nil)
        }
    }

    /// The fingerprint a server presents, for trust on first use.
    static func probe(_ url: URL) async throws -> String {
        let a = Api(url: url, fingerprint: "")
        a.probing = true
        _ = try? await a.session.data(from: url.appendingPathComponent("healthz"))
        guard let s = a.seen else { throw Failure(message: "Couldn't reach \(url.absoluteString).") }
        return s
    }

    private func call(_ method: String, _ path: String, body: [String: Any]? = nil) async throws -> Data {
        var r = URLRequest(url: URL(string: url.absoluteString + "/api/v1" + path)!)
        r.httpMethod = method
        r.timeoutInterval = 30
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        if let t = token { r.setValue("Bearer \(t)", forHTTPHeaderField: "Authorization") }
        if let body {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let data: Data
        let resp: URLResponse
        do { (data, resp) = try await session.data(for: r) } catch {
            throw Failure(message: "Couldn't reach the server, or its certificate isn't the one this app trusts. \(error.localizedDescription)")
        }
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code >= 400 {
            let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw Failure(message: msg ?? "The server answered \(code).", status: code)
        }
        return data
    }

    func login(username: String, password: String, otp: String) async throws {
        var b: [String: Any] = ["username": username, "password": password]
        if !otp.isEmpty { b["otp"] = otp }
        let d = try await call("POST", "/auth/login", body: b)
        token = (try JSONSerialization.jsonObject(with: d) as? [String: Any])?["token"] as? String
    }

    func logout() async { _ = try? await call("POST", "/auth/logout", body: [:]) }

    func get<T: Decodable>(_ path: String, as: T.Type) async throws -> T {
        let d = try await call("GET", path)
        return try JSONDecoder().decode(T.self, from: d)
    }
}

// MARK: - API types (only the fields the app shows)

struct Overview: Decodable {
    struct Counts: Decodable {
        var users = 0, users_enabled = 0, admins = 0, groups = 0, ous = 0, endpoints = 0
        var endpoints_online = 0, endpoints_noncompliant = 0, endpoints_stale = 0, policies = 0, jobs_running = 0
    }
    var organization: String?
    var domain: String?
    var counts: Counts
    var recent_activity: [AuditEntry]
}

struct User: Decodable, Identifiable {
    var id: String
    var username: String
    var display_name: String
    var email: String
    var title: String
    var department: String
    var enabled: Bool
    var role: String
    var last_login_at: String?
}

struct Endpoint: Decodable, Identifiable {
    struct Inventory: Decodable { var os_name: String? }
    struct Compliance: Decodable { var state: String }
    var id: String
    var hostname: String
    var os: String
    var agent_version: String
    var online: Bool
    var last_seen_at: String?
    var public_ip: String
    var inventory: Inventory?
    var compliance: [Compliance]
    var noncompliant: Int { compliance.filter { $0.state == "non_compliant" || $0.state == "failed" }.count }
}

struct AuditEntry: Decodable, Identifiable {
    var id: Int64
    var at: String
    var actor: String
    var action: String
    var target: String
    var details: String
}
