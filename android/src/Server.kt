package ru.boilernaya.home

import java.net.URI
import java.util.Locale

/** Only a server origin can be saved. HTTP requires both a LAN address and explicit consent. */
object Server {
    const val PATH = "/boilernaya-android/"
    const val START = PATH + "index.html"
    private val dns = Regex("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
    fun origin(input: String): String? {
        val raw = input.trim()
        if (raw.isEmpty() || raw.length > 320 || raw.any { it <= ' ' || it.code > 126 || it in "\\%?#@" }) return null
        val uri = try { URI(if ("://" in raw) raw else "https://$raw") } catch (_: Exception) { return null }
        val host = uri.host?.lowercase(Locale.ROOT) ?: return null
        val scheme = uri.scheme.lowercase(Locale.ROOT)
        if (scheme !in listOf("https","http") || uri.rawPath !in listOf("","/") ||
            uri.rawAuthority.endsWith(':') || uri.port != -1 && uri.port !in 1..65535) return null
        val ipv6 = host.startsWith('[')
        val v4 = host.split('.')
        val numeric = v4.all { it.toIntOrNull() != null }
        if (!ipv6 && (!v4.all { dns.matches(it) } || host.length > 253)) return null
        if (numeric && (v4.size != 4 || v4.any { it.toInt() !in 0..255 || it != it.toInt().toString() })) return null
        if (scheme == "http" && !local(host, v4, numeric)) return null
        val defaultPort = if (scheme == "https") 443 else 80
        return "$scheme://$host" + if (uri.port in listOf(-1, defaultPort)) "" else ":${uri.port}"
    }
    fun route(home: String, external: String, ssid: String, away: Boolean, wifi: Boolean, connected: String?): String {
        val outside = origin(external)?.takeIf { it.startsWith("https://") } ?: return home
        val useExternal = away || !wifi || (ssid.isNotBlank() && ssid != connected)
        return if (useExternal) outside else home
    }
    private fun local(host: String, parts: List<String>, numeric: Boolean): Boolean {
        if (numeric) {
            val a = parts[0].toInt()
            val b = parts[1].toInt()
            return a == 10 || a == 192 && b == 168 || a == 172 && b in 16..31 || host == "127.0.0.1"
        }
        return host.endsWith(".local") || host.endsWith(".home.arpa") || host == "localhost" ||
            host == "[::1]" || Regex("\\[f[cd][0-9a-f]{2}:.*]").matches(host)
    }
}
