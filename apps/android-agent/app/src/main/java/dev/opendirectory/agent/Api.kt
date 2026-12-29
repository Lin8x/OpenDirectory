package dev.opendirectory.agent

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.PrivateKey
import javax.net.ssl.HttpsURLConnection

class ApiException(val status: Int, message: String) : IOException(message)

/**
 * JSON over HTTPS to the Management Server, with failover between its
 * addresses (LAN first, then replicas, then the Internet Gateway). The
 * address that worked last is tried first, and the preferred one at most
 * once an hour, so a phone on mobile data doesn't wait on the office LAN at
 * every check-in.
 */
class Api(private val store: Store, private val identity: () -> Pair<PrivateKey, String>?) {
    private var auth: String? = if (store.enrolled) "Endpoint ${store.endpointId}.${store.secret}" else null

    fun withAuth(a: String?) = apply { auth = a }

    private fun order(n: Int): List<Int> {
        val last = store.lastGood.coerceIn(0, maxOf(n - 1, 0))
        val retryPreferred = last != 0 && System.currentTimeMillis() - store.preferredTriedAt > 60 * 60 * 1000
        if (retryPreferred) store.preferredTriedAt = System.currentTimeMillis()
        val first = if (retryPreferred) listOf(0, last) else listOf(last)
        return first + (0 until n).filter { it !in first }
    }

    fun post(path: String, body: JSONObject, targets: List<Target> = store.targets): JSONObject = postText(path, body.toString(), targets)

    /** For routes that take a JSON array (e.g. /agent/tamper). */
    fun post(path: String, body: org.json.JSONArray): JSONObject = postText(path, body.toString(), store.targets)

    private fun postText(path: String, body: String, targets: List<Target>): JSONObject {
        if (targets.isEmpty()) throw IOException("No Management Server address is configured")
        val errors = mutableListOf<Pair<String, IOException>>()
        for (i in order(targets.size)) {
            try {
                val r = send(targets[i], path, body)
                store.lastGood = i
                return r
            } catch (e: ApiException) {
                throw e // The server answered; another address won't say otherwise.
            } catch (e: IOException) {
                errors += targets[i].url to e
            }
        }
        if (errors.size == 1) throw errors[0].second
        throw IOException("Can't reach the Management Server at any address. " + errors.joinToString("; ") { (url, e) -> "$url: ${e.message}" })
    }

    /**
     * Downloads a file, from the address that answered the last request.
     * Used right after a check-in, so there's no failover here: a failed
     * download is tried again at the next check-in.
     */
    fun getBytes(path: String, limit: Int): ByteArray {
        val t = store.targets.getOrNull(store.lastGood) ?: throw IOException("No Management Server address is configured")
        return request(t, path, null, limit)
    }

    private fun send(t: Target, path: String, body: String): JSONObject {
        val text = String(request(t, path, body, MAX_JSON))
        return if (text.isBlank()) JSONObject() else JSONObject(text)
    }

    /** POSTs [body], or GETs when it's null. */
    private fun request(t: Target, path: String, body: String?, limit: Int): ByteArray {
        if (!t.url.startsWith(Tunnel.PREFIX)) return request(t.url, t, path, body, limit)
        return Tunnel(t.url).use { tunnel ->
            try {
                request("https://127.0.0.1:${tunnel.port}", t, path, body, limit)
            } catch (e: ApiException) {
                throw e
            } catch (e: IOException) {
                throw tunnel.error?.let { IOException("Can't reach the Management Server through ${t.url} ($it)") } ?: e
            }
        }
    }

    private fun request(base: String, t: Target, path: String, body: String?, limit: Int): ByteArray {
        val url = URL("${base.trimEnd('/')}/api/v1$path")
        // The local end of a tunnel is on this phone, never behind a proxy.
        val conn = (if (base == t.url) url.openConnection() else url.openConnection(java.net.Proxy.NO_PROXY)) as HttpURLConnection
        try {
            if (conn is HttpsURLConnection) {
                conn.sslSocketFactory = Tls.context(t.fingerprint, identity()).socketFactory
                // The pinned fingerprint authenticates the server, so the host name
                // doesn't need to be in its certificate (it's usually an IP address).
                conn.hostnameVerifier = javax.net.ssl.HostnameVerifier { _, _ -> true }
            }
            conn.connectTimeout = 10_000
            conn.readTimeout = 30_000
            conn.setRequestProperty("user-agent", "OpenDirectory-Android/${BuildConfig.VERSION_NAME}")
            auth?.let { conn.setRequestProperty("authorization", it) }
            if (body != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("content-type", "application/json")
                conn.outputStream.use { it.write(body.toByteArray()) }
            }
            val code = conn.responseCode
            if (code !in 200..299) {
                val text = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
                val msg = runCatching { JSONObject(text).optString("error") }.getOrNull().orEmpty().ifEmpty { "Server returned $code" }
                throw ApiException(code, msg)
            }
            return conn.inputStream.use { read(it, limit) }
        } finally {
            conn.disconnect()
        }
    }

    private fun read(input: java.io.InputStream, limit: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(64 * 1024)
        while (true) {
            val n = input.read(buf)
            if (n < 0) return out.toByteArray()
            out.write(buf, 0, n)
            if (out.size() > limit) throw IOException("The server's answer is too large")
        }
    }

    private companion object {
        const val MAX_JSON = 32 * 1024 * 1024
    }
}
