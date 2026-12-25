package ru.boilernaya.home

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.UUID

/** One-time QR activation data and the authenticated home cookie, without HA credentials. */
object Connect {
    const val PENDING = "pendingConnect"
    private val code = Regex("[A-Za-z0-9_-]{40,128}")

    data class Pending(val server: String, val activation: String)

    fun read(raw: String?): Pending? {
        if (raw == null || raw.length > 4096) return null
        return runCatching {
            val data = JSONObject(raw)
            val server = Server.origin(data.getString("server"))
            val activation = data.getString("activation")
            if (server?.startsWith("https://") == true && code.matches(activation)) Pending(server, activation) else null
        }.getOrNull()
    }

    fun create(server: String, activation: String): String? {
        val origin = Server.origin(server)?.takeIf { it.startsWith("https://") } ?: return null
        if (!code.matches(activation)) return null
        return JSONObject().put("server", origin).put("activation", activation).toString()
    }

    /** Returns a canonical URL only for the Connect server carried by the scanned QR. */
    fun entry(raw: String?, expectedServer: String): String? {
        val uri = runCatching { URI(raw ?: return null) }.getOrNull() ?: return null
        val origin = Server.origin("${uri.scheme}://${uri.rawAuthority}") ?: return null
        val id = runCatching {
            UUID.fromString(uri.rawPath.removePrefix("/connect/home/")).toString()
        }.getOrNull() ?: return null
        if (origin != expectedServer || uri.scheme != "https" || uri.rawQuery != null ||
            uri.rawFragment != null || uri.rawPath != "/connect/home/$id") return null
        return "$origin/connect/home/$id"
    }

    fun existingHome(raw: String): Pair<String, String>? {
        val uri = runCatching { URI(raw.trim()) }.getOrNull() ?: return null
        val origin = Server.origin("${uri.scheme}://${uri.rawAuthority}") ?: return null
        val id = runCatching { UUID.fromString(uri.rawPath.removePrefix("/connect/home/")).toString() }.getOrNull() ?: return null
        if (uri.scheme != "https" || uri.rawPath != "/connect/home/$id" || uri.rawQuery != null || uri.rawFragment != null) return null
        return origin to id
    }

    /** Fetches only the routing cookie. Redirects are disabled, so no credentials leave HA. */
    fun cookie(entry: String, homeId: String): String {
        val connection = URL(entry).openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 15000
            connection.readTimeout = 15000
            connection.requestMethod = "GET"
            connection.setRequestProperty("Accept", "text/plain")
            if (connection.responseCode != 302 || connection.getHeaderField("Location") != "/")
                throw IOException("Сервер не подтвердил привязку дома. Проверьте подписку.")
            val headers = connection.headerFields.orEmpty().entries
                .filter { it.key?.equals("Set-Cookie", ignoreCase = true) == true }
                .flatMap { it.value.orEmpty() }
            val cookie = headers.firstOrNull { it.startsWith("connect_home=$homeId;") }
                ?: throw IOException("Сервер не вернул привязку дома.")
            if (!Regex(";\\s*Secure(?:;|$)", RegexOption.IGNORE_CASE).containsMatchIn(cookie) ||
                !Regex(";\\s*HttpOnly(?:;|$)", RegexOption.IGNORE_CASE).containsMatchIn(cookie))
                throw IOException("Сервер вернул небезопасную привязку дома.")
            return "connect_home=$homeId; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax"
        } finally {
            connection.disconnect()
        }
    }
}

