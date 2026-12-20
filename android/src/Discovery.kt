package ru.boilernaya.home

import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import java.net.Inet4Address

/** Only browse the service advertised by HA. Never connect without the user's choice. */
@Suppress("DEPRECATION")
class Discovery(private val nsd: NsdManager, private val found: (String) -> Unit) :
    NsdManager.DiscoveryListener {
    private val ui = Handler(Looper.getMainLooper())
    private var stopped = false
    private var resolving = false
    private val queue = ArrayDeque<NsdServiceInfo>()
    private val known = mutableSetOf<String>()

    fun start() {
        runCatching { nsd.discoverServices("_home-assistant._tcp.", NsdManager.PROTOCOL_DNS_SD, this) }
    }
    fun stop() {
        if (stopped) return
        stopped = true
        runCatching { nsd.stopServiceDiscovery(this) }
    }
    override fun onServiceFound(info: NsdServiceInfo) {
        ui.post {
            if (!stopped && known.size < 12 && known.add(info.serviceName)) {
                queue.add(info)
                next()
            }
        }
    }
    private fun next() {
        if (stopped || resolving || queue.isEmpty()) return
        resolving = true
        try {
            nsd.resolveService(queue.removeFirst(), object : NsdManager.ResolveListener {
                override fun onResolveFailed(info: NsdServiceInfo, code: Int) { complete(null) }
                override fun onServiceResolved(info: NsdServiceInfo) { complete(info) }
            })
        } catch (_: RuntimeException) { complete(null) }
    }
    private fun complete(info: NsdServiceInfo?) {
        ui.post {
            resolving = false
            if (stopped) return@post
            if (info != null && info.host is Inet4Address) {
                val host = info.host.hostAddress
                val local = Server.origin("http://$host:${info.port}")
                if (local != null) {
                    val advertised = info.attributes["internal_url"]?.toString(Charsets.UTF_8)
                    found(if (info.port == 443 || advertised?.startsWith("https://") == true)
                        "https://$host:${info.port}" else local)
                }
            }
            next()
        }
    }
    override fun onDiscoveryStarted(type: String) {}
    override fun onDiscoveryStopped(type: String) {}
    override fun onStartDiscoveryFailed(type: String, code: Int) {}
    override fun onStopDiscoveryFailed(type: String, code: Int) {}
    override fun onServiceLost(info: NsdServiceInfo) {}
}
