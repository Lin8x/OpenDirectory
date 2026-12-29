package dev.opendirectory.agent

import java.io.Closeable
import java.io.DataInputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.security.SecureRandom
import java.util.Base64
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Reaches the Management Server through a tunnel or proxy that replaces its
 * certificate, such as Cloudflare Tunnel (addresses starting with "tunnel+").
 *
 * The app connects to a loopback port here, and each connection is carried
 * in a WebSocket. The usual pinned, mutual TLS runs inside it, so the proxy
 * sees only encrypted bytes. The tunnel's own certificate is checked by
 * Android like any website's. Same protocol as the desktop agent.
 */
class Tunnel(outer: String) : Closeable {
    private val uri = URI(outer.removePrefix(PREFIX))
    private val server = ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"))
    val port: Int get() = server.localPort

    /** Why the tunnel couldn't be opened, when that was the problem. */
    @Volatile var error: String? = null
        private set

    init {
        if (uri.scheme != "https" || uri.host == null) {
            server.close()
            throw IOException("A tunnel address looks like tunnel+https://host")
        }
        daemon {
            while (!server.isClosed) {
                val s = try { server.accept() } catch (e: IOException) { break }
                daemon { carry(s) }
            }
        }
    }

    override fun close() = server.close()

    private fun daemon(f: () -> Unit) = Thread(f).apply { isDaemon = true; start() }

    private fun carry(app: Socket) {
        val ws = try {
            open()
        } catch (e: Exception) {
            error = e.message ?: e.toString()
            app.close()
            return
        }
        error = null
        daemon {
            // Server to app.
            try { receive(DataInputStream(ws.getInputStream().buffered()), app.getOutputStream()) } catch (_: IOException) {} finally { shut(app, ws) }
        }
        try { send(app.getInputStream(), ws.getOutputStream()) } catch (_: IOException) {} finally { shut(app, ws) }
    }

    private fun shut(a: Socket, b: Socket) {
        runCatching { a.close() }
        runCatching { b.close() }
    }

    private fun open(): Socket {
        val port = if (uri.port > 0) uri.port else 443
        val raw = Socket()
        try {
            raw.connect(InetSocketAddress(uri.host, port), 10_000)
            val s = (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(raw, uri.host, port, true) as SSLSocket
            s.sslParameters = s.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
            s.soTimeout = 15_000
            s.startHandshake()
            val key = Base64.getEncoder().encodeToString(ByteArray(16).also { RANDOM.nextBytes(it) })
            val host = if (port == 443) uri.host else "${uri.host}:$port"
            s.outputStream.write(
                ("GET $PATH HTTP/1.1\r\nHost: $host\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n" +
                    "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: $key\r\nUser-Agent: OpenDirectory-Android/${BuildConfig.VERSION_NAME}\r\n\r\n").toByteArray(),
            )
            s.outputStream.flush()
            val status = readHead(s.inputStream).substringBefore("\r\n")
            if (status.split(' ').getOrNull(1) != "101") throw IOException("The tunnel answered \"$status\"")
            s.soTimeout = 60_000
            return s
        } catch (e: Exception) {
            raw.close()
            throw e
        }
    }

    companion object {
        const val PREFIX = "tunnel+"
        private const val PATH = "/agent-tunnel"
        private const val MAX_FRAME = 1L shl 20
        private val RANDOM = SecureRandom()

        /** The response line and headers, one byte at a time so no frame is swallowed. */
        internal fun readHead(i: InputStream): String {
            val sb = StringBuilder()
            while (!sb.endsWith("\r\n\r\n")) {
                val c = i.read()
                if (c < 0 || sb.length > 16_384) throw IOException("The tunnel closed the connection")
                sb.append(c.toChar())
            }
            return sb.toString()
        }

        /** One final frame. Clients must mask what they send (RFC 6455). */
        internal fun frame(opcode: Int, data: ByteArray, n: Int): ByteArray {
            val head = if (n < 126) byteArrayOf((0x80 or opcode).toByte(), (0x80 or n).toByte())
            else byteArrayOf((0x80 or opcode).toByte(), (0x80 or 126).toByte(), (n shr 8).toByte(), n.toByte())
            val mask = ByteArray(4).also { RANDOM.nextBytes(it) }
            val out = ByteArray(head.size + 4 + n)
            head.copyInto(out)
            mask.copyInto(out, head.size)
            for (i in 0 until n) out[head.size + 4 + i] = (data[i].toInt() xor mask[i and 3].toInt()).toByte()
            return out
        }

        private fun send(from: InputStream, to: OutputStream) {
            val buf = ByteArray(16 * 1024)
            while (true) {
                val n = from.read(buf)
                if (n < 0) return
                synchronized(to) { to.write(frame(2, buf, n)); to.flush() }
            }
        }

        internal fun receive(from: DataInputStream, to: OutputStream) {
            while (true) {
                val b0 = from.readUnsignedByte()
                val b1 = from.readUnsignedByte()
                val n = when (val l = b1 and 0x7f) { 126 -> from.readUnsignedShort().toLong(); 127 -> from.readLong(); else -> l.toLong() }
                // Servers never mask; anything else isn't our protocol.
                if (b1 and 0x80 != 0 || n < 0 || n > MAX_FRAME) throw IOException("Unexpected data from the tunnel")
                val data = ByteArray(n.toInt()).also { from.readFully(it) }
                when (b0 and 0x0f) {
                    0, 2 -> { to.write(data); to.flush() }
                    8 -> return
                    // Requests are short, so pings need no answer.
                }
            }
        }
    }
}
