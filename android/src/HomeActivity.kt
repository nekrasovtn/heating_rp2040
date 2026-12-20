package ru.boilernaya.home

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.net.nsd.NsdManager
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.ViewGroup.LayoutParams.*
import android.view.inputmethod.EditorInfo
import android.webkit.*
import android.widget.*
import java.io.ByteArrayInputStream

class HomeActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("home", MODE_PRIVATE) }
    private val root by lazy { FrameLayout(this) }
    private var browser: WebView? = null
    private var discovery: Discovery? = null
    private val bg = Color.rgb(23,30,38)
    private val accent = Color.rgb(255,162,117)
    private val ink = Color.rgb(243,245,248)
    private val muted = Color.rgb(167,181,194)
    private val panel = Color.rgb(37,47,58)
    private fun dp(value: Int) = (value * resources.displayMetrics.density + .5f).toInt()
    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
    }
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        root.setBackgroundColor(bg)
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { v, insets ->
                val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(i.left,i.top,i.right,i.bottom)
                insets
            }
        }
        setContentView(root)
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(0) { back() }
        }
        val link = intent.data
        val saved = Server.origin(prefs.getString("origin", "") ?: "")
        if (intent.action == Intent.ACTION_VIEW && link?.scheme == "boilernaya" && link.host == "connect") {
            // External links can only fill the form. Never switch accounts or connect on delivery.
            setup(Server.origin(link.getQueryParameter("server") ?: "") ?: saved.orEmpty())
        } else if (prefs.getBoolean("rendererFailed", false)) setup(saved.orEmpty(), webError)
        else if (saved != null) openHome(saved) else setup("")
    }

    private fun clearPage() {
        discovery?.stop()
        discovery = null
        root.removeAllViews()
        browser?.destroy()
        browser = null
    }

    private fun setup(previous: String, error: String? = null) {
        clearPage()
        val scroll = ScrollView(this).apply { isFillViewport = true }
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(24),dp(26),dp(24),dp(24))
        }
        root.addView(scroll, FrameLayout.LayoutParams(
            minOf(resources.displayMetrics.widthPixels,dp(520)), MATCH_PARENT, Gravity.CENTER))
        scroll.addView(column, FrameLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT))
        fun row(view: View, top: Int, w: Int=MATCH_PARENT, h: Int=WRAP_CONTENT) {
            column.addView(view, LinearLayout.LayoutParams(w,h).apply { topMargin=dp(top) })
        }
        fun label(value: String, size: Int, color: Int, top: Int, bold: Boolean=false) =
            TextView(this).apply {
                text = value
                textSize = size.toFloat()
                setTextColor(color)
                setLineSpacing(dp(2).toFloat(),1f)
                if (bold) typeface = Typeface.create("sans-serif-medium",Typeface.NORMAL)
                row(this,top)
            }
        fun button(value: String, primary: Boolean=false, action: () -> Unit) =
            Button(this).apply {
                text=value
                isAllCaps=false
                setTextColor(if (primary) bg else ink)
                textSize=16f
                background=rounded(if (primary) accent else panel,18)
                setOnClickListener { action() }
                row(this,12,h=dp(54))
            }
        val mark = ImageView(this).apply { setImageResource(applicationInfo.icon) }
        row(mark,0,dp(74),dp(74))
        label("Мой дом",36,ink,8,true)
        label("Подключите Home Assistant, чтобы видеть комнаты и управлять устройствами.",16,muted,6)
        label("Адрес сервера",14,ink,32,true)
        val address = EditText(this).apply {
            hint="http://homeassistant.local:8123"
            setText(previous)
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            imeOptions=EditorInfo.IME_ACTION_GO
            setSingleLine()
            setTextColor(ink)
            setHintTextColor(muted)
            textSize=16f
            background=rounded(panel,17)
            setPadding(dp(16),0,dp(16),0)
            setSelection(length())
        }
        row(address,9,h=dp(56))
        val warning=label(error.orEmpty(),14,accent,10)
        warning.visibility=if(error==null) View.GONE else View.VISIBLE
        fun connect() {
            val server=Server.origin(address.text.toString())
            if (server==null) {
                warning.text="Укажите адрес HA без пути и пароля. HTTP доступен только для локального адреса."
                warning.visibility=View.VISIBLE
                return
            }
            fun saveAndOpen() {
                prefs.edit().putString("origin",server).apply()
                openHome(server)
            }
            if (server.startsWith("http://")) {
                AlertDialog.Builder(this).setTitle("Подключение без шифрования")
                    .setMessage("$server\n\nПри входе данные могут быть перехвачены. Используйте HTTP только в доверенной домашней сети.")
                    .setNegativeButton("Отмена",null)
                    .setPositiveButton("Подключиться") { _,_ -> saveAndOpen() }.show()
            } else saveAndOpen()
        }
        address.setOnEditorActionListener { _,action,_ ->
            if(action==EditorInfo.IME_ACTION_GO) { connect(); true } else false
        }
        button("Подключиться", true) { connect() }
        val status=label("Ищем Home Assistant в локальной сети…",14,muted,22)
        val results=mutableSetOf<String>()
        val scan=Discovery(getSystemService(NsdManager::class.java)!!) { server ->
            if (results.add(server)) {
                status.text="Найдено в локальной сети"
                button(server) { address.setText(server); address.setSelection(server.length) }
            }
        }
        discovery=scan
        scan.start()
        status.postDelayed({
            if(discovery===scan) {
                scan.stop()
                if(results.isEmpty())status.text="Сервер не найден автоматически. Введите его адрес выше."
            }
        },10000)
        if (prefs.contains("origin")) label("Забыть сервер и удалить сеансы",15,accent,24).apply {
            minHeight=dp(48)
            gravity=Gravity.CENTER_VERTICAL
            setOnClickListener {
                AlertDialog.Builder(this@HomeActivity).setTitle("Удалить данные входа?")
                    .setMessage("Сеансы на этом телефоне будут удалены. Для отзыва токена на сервере сначала выйдите из профиля в «Ещё».")
                    .setNegativeButton("Отмена",null).setPositiveButton("Удалить") { _,_ ->
                        prefs.edit().clear().apply()
                        WebStorage.getInstance().deleteAllData()
                        CookieManager.getInstance().removeAllCookies(null)
                        setup("")
                    }.show()
            }
        }
        label("БОЙЛЕРНАЯ   /   ANDROID   ·   0.2.1",11,muted,26,true).letterSpacing=.10f
    }

    private val webError="Не удалось открыть интерфейс. Обновите Android System WebView и повторите подключение."
    private fun openHome(server: String) {
        clearPage()
        val loading=TextView(this).apply {
            text="Мой дом\nПодключаемся…"
            textSize=20f
            gravity=Gravity.CENTER
            setTextColor(ink)
            setBackgroundColor(bg)
        }
        root.addView(loading,FrameLayout.LayoutParams(MATCH_PARENT,MATCH_PARENT))
        // Paint a native loading screen before cold WebView initialization.
        loading.postOnAnimation {
            loading.post {
                if(!isFinishing && !isDestroyed && loading.parent===root) startBrowser(server,loading)
            }
        }
    }

    private fun rendererFailed(server: String) {
        prefs.edit().putBoolean("rendererFailed",true).apply()
        setup(server, webError)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun startBrowser(server: String, loading: View) {
        val web=try { WebView(this) } catch (_: RuntimeException) { return rendererFailed(server) }
        browser=web
        root.addView(web,0,FrameLayout.LayoutParams(MATCH_PARENT,MATCH_PARENT))
        web.setBackgroundColor(bg)
        web.settings.apply {
            javaScriptEnabled=true
            domStorageEnabled=true
            allowFileAccess=false
            allowContentAccess=false
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString += " BoilernayaAndroid/0.2.1"
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false)
        web.webChromeClient=WebChromeClient()
        web.webViewClient=object:WebViewClient() {
            private fun same(uri: Uri): Boolean =
                uri.isHierarchical && "${uri.scheme}://${uri.encodedAuthority}"==server
            private fun blocked()=WebResourceResponse("text/plain","utf-8",403,"Forbidden",
                emptyMap(),ByteArrayInputStream(byteArrayOf()))
            override fun onPageCommitVisible(view: WebView, url: String) {
                if(browser===view) {
                    root.removeView(loading)
                    prefs.edit().remove("rendererFailed").apply()
                }
            }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                // A failed renderer cannot be reused. Tear down the old view before retrying.
                if(browser===view) rendererFailed(server)
                return true
            }
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                if (!same(req.url)) {
                    if(req.isForMainFrame) Toast.makeText(this@HomeActivity,"Переход на другой сервер заблокирован",Toast.LENGTH_LONG).show()
                    return true
                }
                if(req.isForMainFrame && req.url.path==Server.PATH+"settings") {
                    view.post { if(browser===view) setup(server) }
                    return true
                }
                return false
            }
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? {
                val uri=req.url
                if (!same(uri)) return blocked()
                val path=uri.encodedPath ?: return blocked()
                if (!path.startsWith(Server.PATH)) return null
                val name=path.removePrefix(Server.PATH)
                val mime=assetsByName[name] ?: return blocked()
                val stream=try { assets.open(name) } catch (_: java.io.IOException) { return blocked() }
                return WebResourceResponse(mime,if(mime.startsWith("text/")) "utf-8" else null,
                    200,"OK",mapOf("Cache-Control" to "no-store","X-Content-Type-Options" to "nosniff"),stream)
            }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, failure: WebResourceError) {
                if(req.isForMainFrame) view.post { if(browser===view) setup(server,
                    if(failure.errorCode==ERROR_FAILED_SSL_HANDSHAKE) "Не удалось проверить сертификат HTTPS."
                    else "Нет подключения. Проверьте адрес сервера и сеть.") }
            }
            override fun onReceivedHttpError(view: WebView, req: WebResourceRequest, res: WebResourceResponse) {
                if(req.isForMainFrame && res.statusCode>=400)
                    view.post { if(browser===view) setup(server,"Сервер вернул ошибку ${res.statusCode}. Проверьте адрес HA.") }
            }
        }
        web.loadUrl(server+Server.START)
        loading.postDelayed({
            if(browser===web && loading.parent===root) rendererFailed(server)
        },60000)
    }

    private fun back() {
        val web=browser ?: return finish()
        val server=prefs.getString("origin","").orEmpty()
        if(web.url?.startsWith(server+Server.START)!=true) return setup(server)
        web.evaluateJavascript("window.domBack ? window.domBack() : 'server'") { result ->
            if (browser===web) when(result) {
                "\"home\"" -> moveTaskToBack(true)
                "\"server\"" -> setup(server)
            }
        }
    }
    @Deprecated("Compatibility with Android 8–12")
    override fun onBackPressed() = back()
    override fun onDestroy() { clearPage(); super.onDestroy() }

    companion object {
        private val assetsByName=mapOf("index.html" to "text/html", "house.js" to "text/javascript",
            "haws.js" to "text/javascript", "connect.js" to "text/javascript", "mark.svg" to "image/svg+xml",
            "inter.woff2" to "font/woff2", "icon-192.png" to "image/png", "icon-512.png" to "image/png",
            "manifest.webmanifest" to "application/manifest+json", "THIRD-PARTY.txt" to "text/plain",
            "HAWS-LICENSE.md" to "text/plain", "INTER-LICENSE.txt" to "text/plain",
            "LICENSE.txt" to "text/plain", "NOTICE.txt" to "text/plain")
    }
}
