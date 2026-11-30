package io.github.lin8x.opendirectory

import org.json.JSONArray
import org.json.JSONObject
import java.net.URL
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/**
 * The Management Server API over HTTPS, with the server certificate pinned
 * by its SHA-256 fingerprint (the same one the Admin Center and agents pin).
 * Read-only: the app only calls GET endpoints after signing in.
 */
class Api(val url: String, val fingerprint: String, var token: String? = null) {
    class Failure(message: String, val status: Int = 0) : Exception(message)

    companion object {
        fun normalize(fp: String) = fp.trim().removePrefix("sha256:").removePrefix("SHA256:").replace(":", "").lowercase()
        fun sha256(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }

        /** The fingerprint a server presents, for trust on first use (shown to the user to confirm). */
        fun probe(url: String): String {
            var seen: String? = null
            val tm = object : X509TrustManager {
                override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
                    seen = chain?.firstOrNull()?.encoded?.let(::sha256)
                }
                override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = throw CertificateException()
                override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
            }
            val c = URL(url.trimEnd('/') + "/healthz").openConnection() as HttpsURLConnection
            c.sslSocketFactory = SSLContext.getInstance("TLS").apply { init(null, arrayOf(tm), null) }.socketFactory
            c.hostnameVerifier = HostnameVerifier { _, _ -> true }
            c.connectTimeout = 10_000
            c.readTimeout = 10_000
            runCatching { c.responseCode }
            c.disconnect()
            return seen ?: throw Failure("Couldn't reach $url")
        }
    }

    private val pinned = object : X509TrustManager {
        override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
            val got = chain?.firstOrNull()?.encoded?.let(::sha256) ?: throw CertificateException("No certificate")
            if (got != normalize(fingerprint)) throw CertificateException("The server's certificate (sha256:$got) isn't the one this app trusts. If the server got a new certificate, sign in again.")
        }
        override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = throw CertificateException()
        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }
    private val factory = SSLContext.getInstance("TLS").apply { init(null, arrayOf(pinned), null) }.socketFactory

    private fun call(method: String, path: String, body: JSONObject? = null): String {
        val c = URL(url.trimEnd('/') + "/api/v1" + path).openConnection() as HttpsURLConnection
        c.sslSocketFactory = factory
        // The certificate is pinned, so the name in it doesn't need to match.
        c.hostnameVerifier = HostnameVerifier { _, _ -> true }
        c.requestMethod = method
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.setRequestProperty("Accept", "application/json")
        token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
        if (body != null) {
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(body.toString().toByteArray()) }
        }
        val code = c.responseCode
        val text = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        if (code >= 400) {
            val msg = runCatching { JSONObject(text).optString("error") }.getOrNull()?.ifEmpty { null } ?: "The server answered $code"
            throw Failure(msg, code)
        }
        return text
    }

    fun login(username: String, password: String, otp: String?): JSONObject {
        val b = JSONObject().put("username", username).put("password", password)
        if (!otp.isNullOrBlank()) b.put("otp", otp.trim())
        val r = JSONObject(call("POST", "/auth/login", b))
        token = r.getString("token")
        return r
    }

    fun logout() = runCatching { call("POST", "/auth/logout", JSONObject()) }
    fun me() = JSONObject(call("GET", "/auth/me"))
    fun overview() = JSONObject(call("GET", "/overview"))
    fun users() = JSONArray(call("GET", "/users"))
    fun endpoints() = JSONArray(call("GET", "/endpoints"))
    fun audit(limit: Int = 100) = JSONArray(call("GET", "/audit?limit=$limit"))
}
