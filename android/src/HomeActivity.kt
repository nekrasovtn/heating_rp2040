package ru.boilernaya.home

import android.annotation.SuppressLint
import android.Manifest.permission
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import org.json.JSONArray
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
import android.util.Base64
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import java.security.SecureRandom

class HomeActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("home", MODE_PRIVATE) }
    private val updates by lazy { Updates(this) }
    private val root by lazy { FrameLayout(this) }
    private var browser: WebView? = null
    private var currentServer=""
    private var files: ValueCallback<Array<Uri>>?=null
    private var notificationOption:CheckBox?=null
    private var connectingHome=false
    private var onWifiPermission: (() -> Unit)?=null
    private var foreground=false
    private val connectivity by lazy { getSystemService(ConnectivityManager::class.java)!! }
    private var lastNetwork:Network?=null
    private var listening=false
    private val changes=object:ConnectivityManager.NetworkCallback(){
        override fun onAvailable(network:Network)=schedule()
        override fun onLost(network:Network)=schedule()
        private fun schedule(){
            root.post {
                if(foreground){
                    root.removeCallbacks(monitor)
                    root.postDelayed(monitor,1200)
                }
            }
        }
    }
    private fun granted(name:String)=checkSelfPermission(name)==PackageManager.PERMISSION_GRANTED
    @Suppress("DEPRECATION")
    private fun wifiName():String? {
        val manager=getSystemService(ConnectivityManager::class.java)?:return null
        if(manager.getNetworkCapabilities(manager.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)!=true)return null
        return try{
            applicationContext.getSystemService(WifiManager::class.java)?.connectionInfo?.ssid
                ?.removeSurrounding("\"")?.takeUnless{it.isBlank() || it=="<unknown ssid>"}
        }catch(_:SecurityException){null}
    }
    private fun route(home:String):String{
        val bound=prefs.getString("connectHome","").orEmpty()
        val subscribed=Server.origin(prefs.getString("external","").orEmpty())
        if (bound.isNotBlank() && subscribed != null) return subscribed
        val ssid=prefs.getString("ssid","").orEmpty()
        val wifi=connectivity.getNetworkCapabilities(connectivity.activeNetwork)
            ?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)==true
        return Server.route(home, prefs.getString("external","").orEmpty(), ssid,
            prefs.getBoolean("away",false),wifi,if(wifi && ssid.isNotBlank())wifiName() else null)
    }
    override fun onResume(){
        super.onResume()
        foreground=true
        NoticeJob.visible=true
        updates.resume()
        listening=runCatching { connectivity.registerDefaultNetworkCallback(changes) }.isSuccess
        root.post(monitor)
    }
    override fun onPause(){
        updates.pause()
        foreground=false
        NoticeJob.visible=false
        if(listening)connectivity.unregisterNetworkCallback(changes)
        root.removeCallbacks(monitor)
        super.onPause()
    }
    private val monitor=object:Runnable{
        override fun run(){
            if(!foreground)return
            root.postDelayed(this,4500)
            val web=browser?:return
            val home=prefs.getString("origin",null)?:return
            val network=connectivity.activeNetwork?:return
            val target=route(home)
            if(web.url?.substringBefore('?')?.substringBefore('#')!=currentServer+Server.START || files!=null)return
            if(currentServer!=target){
                web.evaluateJavascript("window.domCanSwitch?.()===true"){
                    if(it=="true" && foreground && browser===web && files==null &&
                        network==connectivity.activeNetwork && route(home)==target)openHome(target)
                }
                return
            }
            if(lastNetwork!=network){
                web.evaluateJavascript("window.domNetworkChanged?.()===true"){
                    if(it=="true" && browser===web)lastNetwork=network
                }
            }
            if(prefs.getBoolean("notifications",false) && (Build.VERSION.SDK_INT<33 || granted(permission.POST_NOTIFICATIONS))){
                web.evaluateJavascript("window.domTakeAlerts?.()"){
                    if(browser===web && it.startsWith("["))runCatching{
                        val batch=JSONArray(it)
                        for(i in 0 until batch.length())notifyHome(batch.getString(i))
                    }
                }
            }
        }
    }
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
    private fun household() = "${prefs.getInt("residents",3)},${prefs.getInt("kids",1)}"
    private fun authSecret(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = store.getKey("boilernaya_auth", null) as? SecretKey
        if (existing != null) return existing
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder("boilernaya_auth", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
        return generator.generateKey()
    }
    private fun loadAuthTokens(): String {
        val raw = prefs.getString("haAuthTokensEncrypted", "").orEmpty()
        if (raw.isBlank()) return ""
        return runCatching {
            val bytes = Base64.decode(raw, Base64.NO_WRAP)
            val iv = bytes.copyOfRange(0, 12)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, authSecret(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8)
        }.getOrDefault("")
    }
    private fun saveAuthTokens(value: String?) {
        if (value.isNullOrBlank()) { prefs.edit().remove("haAuthTokensEncrypted").apply(); return }
        val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, authSecret(), GCMParameterSpec(128, iv))
        val out = iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        prefs.edit().putString("haAuthTokensEncrypted", Base64.encodeToString(out, Base64.NO_WRAP)).apply()
    }

    private fun playWelcome() {
        if (prefs.getBoolean("onboardingDone", false)) return
        prefs.edit().putBoolean("welcomeShown", true).apply()
        val splash = WebView(this).apply {
            setBackgroundColor(bg)
            settings.javaScriptEnabled = true
            settings.allowFileAccess = true
            loadUrl("file:///android_asset/splash.html")
        }
        root.addView(splash, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.postDelayed({ if (splash.parent === root) { root.removeView(splash); splash.destroy() } }, 3200)
    }

    private fun chooseFamily(first:Boolean=false) {
        var total=prefs.getInt("residents",0)
        var kids=prefs.getInt("kids",0)
        val dialog=android.app.Dialog(this)
        dialog.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)
        val form=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            background=rounded(bg,26)
            setPadding(dp(20),dp(22),dp(20),dp(14))
        }
        fun add(view:View,gap:Int) {
            form.addView(view,LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT).apply{topMargin=dp(gap)})
        }
        fun caption(value:String,size:Int,color:Int)=TextView(this).apply{
            text=value
            textSize=size.toFloat()
            setTextColor(color)
            setLineSpacing(dp(2).toFloat(),1f)
        }
        add(caption("МОЙ ДОМ   /   ПЕРСОНАЖИ",12,accent),0)
        add(caption("Сколько человек живёт в доме?",25,ink),12)
        add(caption("Так мы подберём персонажей для карточки дома. Выбор хранится только на этом телефоне.",15,muted),8)
        val note=caption("",14,muted)
        val updates=mutableListOf<()->Unit>()
        fun redraw(){
            updates.forEach { it() }
            note.text=when {
                total==0 -> "Дом будет без персонажей."
                total>6 -> "Чтобы всем хватило места, жильцы будут выходить по очереди."
                else -> "Изменить выбор можно в «Ещё → Жильцы дома»."
            }
        }
        fun counter(title:String,read:()->Int,limit:()->Int,change:(Int)->Unit): LinearLayout {
            val strip=LinearLayout(this).apply {
                gravity=Gravity.CENTER_VERTICAL
                background=rounded(panel,18)
                setPadding(dp(14),dp(5),dp(5),dp(5))
            }
            strip.addView(caption(title,15,ink),LinearLayout.LayoutParams(0,WRAP_CONTENT,1f))
            val number=caption("",19,ink).apply {
                gravity=Gravity.CENTER
                accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
            }
            for(delta in listOf(-1,1)){
                val key=Button(this).apply {
                    text=if(delta<0)"−" else "+"
                    textSize=22f
                    setTextColor(accent)
                    setPadding(0,0,0,0)
                    background=rounded(bg,15)
                    contentDescription=title+if(delta<0)" — уменьшить" else " — увеличить"
                    setOnClickListener{ change((read()+delta).coerceIn(0,limit()));redraw() }
                }
                strip.addView(key,dp(48),dp(48))
                if(delta<0)strip.addView(number,dp(40),WRAP_CONTENT)
                updates.add {
                    number.text=read().toString()
                    key.isEnabled=read()+delta in 0..limit()
                    key.alpha=if(key.isEnabled)1f else .32f
                }
            }
            add(strip,12)
            return strip
        }
        counter("Всего людей",{total},{12}){total=it;kids=minOf(kids,total)}
        val childCounter=counter("Детей",{kids},{total}){kids=it}
        val hasKids=CheckBox(this).apply {
            text="Есть дети"
            setTextColor(ink)
            isChecked=kids>0
            setOnCheckedChangeListener { _, checked ->
                childCounter.visibility=if(checked) View.VISIBLE else View.GONE
                if(!checked){kids=0;redraw()}
            }
        }
        add(hasKids,8)
        childCounter.visibility=if(kids>0) View.VISIBLE else View.GONE
        redraw()
        add(Button(this).apply {
            text=if(first)"Продолжить" else "Сохранить"
            isAllCaps=false
            textSize=16f
            background=rounded(accent,17)
            setTextColor(bg)
            setOnClickListener {
                prefs.edit().putInt("residents",total).putInt("kids",kids).apply()
                dialog.dismiss()
                browser?.takeIf{it.url?.substringBefore('?')?.substringBefore('#')==currentServer+Server.START}
                    ?.evaluateJavascript("document.documentElement.dataset.household='${household()}';document.querySelector('dom-application')?.render?.()",null)
            }
        },20)
        add(Button(this).apply {
            text=if(first)"Позже" else "Отмена"
            isAllCaps=false
            setTextColor(muted)
            background=rounded(bg,16)
            setOnClickListener { dialog.dismiss() }
        },4)
        dialog.setContentView(ScrollView(this).apply{addView(form)})
        dialog.window?.setBackgroundDrawable(rounded(bg,26))
        dialog.setCanceledOnTouchOutside(!first)
        dialog.show()
        dialog.window?.setLayout(minOf(resources.displayMetrics.widthPixels-dp(24),dp(416)),WRAP_CONTENT)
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
            receiveConnect(link)
        } else if (prefs.getBoolean("rendererFailed", false)) setup(saved.orEmpty(), webError)
        else if (saved != null) openSavedHome(saved) else setup("")
        if (saved == null && !prefs.getBoolean("onboardingDone", false)) playWelcome()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val link=intent.data
        if(intent.action==Intent.ACTION_VIEW && link?.scheme=="boilernaya" && link.host=="connect")receiveConnect(link)
    }

    private fun receiveConnect(link: Uri) {
        val saved=Server.origin(prefs.getString("origin","").orEmpty())
        val pending=Connect.create(link.getQueryParameter("server").orEmpty(),link.getQueryParameter("activation").orEmpty())
        if(pending==null) {
            setup(saved.orEmpty(),"QR не содержит корректный одноразовый код Connect. Создайте новый код.")
            return
        }
        // QR never selects an HA server: activation applies only to the home chosen by the user.
        prefs.edit().putString(Connect.PENDING,pending).apply()
        if(saved==null)setup("","QR сохранён. Один раз подключите домашний HA и войдите администратором — подписка и внешний адрес настроятся автоматически.")
        else openHome(route(saved))
    }

    private fun addSubscription() {
        val input = EditText(this).apply {
            hint = "https://server/connect/home/home-id"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setSingleLine()
            setTextColor(ink)
            setHintTextColor(muted)
        }
        val saved = Server.origin(prefs.getString("origin", "").orEmpty()).orEmpty()
        AlertDialog.Builder(this)
            .setTitle("Добавить подписку")
            .setMessage("Вставьте полную ссылку удалённого доступа из Бойлерной. Одноразовый код активации сюда не вводится.")
            .setView(input)
            .setNegativeButton("Отмена", null)
            .setPositiveButton("Сохранить") { _, _ ->
                val link = runCatching { Uri.parse(input.text.toString().trim()) }.getOrNull()
                val pending = link?.takeIf {
                    it.scheme == "boilernaya" && it.host == "connect"
                }?.let {
                    Connect.create(it.getQueryParameter("server").orEmpty(), it.getQueryParameter("activation").orEmpty())
                }
                val existing = Connect.existingHome(input.text.toString().trim())
                if (existing != null) {
                    prefs.edit().putString("external", existing.first).putString("connectServer", existing.first)
                        .putString("connectHome", existing.second).apply()
                    Toast.makeText(this, "Ссылка подписки сохранена", Toast.LENGTH_LONG).show()
                    if (saved.isNotEmpty()) openSavedHome(saved) else setup("")
                } else if (pending == null) {
                    setup(saved, "Вставьте полную ссылку удалённого доступа вида https://server/connect/home/home-id.")
                } else {
                    prefs.edit().putString(Connect.PENDING, pending).apply()
                    setup(saved, "Ссылка подписки сохранена. Подключите домашний HA и войдите администратором.")
                }
            }
            .show()
    }

    private fun bindConnect(rawEntry: String?) {
        if(connectingHome)return
        val pending=Connect.read(prefs.getString(Connect.PENDING,null)) ?: return
        val entry=Connect.entry(rawEntry,pending.server)
        if(entry==null) {
            Toast.makeText(this,"Бойлерная вернула неверный адрес дома",Toast.LENGTH_LONG).show()
            return
        }
        val homeId=entry.substringAfterLast('/')
        connectingHome=true
        Toast.makeText(this,"Подписка найдена. Настраиваем подключение…",Toast.LENGTH_LONG).show()
        Toast.makeText(this,"Привязываем дом к «Моему дому»…",Toast.LENGTH_SHORT).show()
        Thread {
            try {
                val cookie=Connect.cookie(entry,homeId)
                root.post {
                    if(isFinishing || isDestroyed)return@post
                    CookieManager.getInstance().setCookie(pending.server,cookie) {
                        CookieManager.getInstance().flush()
                        prefs.edit().putString("external",pending.server).putString("connectHome",homeId)
                            .putString("connectServer",pending.server).remove(Connect.PENDING).apply()
                        NoticeJob.sync(this)
                        connectingHome=false
                        Toast.makeText(this,"Дом привязан. Вне дома подключение выполнится автоматически.",Toast.LENGTH_LONG).show()
                        val home=prefs.getString("origin","").orEmpty()
                        if(home.isNotEmpty()) {
                            val target=route(home)
                            openHome(target, if(target==pending.server) homeId else null)
                        }
                    }
                }
            } catch (_: Exception) {
                root.post {
                    connectingHome=false
                    if(!isFinishing && !isDestroyed)Toast.makeText(this,
                        "Не удалось привязать дом. Проверьте сеть и подписку, затем повторите или создайте новый QR.",Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }

    /** Restore the Connect routing cookie before opening a saved home. */
    private fun openSavedHome(home: String) {
        val server = Server.origin(prefs.getString("connectServer", prefs.getString("external", "")).orEmpty())
        val homeId = prefs.getString("connectHome", "").orEmpty()
        if (server == null || runCatching { java.util.UUID.fromString(homeId) }.isFailure) {
            openHome(route(home))
            return
        }
        Thread {
            val cookie = runCatching { Connect.cookie("$server/connect/home/$homeId", homeId) }.getOrNull()
            root.post {
                if (isFinishing || isDestroyed) return@post
                if (cookie == null) {
                    Toast.makeText(this, "Подписка недоступна. Проверьте внешний адрес Connect.", Toast.LENGTH_LONG).show()
                    setup(home, "Не удалось подтвердить подписку Connect.")
                    return@post
                }
                CookieManager.getInstance().setCookie(server, cookie) {
                    CookieManager.getInstance().flush()
                    val target=route(home)
                    openHome(target, if(target==server) homeId else null)
                }
            }
        }.start()
    }
    private fun openSubscription(home: String) {
        val external = Server.origin(prefs.getString("external", "").orEmpty()) ?: return
        val homeId = prefs.getString("connectHome", "").orEmpty()
        if (runCatching { java.util.UUID.fromString(homeId) }.isFailure) return
        Thread {
            val cookie = runCatching { Connect.cookie("$external/connect/home/$homeId", homeId) }.getOrNull()
            root.post {
                if (cookie != null) {
                    CookieManager.getInstance().setCookie(external, cookie) {
                        CookieManager.getInstance().flush()
                        openHome(external,homeId)
                    }
                }
            }
        }.start()
    }

    private fun clearPage() {
        files?.onReceiveValue(null)
        files=null
        onWifiPermission=null
        discovery?.stop()
        discovery = null
        root.removeAllViews()
        browser?.destroy()
        browser = null
    }

    private fun setup(previous: String, error: String? = null) {
        val firstRun = !prefs.getBoolean("onboardingDone", false) && error == null && previous.isBlank()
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
        label("Домашний адрес HA",14,ink,20,true)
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
        fun field(title:String,key:String,example:String):EditText {
            label(title,14,ink,16,true)
            return EditText(this).apply{
                hint=example
                setText(prefs.getString(key,""))
                setSingleLine()
                setTextColor(ink)
                setHintTextColor(muted)
                background=rounded(panel,17)
                setPadding(dp(16),0,dp(16),0)
                textSize=16f
                row(this,8,h=dp(52))
            }
        }
        val external=field("Внешний адрес HA · HTTPS","external","https://home.example.org")
        val network=field("Домашняя сеть Wi-Fi","ssid","Имя сети для автопереключения")
        fun fillNetwork(){
            val name=wifiName()
            if(name!=null)network.setText(name)
            else Toast.makeText(this,"Подключитесь к Wi-Fi и включите точную геолокацию для чтения имени сети.",Toast.LENGTH_LONG).show()
        }
        fun askWifi(done:()->Unit){
            onWifiPermission=done
            requestPermissions(arrayOf(permission.ACCESS_COARSE_LOCATION,permission.ACCESS_FINE_LOCATION),31)
        }
        button("Выбрать текущую сеть"){
            if(granted(permission.ACCESS_FINE_LOCATION))fillNetwork() else askWifi{fillNetwork()}
        }
        label("На мобильном интернете используем внешний адрес. Без имени сети на любом Wi-Fi выбираем домашний адрес. Укажите домашнюю сеть, чтобы на чужом Wi-Fi использовать HTTPS. Android требует точную геолокацию для чтения имени сети.",13,muted,9)
        fun check(text:String,key:String)=CheckBox(this).apply{
            this.text=text
            setTextColor(ink)
            isChecked=prefs.getBoolean(key,false)
            row(this,8)
        }
        val away=check("Всегда использовать внешний адрес","away")
        val notices=check("Уведомления при работе приложения","notifications")
        notificationOption=notices
        if(Build.VERSION.SDK_INT>=33 && !granted(permission.POST_NOTIFICATIONS))notices.isChecked=false
        val background=check("Проверять события в фоне","background")
        background.isEnabled=notices.isChecked
        if (firstRun) {
            external.visibility = View.GONE
            network.visibility = View.GONE
            away.visibility = View.GONE
            notices.visibility = View.GONE
            background.visibility = View.GONE
        }
        label("В фоне нужен вход по HTTPS. При наличии внешнего адреса используется он. Проверка примерно раз в 15 минут, возможны задержки Android.",13,muted,6)
        notices.setOnCheckedChangeListener { _,yes->
            background.isEnabled=yes
            if(!yes)background.isChecked=false
            if(yes && Build.VERSION.SDK_INT>=33 && !granted(permission.POST_NOTIFICATIONS))
                requestPermissions(arrayOf(permission.POST_NOTIFICATIONS),32)
        }
        label(when {
            Connect.read(prefs.getString(Connect.PENDING,null))!=null ->
                "Бойлерная Connect · активация начнётся после входа администратора"
            !prefs.getString("connectHome","").isNullOrEmpty() ->
                "Бойлерная Connect · дом привязан, внешний адрес настроен"
            else -> "Бойлерная Connect · автоматическая настройка по QR"
        },15,muted,14,true)
        button("Добавить подписку") { addSubscription() }
        val warning=label(error.orEmpty(),14,accent,10)
        warning.visibility=if(error==null) View.GONE else View.VISIBLE
        fun connect() {
            val server=Server.origin(address.text.toString())
            if (server==null) {
                warning.text="Укажите адрес HA без пути и пароля. HTTP доступен только для локального адреса."
                warning.visibility=View.VISIBLE
                return
            }
            val remote=external.text.toString().trim()
            val outside=Server.origin(remote)
            val ssid=network.text.toString().trim().removeSurrounding("\"")
            if((remote.isNotEmpty() || ssid.isNotBlank() || away.isChecked) && outside?.startsWith("https://")!=true){
                warning.text="Укажите внешний адрес HTTPS или очистите поля сети и внешнего адреса."
                warning.visibility=View.VISIBLE
                return
            }
            if(background.isChecked && outside==null && !server.startsWith("https://")){
                warning.text="Для фоновой проверки нужен адрес HTTPS. Можно отключить проверку в фоне."
                warning.visibility=View.VISIBLE
                return
            }
            fun saveAndOpen() {
                if(!away.isChecked && ssid.isNotBlank() && !granted(permission.ACCESS_FINE_LOCATION)){
                    askWifi{
                        if(granted(permission.ACCESS_FINE_LOCATION))connect()
                        else { warning.text="Для ручного выбора адреса очистите поле Wi-Fi.";warning.visibility=View.VISIBLE }
                    }
                    return
                }
                prefs.edit().putString("origin",server).putString("external",outside.orEmpty())
                    .putString("ssid",ssid).putBoolean("away",away.isChecked)
                    .putBoolean("background",background.isChecked)
                    .putBoolean("onboardingDone",true)
                    .putBoolean("notifications",notices.isChecked && (Build.VERSION.SDK_INT<33 || granted(permission.POST_NOTIFICATIONS))).apply()
                NoticeJob.sync(this)
                openHome(route(server))
                if (firstRun) root.postDelayed({ chooseFamily(first=true) }, 1400)
            }
            if (server.startsWith("http://") && !firstRun) {
                AlertDialog.Builder(this).setTitle("Подключение без шифрования")
                    .setMessage("$server\\n\\nПри входе данные могут быть перехвачены. Используйте HTTP только в доверенной домашней сети.")
                    .setNegativeButton("Отмена",null)
                    .setPositiveButton("Подключиться") { _,_ -> saveAndOpen() }.show()
            } else saveAndOpen()
        }
        address.setOnEditorActionListener { _,action,_ ->
            if(action==EditorInfo.IME_ACTION_GO) { connect(); true } else false
        }
        button("Подключиться", true) { connect() }
        label("Обновления · developer",16,ink,18,true)
        val auto=check("Автозагрузка обновлений из GitHub","autoUpdate")
        auto.isChecked=prefs.getBoolean("autoUpdate",true)
        val install=check("Устанавливать автоматически при запуске","installOnStart")
        install.isEnabled=auto.isChecked
        auto.setOnCheckedChangeListener{_,yes->
            prefs.edit().putBoolean("autoUpdate",yes).apply()
            install.isEnabled=yes
            if(!yes)install.isChecked=false
        }
        install.setOnCheckedChangeListener{_,yes->
            prefs.edit().putBoolean("installOnStart",yes).apply()
            if(yes && !packageManager.canRequestPackageInstalls()){
                runCatching { startActivity(Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:$packageName"))) }
                    .onFailure{Toast.makeText(this,"Разрешите установку в настройках Android",Toast.LENGTH_LONG).show()}
            }
        }
        label("Установка возможна после разрешения Android. При обновлении приложение закроется.",13,muted,6)
        button("Проверить обновления"){ updates.checkNow(true) }
        val status=label("Ищем Home Assistant в локальной сети…",14,muted,22)
        val results=mutableSetOf<String>()
        val scan=Discovery(getSystemService(NsdManager::class.java)!!) { server ->
            if (results.add(server)) {
                status.text="Найдено в локальной сети"
                button(server) { address.setText(server); address.setSelection(server.length) }
                if ((firstRun || prefs.getString(Connect.PENDING, null) != null) &&
                    Server.origin(prefs.getString("origin", "").orEmpty()) == null &&
                    address.text.isNullOrBlank()) {
                    address.setText(server)
                    address.setSelection(server.length)
                    connect()
                }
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
                        NoticeJob.sync(this@HomeActivity)
                        WebStorage.getInstance().deleteAllData()
                        CookieManager.getInstance().removeAllCookies(null)
                        setup("")
                    }.show()
            }
        }
        label("БОЙЛЕРНАЯ   /   ANDROID   ·   0.6.0",11,muted,26,true).letterSpacing=.10f
    }

    override fun onRequestPermissionsResult(code:Int,permissions:Array<out String>,results:IntArray){
        super.onRequestPermissionsResult(code,permissions,results)
        if(code==31){ val done=onWifiPermission;onWifiPermission=null;done?.invoke() }
        if(code==32 && !granted(permission.POST_NOTIFICATIONS)){
            notificationOption?.isChecked=false
            Toast.makeText(this,"Уведомления Android отключены",Toast.LENGTH_SHORT).show()
        }
    }
    @Deprecated("Activity file picker")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?){
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode!=33)return
        val uri=data?.data?.takeIf{resultCode==RESULT_OK && it.scheme=="content" && runCatching{contentResolver.getType(it)?.startsWith("image/")==true}.getOrDefault(false)}
        files?.onReceiveValue(uri?.let{arrayOf(it)})
        files=null
    }
    private val webError="Не удалось открыть интерфейс. Обновите Android System WebView и повторите подключение."
    private fun openHome(server: String, bootstrapId: String? = null) {
        notificationOption=null
        currentServer=server
        lastNetwork=connectivity.activeNetwork
        clearPage()
        val loading=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER
            setPadding(dp(24),dp(24),dp(24),dp(24))
            setBackgroundColor(bg)
        }
        loading.addView(TextView(this).apply {
            text="Мой дом\\nПодключаемся…\\n$server"
            textSize=20f
            gravity=Gravity.CENTER
            setTextColor(ink)
        },LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT))
        fun loadingButton(text:String, action:()->Unit) = Button(this).apply {
            this.text=text
            isAllCaps=false
            textSize=16f
            setTextColor(ink)
            background=rounded(panel,18)
            setOnClickListener { action() }
            loading.addView(this,LinearLayout.LayoutParams(MATCH_PARENT,dp(54)).apply { topMargin=dp(12) })
        }
        loadingButton("Настройки подключения") {
            setup(prefs.getString("origin",server).orEmpty(), "Проверьте домашний и внешний адрес HA.")
        }
        loadingButton("Добавить подписку") { addSubscription() }
        root.addView(loading,FrameLayout.LayoutParams(MATCH_PARENT,MATCH_PARENT))
        // Paint a native loading screen before cold WebView initialization.
        loading.postOnAnimation {
            loading.post {
                if(!isFinishing && !isDestroyed && loading.parent===root) startBrowser(server,loading,bootstrapId)
            }
        }
    }

    private fun rendererFailed(server: String) {
        prefs.edit().putBoolean("rendererFailed",true).apply()
        setup(prefs.getString("origin",server).orEmpty(), webError)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun startBrowser(server: String, loading: View, bootstrapId: String? = null) {
        val web=try { WebView(this) } catch (_: RuntimeException) { return rendererFailed(server) }
        browser=web
        var bootstrapping=bootstrapId != null && server.startsWith("https://")
        root.addView(web,0,FrameLayout.LayoutParams(MATCH_PARENT,MATCH_PARENT))
        web.setBackgroundColor(bg)
        web.settings.apply {
            javaScriptEnabled=true
            domStorageEnabled=true
            allowFileAccess=false
            allowContentAccess=false
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString += " BoilernayaAndroid/0.6.0"
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false)
        web.webChromeClient=object:WebChromeClient(){
            override fun onShowFileChooser(view:WebView,callback:ValueCallback<Array<Uri>>,params:FileChooserParams):Boolean{
                if(view.url?.substringBefore('?')!=server+Server.START || files!=null || params.mode!=FileChooserParams.MODE_OPEN)return false
                if(params.acceptTypes.none{it.startsWith("image/")})return false
                files=callback
                try{
                    startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply{
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type="image/*"
                    },33)
                }catch(_:android.content.ActivityNotFoundException){files=null;return false}
                return true
            }
        }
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
            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                if (bootstrapping) {
                    val uri=runCatching { Uri.parse(url) }.getOrNull()
                    if (uri != null && same(uri) && uri.path == "/") {
                        bootstrapping=false
                        view.loadUrl(server+Server.START)
                        return
                    }
                }
                super.onPageStarted(view,url,favicon)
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
                if(req.isForMainFrame && req.url.path==Server.PATH+"bind") {
                    view.post { if(browser===view)bindConnect(req.url.getQueryParameter("entry")) }
                    return true
                }
                if(req.isForMainFrame && req.url.path==Server.PATH+"family"){
                    view.post {
                        if(browser===view && view.url?.substringBefore('?')?.substringBefore('#')==server+Server.START)chooseFamily()
                    }
                    return true
                }
                if(req.isForMainFrame && req.url.path==Server.PATH+"settings") {
                    view.post { if(browser===view) setup(prefs.getString("origin",server).orEmpty()) }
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
                val stream=try {
                    val asset=assets.open(name)
                    if(name=="index.html" && req.isForMainFrame)asset.bufferedReader().use {
                        it.readText().replaceFirst("<html ","<html data-household=\"${household()}\" ").byteInputStream()
                    } else asset
                } catch (_: java.io.IOException) { return blocked() }
                return WebResourceResponse(mime,if(mime.startsWith("text/")) "utf-8" else null,
                    200,"OK",mapOf("Cache-Control" to "no-store","X-Content-Type-Options" to "nosniff"),stream)
            }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, failure: WebResourceError) {
                if(req.isForMainFrame) view.post {
                    if(browser===view) {
                        val home = prefs.getString("origin", "").orEmpty()
                        val external = prefs.getString("external", "").orEmpty()
                        if (currentServer == Server.origin(home) && Server.origin(external) != null && !prefs.getString("connectHome", "").isNullOrEmpty()) {
                            openSubscription(home)
                        } else {
                            setup(home, if(failure.errorCode==ERROR_FAILED_SSL_HANDSHAKE) "Не удалось проверить сертификат HTTPS." else "Нет подключения. Проверьте адрес сервера и сеть.")
                        }
                    }
                }
            }
            override fun onReceivedHttpError(view: WebView, req: WebResourceRequest, res: WebResourceResponse) {
                if(req.isForMainFrame && res.statusCode>=400)
                    view.post { if(browser===view) setup(prefs.getString("origin",server).orEmpty(),"Сервер вернул ошибку ${res.statusCode}. Проверьте адрес HA.") }
            }
        }
        val pending=Connect.read(prefs.getString(Connect.PENDING,null))
        val start=when {
            bootstrapping && bootstrapId != null -> "$server/connect/home/$bootstrapId"
            pending == null -> server+Server.START
            else -> server+Server.START+"?connect="+Uri.encode(prefs.getString(Connect.PENDING,""))
        }
        web.loadUrl(start)
        loading.postDelayed({
            if(browser===web && loading.parent===root) rendererFailed(server)
        },12000)
    }

    private fun back() {
        val web=browser ?: return finish()
        val server=prefs.getString("origin","").orEmpty()
        if(web.url?.startsWith(currentServer+Server.START)!=true) return setup(server)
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
            "manifest.webmanifest" to "application/manifest+json", "splash.html" to "text/html", "THIRD-PARTY.txt" to "text/plain",
            "HAWS-LICENSE.md" to "text/plain", "INTER-LICENSE.txt" to "text/plain",
            "LICENSE.txt" to "text/plain", "NOTICE.txt" to "text/plain")
    }
}


























