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

class HomeActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("home", MODE_PRIVATE) }
    private val updates by lazy { Updates(this) }
    private val root by lazy { FrameLayout(this) }
    private var browser: WebView? = null
    private var vault:SessionVault?=null
    private var currentServer=""
    private var files: ValueCallback<Array<Uri>>?=null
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
    @Volatile private var routingId = 0
    private var checkingRoute = false
    private var fallbackNetwork: Network? = null
    private var manualServer: String? = null
    private var retryLocalAt = 0L
    private fun route(home:String):String{
        val ssid=prefs.getString("ssid","").orEmpty()
        val net=connectivity.activeNetwork
        val wifi=connectivity.getNetworkCapabilities(net)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)==true
        val fallback=net!=null && net==fallbackNetwork && android.os.SystemClock.elapsedRealtime()<retryLocalAt
        return Server.route(home, prefs.getString("external","").orEmpty(), ssid,
            fallback || prefs.getBoolean("away",false),wifi,if(wifi && ssid.isNotBlank())wifiName() else null)
    }

    override fun onRestart(){
        super.onRestart()
        // Returning from the background, not just closing a dialog.
        browser?.takeIf{it.url?.substringBefore('?')?.substringBefore('#')==currentServer+Server.START}
            ?.evaluateJavascript("window.domWidgets=${Widgets.installed(this)};window.dispatchEvent(new Event('boilernaya-foreground'))",null)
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
        Widgets.stop()
        NoticeJob.visible=false
        if(listening)connectivity.unregisterNetworkCallback(changes)
        root.removeCallbacks(monitor)
        super.onPause()
    }
    private val monitor=object:Runnable{
        override fun run(){
            if(!foreground)return
            root.postDelayed(this,4500)
            if(sheets.isNotEmpty())return
            val web=browser?:return
            if(manualServer==currentServer && lastNetwork==connectivity.activeNetwork)return
            if(prefs.getString("inviteTarget",null)==currentServer && prefs.getLong("inviteUntil",0)>System.currentTimeMillis())return
            val home=prefs.getString("origin",null)?:return
            val network=connectivity.activeNetwork?:return
            val target=route(home)
            if(web.url?.substringBefore('?')?.substringBefore('#')!=currentServer+Server.START || files!=null)return
            if(checkingRoute)return
            if(currentServer!=target){
                web.evaluateJavascript("window.domCanSwitch?.()===true"){
                    if(it=="true" && foreground && browser===web && files==null &&
                        network==connectivity.activeNetwork && route(home)==target)openSavedHome(home)
                }
                return
            }
            if(lastNetwork!=network){
                web.evaluateJavascript("window.domNetworkChanged?.()===true"){
                    if(it=="true" && browser===web)lastNetwork=network
                }
            }
            if((prefs.getBoolean("notifications",true) || ConnectJob.fallback(this@HomeActivity)) && (Build.VERSION.SDK_INT<33 || granted(permission.POST_NOTIFICATIONS))){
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
    private val modeName get() = prefs.getString("displayMode","auto").orEmpty()
    private val dark get() = when(modeName) {
        "dark" -> true
        "light" -> false
        else -> resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK ==
            android.content.res.Configuration.UI_MODE_NIGHT_YES
    }
    private val bg get() = if(dark) Color.rgb(19,26,34) else Color.rgb(245,245,242)
    private val accent get() = if(dark) Color.rgb(255,169,121) else Color.rgb(170,64,28)
    private val ink get() = if(dark) Color.rgb(243,245,248) else Color.rgb(32,43,52)
    private val muted get() = if(dark) Color.rgb(172,187,200) else Color.rgb(89,101,110)
    private val panel get() = if(dark) Color.rgb(34,44,55) else Color.WHITE

    @Suppress("DEPRECATION")
    private fun syncDisplay() {
        setTheme(if(dark) android.R.style.Theme_Material_NoActionBar else android.R.style.Theme_Material_Light_NoActionBar)
        root.tag=dark
        root.setBackgroundColor(bg)
        window.statusBarColor=bg
        window.navigationBarColor=bg
        window.decorView.systemUiVisibility=if(dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        browser?.let { web ->
            web.setBackgroundColor(bg)
            if(web.url?.substringBefore('?')?.substringBefore('#')==currentServer+Server.START)
                web.evaluateJavascript("window.domDisplay?.('$modeName',$dark)",null)
        }
    }

    override fun onConfigurationChanged(config: android.content.res.Configuration) {
        super.onConfigurationChanged(config)
        if(modeName=="auto" && root.tag!=dark) {
            syncDisplay()
            sheetSolid=null;sheetInk=null
            refreshSettings?.invoke()
        }
    }

    private fun switchRow(title:String, key:String) = Switch(this).apply {
        text=title
        textSize=16f
        setTextColor(ink)
        switchPadding=dp(14)
        background=frosted()
        minHeight=dp(60)
        setPadding(dp(16),dp(12),dp(16),dp(12))
        isChecked=prefs.getBoolean(key,false)
        trackTintList=android.content.res.ColorStateList.valueOf((muted and 0xffffff) or 0x55000000)
        thumbTintList=android.content.res.ColorStateList(
            arrayOf(intArrayOf(android.R.attr.state_checked),intArrayOf()), intArrayOf(accent,muted))
    }
    private fun dp(value: Int) = (value * resources.displayMetrics.density + .5f).toInt()
    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
    }
    private fun household() = "${prefs.getInt("residents",0)},${prefs.getInt("kids",0)}"
    private fun authSecret(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = store.getKey("boilernaya_auth", null) as? SecretKey
        if (existing != null) return existing
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder("boilernaya_auth", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
        return generator.generateKey()
    }
    private fun readInvitation(): String {
        if (prefs.getLong("inviteUntil",0) < System.currentTimeMillis()) {
            if(prefs.contains("inviteEncrypted"))storeInvitation(null)
            return ""
        }
        val raw = prefs.getString("inviteEncrypted", "").orEmpty()
        if (raw.isBlank()) return ""
        return runCatching {
            val bytes = Base64.decode(raw, Base64.NO_WRAP)
            val iv = bytes.copyOfRange(0, 12)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, authSecret(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8)
        }.getOrDefault("")
    }
    private fun storeInvitation(value: String?) {
        if (value.isNullOrBlank()) { prefs.edit().remove("inviteEncrypted").remove("inviteTarget").remove("inviteUntil").apply(); return }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, authSecret())
        val out = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        prefs.edit().remove("inviteTarget").putLong("inviteUntil",System.currentTimeMillis()+7*86400000L).putString("inviteEncrypted", Base64.encodeToString(out, Base64.NO_WRAP)).apply()
    }

    private var welcome:WebView?=null
    @SuppressLint("SetJavaScriptEnabled")
    private fun playWelcome(){
        clearPage()
        setupStep="welcome"
        val splash=try{WebView(this)}catch(_:RuntimeException){
            return setup("",webError)
        }
        welcome=splash
        val page="file:///android_asset/splash.html"
        splash.setBackgroundColor(Color.rgb(27,36,62))
        splash.settings.apply {
            javaScriptEnabled=true
            allowFileAccess=false
            allowContentAccess=false
            blockNetworkLoads=true
        }
        splash.webViewClient=object:WebViewClient(){
            override fun onRenderProcessGone(view:WebView,detail:RenderProcessGoneDetail):Boolean{
                root.post { if(view===welcome)setup("",webError) }
                return true
            }
            override fun onPageFinished(view:WebView,url:String){
                if(view!==welcome || url!=page || discovery!=null)return
                val scan=Discovery(getSystemService(NsdManager::class.java)!!){ server->
                    if(welcome===view)view.evaluateJavascript("found("+org.json.JSONObject.quote(server)+")",null)
                }
                discovery=scan
                scan.start()
                view.postDelayed({
                    if(discovery===scan && welcome===view){
                        scan.stop()
                        view.evaluateJavascript("empty()",null)
                    }
                },8000)
            }
            override fun shouldOverrideUrlLoading(view:WebView,req:WebResourceRequest):Boolean{
                val uri=req.url
                if(view!==welcome || view.url!=page || !req.isForMainFrame || uri.scheme!="welcome")return true
                view.post{
                    if(welcome!==view)return@post
                    when(uri.host){
                        "retry" -> playWelcome()
                        "connect" -> addSubscription()
                        "open","trust" -> {
                            val raw=uri.getQueryParameter("value").orEmpty().trim()
                            if(Connect.existingHome(raw)!=null || Connect.invitation(raw)!=null)acceptLink(raw)
                            else {
                                val server=Server.origin(raw)
                                if(server==null || server.startsWith("http://") && uri.host!="trust")
                                    view.evaluateJavascript("invalid()",null)
                                else {
                                    val edit=prefs.edit().putString("origin",server).putBoolean("familyPending",true)
                                        .putBoolean("onboardingDone",true)
                                    if(server.startsWith("https://"))edit.putString("external",server)
                                    edit.apply()
                                    openHome(server)
                                }
                            }
                        }
                    }
                }
                return true
            }
        }
        root.addView(splash, FrameLayout.LayoutParams(MATCH_PARENT,MATCH_PARENT))
        splash.loadUrl(page)
    }

    // Only the authenticated, visible HA document can finish onboarding.
    fun homeReady():Boolean {
        val web=browser?:return false
        if(!prefs.getBoolean("familyPending",false) || sheets.isNotEmpty() || !foreground ||
            web.url?.substringBefore('?')?.substringBefore('#')!=currentServer+Server.START)return false
        prefs.edit().remove("familyPending").apply()
        chooseFamily(true)
        return true
    }

    private fun chooseFamily(first:Boolean=false) {
        var total=prefs.getInt("residents",0)
        var kids=prefs.getInt("kids",0)
        lateinit var dialog:SettingsSheet
        val form=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setPadding(dp(18),0,dp(18),dp(22))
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
        add(caption("Укажите состав семьи для анимации на главном экране. Эти данные остаются на телефоне.",15,muted),8)
        val note=caption("",14,muted)
        val updates=mutableListOf<()->Unit>()
        fun redraw(){
            updates.forEach { it() }
            note.text=when {
                total==0 -> "Дом будет без персонажей."
                total>6 -> "Чтобы всем хватило места, жильцы будут выходить по очереди."
                else -> "Изменить выбор можно в «Ещё → Дополнительно → Жильцы дома»."
            }
        }
        fun counter(title:String,read:()->Int,limit:()->Int,change:(Int)->Unit): LinearLayout {
            val strip=LinearLayout(this).apply {
                gravity=Gravity.CENTER_VERTICAL
                background=frosted()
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
        add(note,12)
        redraw()
        add(Button(this).apply {
            text=if(first)"Продолжить" else "Сохранить"
            isAllCaps=false
            textSize=16f
            background=rounded(accent,17)
            setTextColor(bg)
            setOnClickListener {
                prefs.edit().putInt("residents",total).putInt("kids",kids).apply()
                Widgets.refresh(this@HomeActivity)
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
        dialog=presentSheet("Жильцы дома",ScrollView(this).apply{addView(form)},outside=!first)
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        syncDisplay()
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
        prefs.edit().remove(Connect.PENDING).apply()
        val link = intent.data
        val saved = Server.origin(prefs.getString("origin", "") ?: "")
        if(intent.action==Intent.ACTION_SEND && intent.type=="text/plain"){
            acceptLink(intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty().trim())
        } else if (intent.action == Intent.ACTION_VIEW && link?.scheme == "boilernaya" && link.host == "connect") {
            receiveConnect(link)
        } else if (prefs.getBoolean("rendererFailed", false)) setup(saved.orEmpty(), webError)
        else if (saved != null) openSavedHome(saved) else setup("")

    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        Widgets.destination(intent)?.let { kind->
            browser?.evaluateJavascript("window.domWidgets=true;if(window.domVisitWidget)window.domVisitWidget('$kind');else window.domWidgetOpen='$kind'",null)
            if(browser!=null)intent.action=null
            return
        }
        if(intent.action==ConnectJob.OPEN){
            browser?.evaluateJavascript("window.domShowSupport?.() || (window.domOpenSupport=true)",null)
            if(browser!=null)intent.action=null
            return
        }
        val link=intent.data
        if(intent.action==Intent.ACTION_SEND && intent.type=="text/plain")acceptLink(intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty().trim())
        else if(intent.action==Intent.ACTION_VIEW && link?.scheme=="boilernaya" && link.host=="connect")receiveConnect(link)
    }

    private fun receiveConnect(link: Uri) = acceptLink(link.toString())

    private fun acceptLink(raw: String) {
        val saved=Server.origin(prefs.getString("origin","").orEmpty()).orEmpty()
        val existing=Connect.existingHome(raw)
        val invitation=Connect.invitation(raw)
        val pending=Connect.read(invitation)
        val server=existing?.first ?: pending?.server
        if(server==null){
            setup(saved,"Нужна полная ссылка из приглашения или из «Бойлерная → Подписка».")
            return
        }
        AlertDialog.Builder(this).setTitle(if(existing!=null)"Открыть дом?" else "Подключить Connect?")
            .setMessage(if(existing!=null) "Сервер $server\nДом ${existing.second.take(8)}\nВойдите в Home Assistant этого дома."
              else "Сервер $server будет передавать трафик вашего дома. Подтвердите, только если доверяете оператору. Для активации нужен вход администратора HA.")
            .setNegativeButton("Отмена"){_,_->if(browser==null)setup(saved)}
            .setOnCancelListener{if(browser==null)setup(saved)}
            .setPositiveButton("Продолжить"){_,_->
                if(existing!=null){
                    resolveHome(server,existing.second,saved,true)
                }else{
                    if(runCatching { storeInvitation(invitation) }.isFailure){
                        setup(saved,"Не удалось защитить приглашение в Android. Повторите после разблокировки.")
                    }else setup(saved,"Приглашение принято. Выберите доступный адрес HA и войдите администратором.", "address")
                }
            }.show()
    }

    private fun addSubscription() {
        lateinit var dialog:SettingsSheet
        val box=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setPadding(dp(18),dp(6),dp(18),dp(22))
        }
        fun line(text:String,size:Float,color:Int) {
            box.addView(TextView(this).apply {
                this.text=text; textSize=size; setTextColor(color)
                setPadding(0,0,0,dp(9))
            })
        }
        val bound=prefs.getString("connectHome","").orEmpty()
        if(bound.isNotBlank()){
            line("Этот телефон подключён к Connect",18f,ink)
            line("Дом "+bound.take(8)+" · "+prefs.getString("connectServer",""),15f,muted)
        }
        line("Подойдёт приглашение или ссылка дома из «Бойлерной».",15f,muted)
        val input=EditText(this).apply {
            hint="Вставить ссылку"
            setSingleLine()
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setTextColor(ink); setHintTextColor(muted)
            setPadding(dp(14),0,dp(14),0); background=frosted()
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
        }
        fun action(title:String,primary:Boolean,click:()->Unit){
            box.addView(Button(this).apply {
                text=title; isAllCaps=false; textSize=16f
                setTextColor(if(primary)bg else accent)
                background=if(primary)rounded(accent,18) else frosted()
                setOnClickListener{click()}
            },LinearLayout.LayoutParams(MATCH_PARENT,dp(54)).apply { topMargin=dp(7) })
        }
        action("Сканировать QR-код",true) {
            dialog.dismiss()
            if(granted(permission.CAMERA))launchScanner()
            else requestPermissions(arrayOf(permission.CAMERA),34)
        }
        box.addView(input,LinearLayout.LayoutParams(MATCH_PARENT,dp(54)).apply{topMargin=dp(18)})
        action("Продолжить по ссылке",false) {
            val value=input.text.toString().trim()
            if(Connect.existingHome(value)==null && Connect.invitation(value)==null)input.error="Проверьте ссылку Connect"
            else {dialog.dismiss();acceptLink(value)}
        }
        dialog=presentSheet(if(bound.isBlank())"Добавить подписку" else "Подключить другой дом",ScrollView(this).apply{addView(box)})
    }

    private fun launchScanner() {
        startActivityForResult(Intent(this,QrActivity::class.java),35)
    }

    private fun bindConnect(rawEntry: String?) {
        val pending=Connect.read(readInvitation()) ?: return
        val entry=Connect.entry(rawEntry,pending.server) ?: return
        resolveHome(pending.server,entry.substringAfterLast('/'),prefs.getString("origin","").orEmpty(),true)
    }

    fun backgroundLogin(entry:String){
        check(foreground && browser?.url?.substringBefore('?')?.substringBefore('#')==currentServer+Server.START)
        val saved=prefs.getString("origin","").orEmpty()
        val bound=prefs.getString("connectHome","").orEmpty()
        val link=Connect.existingHome(entry)
        val server=if(bound.isNotEmpty())prefs.getString("connectServer",null) else link?.first
        val id=bound.ifEmpty { link?.second.orEmpty() }
        val destination=server?:NoticeJob.https(this)?:return setup(saved,step="network",overlay=true)
        AlertDialog.Builder(this).setTitle("Включить фоновую проверку?")
            .setMessage("Для доступа вне дома войдите в Home Assistant через $destination."+
                (if(id.isEmpty())"" else "\nДом · ${id.take(8)}")+
                "\nПродолжайте, только если доверяете серверу. Домашний адрес сохранится.")
            .setNegativeButton("Отмена",null)
            .setPositiveButton("Войти"){_,_->
                if(server!=null && id.isNotEmpty())resolveHome(server,id,saved,true,true)
                else openBackground(destination)
            }.show()
    }

    private fun openBackground(url:String){
        prefs.edit().putBoolean("notifications",true).putBoolean("background",true).apply()
        manualServer=url
        openHome(url)
    }

    private fun resolveHome(server:String, id:String, saved:String, binding:Boolean, backgroundLogin:Boolean=false) {
        val ticket=++routingId
        checkingRoute=true
        val net=connectivity.activeNetwork
        val first=!prefs.getBoolean("onboardingDone",false)
        if(browser==null){
            discovery?.stop();discovery=null
            root.removeAllViews()
            welcome?.destroy();welcome=null
            root.addView(LinearLayout(this).apply{
                orientation=LinearLayout.VERTICAL
                gravity=Gravity.CENTER
                addView(ProgressBar(context),dp(38),dp(38))
                addView(TextView(context).apply{
                    text=if(binding)"Ждём подключения дома…" else "Подключаемся через Connect…"
                    setTextColor(ink)
                    textSize=17f
                    setPadding(0,dp(22),0,dp(15))
                })
                addView(Button(context).apply{
                    text="Настройки сети"
                    isAllCaps=false
                    setTextColor(accent)
                    background=frosted()
                    setOnClickListener{setup(saved)}
                })
            })
        }else if(binding)Toast.makeText(this,"Ожидаем подключения туннеля…",Toast.LENGTH_LONG).show()
        Thread {
            val result=runCatching {
                val destination=Connect.resolve("$server/connect/home/$id",id)
                if(binding){
                    // An activated home may still be starting Chisel and waiting
                    // for the first Nginx reconciliation. Never replay a command.
                    val deadline=android.os.SystemClock.elapsedRealtime()+18000
                    while(!localResponds(destination.origin,destination.cookie) &&
                            android.os.SystemClock.elapsedRealtime()<deadline){
                        if(routingId!=ticket)return@Thread
                        Thread.sleep(1250)
                    }
                }
                destination
            }
            root.post {
                if(ticket!=routingId || isFinishing || isDestroyed)return@post
                checkingRoute=false
                if(net!=connectivity.activeNetwork){
                    if(binding)setup(saved,"Сеть изменилась. Откройте ссылку повторно.")
                    else openSavedHome(saved)
                    return@post
                }
                val dest=result.getOrNull()
                if(dest==null){
                    val why=result.exceptionOrNull()
                    setup(saved, if(why?.javaClass==java.io.IOException::class.java)why.message
                        else "Нет связи с Connect. Проверьте сеть или откройте HA по своему адресу.")
                    return@post
                }
                val previousId=prefs.getString("connectHome","")
                val replace=previousId?.isNotEmpty()==true && previousId!=id
                val oldRemote=prefs.getString("external","").orEmpty()
                val plainLink=binding && !backgroundLogin && previousId.isNullOrEmpty() && prefs.getString("inviteTarget",null)==null
                val home=if(saved.isEmpty() || plainLink || replace || saved==oldRemote || saved==server)dest.origin else saved
                fun finishBinding(){
                    if(ticket!=routingId || isDestroyed || isFinishing)return
                    if(previousId!=id || oldRemote!=dest.origin)Widgets.clear(this)
                    if(previousId!=id)ConnectJob.clear(this)
                    val edit=prefs.edit().putString("external",dest.origin).putString("connectHome",id)
                        .putString("connectServer",server).putString("origin",home).putBoolean("onboardingDone",true)
                    if(binding && !plainLink && previousId.isNullOrEmpty() && oldRemote.isNotEmpty() && oldRemote!=dest.origin)
                        edit.putString("alternate",oldRemote)
                    if(replace || plainLink)edit.remove("ssid").remove("alternate").remove("away")
                    edit.apply()
                    if(first)prefs.edit().putBoolean("familyPending",true).apply()
                    if(binding)storeInvitation(null)
                    NoticeJob.sync(this)
                    if(backgroundLogin)openBackground(dest.origin)
                    else openHome(if(binding && !replace)route(home) else dest.origin)

                }
                if(dest.cookie==null)finishBinding()
                else CookieManager.getInstance().setCookie(server,dest.cookie){ok->
                    if(ok){ CookieManager.getInstance().flush();finishBinding() }
                    else if(ticket==routingId)setup(saved,"Android не сохранил привязку дома.")
                }
            }
        }.start()
    }

    // Probe without credentials. Never carry an HA token to a different origin.
    private fun localResponds(home:String,cookie:String?=null):Boolean = runCatching {
        val c=java.net.URL("$home/").openConnection() as java.net.HttpURLConnection
        try {
            c.instanceFollowRedirects=false
            cookie?.let { c.setRequestProperty("Cookie",it.substringBefore(";")) }
            c.connectTimeout=1600
            c.readTimeout=1600
            c.responseCode==200 && c.contentType.orEmpty().startsWith("text/html",ignoreCase=true)
        } finally { c.disconnect() }
    }.getOrDefault(false)

    private fun openSavedHome(home: String) {
        val remote=Server.origin(prefs.getString("external","").orEmpty())
        val target=route(home)
        val server=Server.origin(prefs.getString("connectServer","").orEmpty())
        val id=prefs.getString("connectHome","").orEmpty()
        fun outside(){
            if(server!=null && id.isNotBlank() && remote!=null) resolveHome(server,id,home,false)
            else openHome(remote ?: home)
        }
        if(remote==null || target==remote)return outside()
        val net=connectivity.activeNetwork
        val ticket=++routingId
        checkingRoute=true
        Thread {
            val available=localResponds(home)
            root.post {
                if(ticket!=routingId || isDestroyed || isFinishing)return@post
                checkingRoute=false
                if(net!=connectivity.activeNetwork)return@post openSavedHome(home)
                if(available){
                    fallbackNetwork=null
                    if(currentServer!=home || browser==null)openHome(home)
                }else{
                    fallbackNetwork=net
                    retryLocalAt=android.os.SystemClock.elapsedRealtime()+60000
                    if(browser==null || currentServer!=remote)outside()
                }
            }
        }.start()
    }

    // Android retains control of network details, invitations and system permissions.
    private val sheets=mutableListOf<SettingsSheet>()
    private var settingsOverlay:ScrollView?=null
    private var glass=56
    private var blur=22
    private var motion=true
    private var sheetSolid:Int?=null
    private var sheetInk:Int?=null
    private fun sheetAppearance(uri:Uri){
        glass=uri.getQueryParameter("glass")?.toIntOrNull()?.coerceIn(0,90)?:26
        blur=uri.getQueryParameter("blur")?.toIntOrNull()?.coerceIn(0,36)?:14
        motion=uri.getQueryParameter("motion")!="off"
        fun tone(name:String)=uri.getQueryParameter(name)?.takeIf{it.matches(Regex("[0-9a-f]{6}"))}
            ?.let{Color.parseColor("#$it")}
        sheetSolid=tone("solid")
        sheetInk=tone("ink")
    }
    private fun frosted(radius:Int=18)=GradientDrawable().apply {
        cornerRadius=dp(radius).toFloat()
        setColor((ink and 0xffffff) or ((if(dark)0x16 else 0x0d) shl 24))
        setStroke(dp(1),(ink and 0xffffff) or 0x15000000)
    }
    private fun surface(color:Int,scale:Double=1.0)=Color.argb(
        255-(glass.coerceIn(0,90)*scale).toInt(),Color.red(color),Color.green(color),Color.blue(color))
    private fun blurBehind(view:View?,enabled:Boolean){
        if(view==null)return
        if(Build.VERSION.SDK_INT>=31){
            val radius=dp(blur).toFloat()
            view.setRenderEffect(if(enabled && radius>0)android.graphics.RenderEffect.createBlurEffect(
                radius,radius,android.graphics.Shader.TileMode.CLAMP) else null)
        }else if(view is WebView && view.url?.substringBefore('?')?.substringBefore('#')==currentServer+Server.START){
            val filter=if(enabled && blur>0)"blur(${blur}px)" else ""
            view.evaluateJavascript("document.documentElement.style.filter='$filter'",null)
        }
    }
    private fun presentSheet(title:String,scroll:ScrollView,outside:Boolean=true):SettingsSheet {
        val behind=sheets.lastOrNull()?:root.getChildAt(root.childCount-1)
        behind?.importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        blurBehind(behind,true)
        lateinit var layer:SettingsSheet
        layer=SettingsSheet(this,title,scroll,sheetSolid?:bg,sheetInk?:ink,glass,motion,outside){
            if(sheets.remove(layer)){
                root.removeView(layer)
                if(scroll===settingsOverlay){
                    settingsOverlay=null
                    discovery?.stop()
                    discovery=null
                    refreshSettings=null
                    onWifiPermission=null
                }
                behind?.importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                blurBehind(behind,false)
                if(sheets.isEmpty())browser?.requestFocus()
                if(title=="Жильцы дома" && sheets.isEmpty())
                    browser?.evaluateJavascript("window.dispatchEvent(new Event('boilernaya-family-closed'))",null)
            }
        }
        sheets.add(layer)
        root.addView(layer,FrameLayout.LayoutParams(MATCH_PARENT,MATCH_PARENT))
        return layer
    }
    private fun closeSettings(){
        while(sheets.isNotEmpty())sheets.last().onClose()
    }

    private fun clearPage() {
        closeSettings()
        refreshSettings=null
        routingId++
        checkingRoute=false
        files?.onReceiveValue(null)
        files=null
        onWifiPermission=null
        discovery?.stop()
        discovery = null
        root.removeAllViews()
        welcome?.destroy()
        welcome=null
        vault?.close()
        vault=null
        browser?.destroy()
        browser = null
    }

    private fun updateOptions(column:LinearLayout){
        fun check(title:String,key:String)=switchRow(title,key).also{
            column.addView(it,LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT).apply{topMargin=dp(10)})
        }
        val auto=check("Скачивать обновления","autoUpdate")
        auto.isChecked=prefs.getBoolean("autoUpdate",true)
        val install=check("Устанавливать при запуске","installOnStart")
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
        column.addView(TextView(this).apply{
            text="Для установки потребуется разрешение Android. Перед обновлением сохраните изменения."
            setTextColor(muted)
            setPadding(0,dp(12),0,dp(16))
        })
        column.addView(Button(this).apply{
            text="Проверить обновления"
            isAllCaps=false
            background=frosted()
            setTextColor(ink)
            setOnClickListener{updates.checkNow(true)}
        })
    }

    private var setupStep=""
    private var refreshSettings:(()->Unit)?=null
    private fun setup(previous: String, error: String? = null, step:String="", overlay:Boolean=false) {
        val firstRun = !prefs.getBoolean("onboardingDone", false)
        val mode = step.ifEmpty { if(firstRun)"welcome" else "network" }
        if(mode=="welcome" && Connect.read(readInvitation())==null && error==null && !overlay)return playWelcome()
        if(!overlay)manualServer=null
        setupStep=mode
        val invited=Connect.read(readInvitation())!=null
        val remoteOnly=mode=="remote"
        if(overlay)closeSettings() else clearPage()
        val scroll = ScrollView(this).apply { isFillViewport = true }
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = if(firstRun) Gravity.CENTER_VERTICAL else Gravity.TOP
            setPadding(dp(18),if(overlay) 0 else dp(12),dp(18),dp(24))
        }
        if(overlay){
            settingsOverlay=scroll
            presentSheet(if(mode=="updates")"Обновление приложения" else "Сеть и доступ",scroll)
        }else root.addView(scroll, FrameLayout.LayoutParams(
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
                background=if(primary)rounded(accent,18) else frosted()
                setOnClickListener { action() }
                row(this,12,h=dp(54))
            }
        refreshSettings={
            val values=(0 until column.childCount).map { column.getChildAt(it) }.map {
                when(it){is EditText->it.text.toString();is CompoundButton->it.isChecked;else->null}
            }
            setup(previous,error,mode,overlay)
            val next=settingsOverlay?:(root.getChildAt(root.childCount-1) as? ScrollView)
            val fields=next?.getChildAt(0) as? LinearLayout
            if(fields!=null){
                values.forEachIndexed{i,v->
                    val field=fields.getChildAt(i)
                    if(field is EditText && v is String)field.setText(v)
                    if(field is CompoundButton && v is Boolean)field.isChecked=v
                }
                next.post{next.scrollTo(0,scroll.scrollY)}
            }
        }
        if(!overlay){
            scroll.background=GradientDrawable(GradientDrawable.Orientation.TL_BR,
                if(dark)intArrayOf(0xff273b50.toInt(),bg,0xff332831.toInt())
                else intArrayOf(0xffdfecf7.toInt(),bg,0xffffe7d6.toInt()))
            scroll.alpha=0f
            scroll.translationY=dp(16).toFloat()
            scroll.animate().alpha(1f).translationY(0f).setDuration(320).start()
        }
        if(mode=="welcome"){
            row(ImageView(this).apply { setImageResource(applicationInfo.icon) },8,dp(64),dp(64))
            label("МОЙ ДОМ",12,accent,16,true)
        } else if(!overlay) {
            label("‹   Назад",17,accent,0,true).apply {
                gravity=Gravity.CENTER_VERTICAL; minHeight=dp(48); setOnClickListener{back()}
            }
        }
        fun section(name:String){
            label(name,12,accent,22,true).letterSpacing=.10f
        }
        if(mode=="welcome"){
            label("Подключим дом",32,ink,8,true)
            label("Выберите, как вам удобнее войти. Адреса и сеть можно изменить позже.",16,muted,8)
            if(!error.isNullOrBlank())label(error,15,accent,12)
            fun option(title:String,detail:String,action:()->Unit){
                val box=LinearLayout(this).apply{
                    gravity=Gravity.CENTER_VERTICAL
                    background=rounded(surface(panel,.72),21)
                    setPadding(dp(18),dp(17),dp(18),dp(17))
                    setOnClickListener{action()}
                }
                val titles=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
                fun line(name:String,size:Float,tone:Int)=TextView(this).apply{
                    text=name;textSize=size;setTextColor(tone)
                }
                titles.addView(line(title,18f,ink))
                titles.addView(line(detail,14f,muted).apply{setPadding(0,dp(5),0,0)})
                box.addView(titles,LinearLayout.LayoutParams(0,WRAP_CONTENT,1f))
                box.addView(line("›",28f,accent))
                row(box,14)
            }
            option("Я дома","Найти Home Assistant в сети Wi-Fi"){setup(previous,null,"address")}
            option("Бойлерная Connect","Сканировать QR-код или вставить ссылку"){addSubscription()}
            option("Я не дома","Войти по внешнему адресу Home Assistant"){setup(previous,null,"remote")}
            return
        }
        if(mode=="updates"){
            if(!overlay)label("Обновление приложения",28,ink,8,true)
            label("Мой дом · 0.6.33 · developer",15,muted,8)
            section("УСТАНОВКА")
            updateOptions(column)
            button("Готово",true){back()}
            return
        }
        if(!overlay)label(when(mode){"remote"->"Вход из другой сети"; "address"->"Ваш Home Assistant"; else->"Подключение"},28,ink,8,true)
        if(!error.isNullOrBlank())label(error,15,accent,10)
        if(invited){
            label("Приглашение Connect сохранено",15,accent,14,true)
            button("Отменить приглашение"){storeInvitation(null);setup(previous)}
        }
        if(mode=="address")button("Я не дома · войти по HTTPS"){setup(previous,null,"remote")}
        label(when(mode){
            "remote"->"Подойдёт рабочий адрес HA, например через FRP. Если удалённого доступа ещё нет, попросите кого-нибудь дома активировать приглашение в «Бойлерной» и прислать ссылку дома."
            "address"->"Выберите найденный дом или введите адрес вручную."
            else->"На домашнем Wi-Fi сначала подключаемся напрямую. Вне дома используем защищённый адрес."
        },15,muted,8)
        if(mode=="network"){
            val bound=prefs.getString("connectHome","").orEmpty()
            section("БОЙЛЕРНАЯ CONNECT")
            if(bound.isNotBlank())label("●   Дом подключён  ·  ${bound.take(8)}",15,ink,8,true)
            button(if(bound.isBlank())"Подключить по QR или ссылке" else "Добавить другую подписку"){addSubscription()}
            section("АДРЕСА ДОМА")
        }
        label(if(remoteOnly)"Внешний адрес HA" else "Адрес Home Assistant",14,ink,20,true)
        val address = EditText(this).apply {
            hint=if(remoteOnly)"https://home.example.org" else "http://homeassistant.local:8123"
            setText(if(remoteOnly) prefs.getString("alternate", previous.takeIf{it.startsWith("https://")} ?: "") else previous)
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            imeOptions=EditorInfo.IME_ACTION_GO
            setSingleLine()
            setTextColor(ink)
            setHintTextColor(muted)
            textSize=16f
            background=frosted()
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
                background=frosted()
                setPadding(dp(16),0,dp(16),0)
                textSize=16f
                row(this,8,h=dp(52))
            }
        }
        val advancedStart=column.childCount
        val external=field("Внешний адрес HA · HTTPS","external","https://home.example.org")
        section("ВЫБОР СЕТИ")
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
        label("Оставьте поле пустым для любой сети Wi-Fi. Чтобы узнать имя текущей сети, Android запросит точную геолокацию.",13,muted,9)
        fun check(text:String,key:String)=switchRow(text,key).also {row(it,8)}
        val away=check("Всегда через внешний адрес","away")
        if(mode!="network")for(i in advancedStart until column.childCount)column.getChildAt(i).visibility=View.GONE
        val warning=label("",14,accent,10)
        warning.visibility=View.GONE
        fun connect() {
            val raw=address.text.toString().trim()
            if(Connect.existingHome(raw)!=null || Connect.invitation(raw)!=null)return acceptLink(raw)
            val server=Server.origin(raw)
            if(remoteOnly && server?.startsWith("https://")!=true){
                warning.text="Для входа из другой сети нужен адрес HTTPS."
                warning.visibility=View.VISIBLE
                return
            }
            if (server==null) {
                warning.text="Укажите адрес HA без пути и пароля. HTTP доступен только для локального адреса."
                warning.visibility=View.VISIBLE
                return
            }
            val remote=if(remoteOnly && firstRun)server else external.text.toString().trim()
            val outside=Server.origin(remote)
            val ssid=network.text.toString().trim().removeSurrounding("\"")
            if((remote.isNotEmpty() || ssid.isNotBlank() || away.isChecked) && outside?.startsWith("https://")!=true){
                warning.text="Укажите внешний адрес HTTPS или очистите поля сети и внешнего адреса."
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
                val edit=prefs.edit()
                if(mode=="network" && remote!=prefs.getString("external","")){
                    edit.remove("connectHome").remove("connectServer").remove("alternate")
                }
                if(invited)edit.putString("inviteTarget",server)
                if(remoteOnly)edit.putString("alternate",server)
                val primary=if(remoteOnly && previous.isNotBlank())previous else server
                if(primary!=prefs.getString("origin","") || outside.orEmpty()!=prefs.getString("external","")){Widgets.clear(this);ConnectJob.clear(this)}
                if(firstRun)edit.putBoolean("familyPending",true)
                edit.putString("origin",primary).putString("external",outside.orEmpty())
                    .putString("ssid",ssid).putBoolean("away",away.isChecked)
                    .putBoolean("onboardingDone",true).apply()
                NoticeJob.sync(this)
                fallbackNetwork=null
                if(remoteOnly && !invited)manualServer=server
                closeSettings()
                if(invited || remoteOnly)openHome(server) else openSavedHome(primary)

            }
            if (server.startsWith("http://") && (server!=previous || firstRun)) {
                AlertDialog.Builder(this).setTitle("Подключение без шифрования")
                    .setMessage("$server\n\nПри входе данные могут быть перехвачены. Используйте HTTP только в доверенной домашней сети.")
                    .setNegativeButton("Отмена",null)
                    .setPositiveButton("Подключиться") { _,_ -> saveAndOpen() }.show()
            } else saveAndOpen()
        }
        address.setOnEditorActionListener { _,action,_ ->
            if(action==EditorInfo.IME_ACTION_GO) { connect(); true } else false
        }
        button(if(mode=="network")"Сохранить и подключиться" else "Подключиться", true) { connect() }
        if(mode=="network"){
            val alternate=Server.origin(prefs.getString("alternate","").orEmpty())
            if(alternate!=null && alternate!=previous)button("Открыть резервный адрес HA"){
                manualServer=alternate
                openHome(alternate)
            }
            if(error!=null){
                button("Войти по другому адресу"){setup(previous,null,"remote")}
                button("Обновление приложения"){setup(previous,null,"updates")}
            }
        }
        if(remoteOnly){
            button("QR-код или ссылка Connect"){addSubscription()}
            button("Назад"){setup(previous)}
            return
        }
        if(mode=="address")button("Назад"){setup(previous)}
        if(mode=="network")section("ПОИСК В СЕТИ")
        val status=label("Ищем Home Assistant в локальной сети…",14,muted,22)
        val results=mutableSetOf<String>()
        val scan=Discovery(getSystemService(NsdManager::class.java)!!) { server ->
            if (results.add(server)) {
                status.text="Найдено в локальной сети"
                button(server) { address.setText(server); address.setSelection(server.length) }
                if(address.text.isNullOrBlank() && results.size==1){
                    address.setText(server)
                    address.setSelection(server.length)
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
                        ConnectJob.clear(this@HomeActivity)
                        Widgets.clear(this@HomeActivity)
                        prefs.edit().clear().apply()
                        NoticeJob.sync(this@HomeActivity)
                        WebStorage.getInstance().deleteAllData()
                        CookieManager.getInstance().removeAllCookies(null)
                        setup("")
                    }.show()
            }
        }
        label("БОЙЛЕРНАЯ   /   ANDROID   ·   0.6.33",11,muted,26,true).letterSpacing=.10f
    }

    private var onMailPermission:((Boolean)->Unit)?=null
    fun mailPermission(callback:(Boolean)->Unit){
        if(Build.VERSION.SDK_INT>=33 && !granted(permission.POST_NOTIFICATIONS)){
            onMailPermission=callback
            requestPermissions(arrayOf(permission.POST_NOTIFICATIONS),35)
        } else callback(getSystemService(android.app.NotificationManager::class.java).areNotificationsEnabled())
    }

    override fun onRequestPermissionsResult(code:Int,permissions:Array<out String>,results:IntArray){
        super.onRequestPermissionsResult(code,permissions,results)
        if(code==35){
            val done=onMailPermission
            onMailPermission=null
            done?.invoke(granted(permission.POST_NOTIFICATIONS))
        }
        if(code==34) {
            if(granted(permission.CAMERA)) launchScanner()
            else {
                Toast.makeText(this,"Нет доступа к камере. Вставьте ссылку или разрешите камеру в настройках Android.",Toast.LENGTH_LONG).show()
                addSubscription()
            }
        }
        if(code==31){ val done=onWifiPermission;onWifiPermission=null;done?.invoke() }

    }
    @Deprecated("Activity file picker")
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?){
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode==35){
            val link=data?.getStringExtra("link")
            if(resultCode==RESULT_OK && link!=null) acceptLink(link) else addSubscription()
            return
        }
        if(requestCode!=33)return
        val uri=data?.data?.takeIf{resultCode==RESULT_OK && it.scheme=="content" && runCatching{contentResolver.getType(it)?.startsWith("image/")==true}.getOrDefault(false)}
        files?.onReceiveValue(uri?.let{arrayOf(it)})
        files=null
    }
    private val webError="Не удалось открыть интерфейс. Обновите Android System WebView и повторите подключение."
    private fun openHome(server: String) {
        currentServer=server
        lastNetwork=connectivity.activeNetwork
        clearPage()
        val loading=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER
            setPadding(dp(24),dp(24),dp(24),dp(24))
            background=GradientDrawable(GradientDrawable.Orientation.TL_BR,
                if(dark)intArrayOf(0xff273b50.toInt(),bg,0xff332831.toInt())
                else intArrayOf(0xffdfecf7.toInt(),bg,0xffffe7d6.toInt()))
        }
        loading.addView(ImageView(this).apply{setImageResource(applicationInfo.icon)},dp(82),dp(82))
        loading.addView(TextView(this).apply {
            text="Подключаемся к дому"
            textSize=24f
            letterSpacing=-.035f
            setPadding(0,dp(16),0,dp(8))
            gravity=Gravity.CENTER
            setTextColor(ink)
        })
        loading.addView(TextView(this).apply {
            text=server
            textSize=14f
            setPadding(0,0,0,dp(14))
            gravity=Gravity.CENTER
            setTextColor(ink)
        },LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT))
        fun loadingButton(text:String, action:()->Unit) = Button(this).apply {
            this.text=text
            isAllCaps=false
            textSize=16f
            setTextColor(ink)
            background=frosted()
            setOnClickListener { action() }
            visibility=View.GONE
            loading.addView(this,LinearLayout.LayoutParams(MATCH_PARENT,dp(54)).apply { topMargin=dp(12) })
            loading.postDelayed({if(loading.parent===root)visibility=View.VISIBLE},2500)
        }
        loadingButton("Настройки подключения") {
            setup(prefs.getString("origin",server).orEmpty(), "Проверьте домашний и внешний адрес HA.")
        }
        loadingButton("QR-код или ссылка Connect") { addSubscription() }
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
        setup(prefs.getString("origin",server).orEmpty(), webError)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun startBrowser(server: String, loading: View) {
        val web=try { WebView(this) } catch (_: RuntimeException) { return rendererFailed(server) }
        browser=web
        val routedId=if(server==prefs.getString("external","")) prefs.getString("connectHome","").orEmpty() else ""
        val invite=if(prefs.getString("inviteTarget",null)==server)readInvitation() else ""
        val session=SessionVault(this,server,routedId)
        vault=session
        root.addView(web,0,FrameLayout.LayoutParams(MATCH_PARENT,MATCH_PARENT))
        web.setBackgroundColor(bg)
        web.settings.apply {
            javaScriptEnabled=true
            domStorageEnabled=true
            allowFileAccess=false
            allowContentAccess=false
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString += " BoilernayaAndroid/0.6.33"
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
            override fun onPageStarted(view:WebView,url:String,icon:android.graphics.Bitmap?){
                if(browser===view)session.close()
            }
            override fun onPageFinished(view:WebView,url:String){
                if(browser===view)session.attach(view,url)
            }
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
                if(req.isForMainFrame && req.url.path==Server.PATH+"bind") {
                    if(view.url?.substringBefore('?')!=server+Server.START || invite.isBlank())return true
                    view.post { if(browser===view)bindConnect(req.url.getQueryParameter("entry")) }
                    return true
                }
                if(req.isForMainFrame && req.url.path in listOf(Server.PATH+"display",Server.PATH+"subscribe")){
                    view.post {
                        if(browser===view && view.url?.substringBefore('?')?.substringBefore('#')==server+Server.START){
                            if(req.url.path==Server.PATH+"subscribe"){
                                sheetAppearance(req.url)
                                addSubscription()
                            }
                            else req.url.getQueryParameter("mode")?.takeIf{it in listOf("light","dark","auto")}?.let {
                                prefs.edit().putString("displayMode",it).apply()
                                syncDisplay()
                            }
                        }
                    }
                    return true
                }
                if(req.isForMainFrame && req.url.path==Server.PATH+"family"){
                    view.post {
                        if(browser===view && view.url?.substringBefore('?')?.substringBefore('#')==server+Server.START){
                            sheetAppearance(req.url)
                            chooseFamily()
                        }
                    }
                    return true
                }
                if(req.isForMainFrame && req.url.path in listOf(Server.PATH+"settings",Server.PATH+"updates")){
                    view.post {
                        if(browser===view && view.url?.substringBefore('?')?.substringBefore('#')==server+Server.START){
                            sheetAppearance(req.url)
                            setup(prefs.getString("origin",server).orEmpty(),null,
                                if(req.url.path==Server.PATH+"updates")"updates" else "network",true)
                        }
                    }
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
                        val encoded=Base64.encodeToString(invite.toByteArray(),Base64.NO_WRAP)
                        it.readText().replaceFirst("<html ","<html data-vault data-display='$modeName' data-dark='$dark' data-invitation='$encoded' data-connect-home='$routedId' data-bound='${!prefs.getString("connectHome","").isNullOrBlank()}' data-household=\"${household()}\" ").byteInputStream()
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
                            openSavedHome(home)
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
        web.loadUrl(server+Server.START)
        loading.postDelayed({
            if(browser===web && loading.parent===root) rendererFailed(server)
        },12000)
    }

    private fun back() {
        if(sheets.isNotEmpty())return sheets.last().dismiss()
        welcome?.let { screen ->
            screen.evaluateJavascript("back()"){if(it!="true" && welcome===screen)finish()}
            return
        }
        val web=browser ?: run {
            val previous=prefs.getString("origin","").orEmpty()
            if(setupStep=="address" || setupStep=="remote")return setup(previous)
            if(previous.isNotEmpty() && setupStep in setOf("network","updates"))return openSavedHome(previous)
            return finish()
        }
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
            "li9-pearl.png" to "image/png",
            "li9-satin.png" to "image/png",
            "li9-battery.png" to "image/png",
            "li9-gloss.png" to "image/png",
            "li9-cabin.png" to "image/png",
            "li9-look-0.webp" to "image/webp",
            "li9-look-1.webp" to "image/webp",
            "li9-look-2.webp" to "image/webp",
            "li9-look-3.webp" to "image/webp",
            "li9-look-4.webp" to "image/webp",
            "li9-look-5.webp" to "image/webp",
            "li9-look-6.webp" to "image/webp",
            "li9-look-7.webp" to "image/webp",
            "li9-look-8.webp" to "image/webp",
            "li9-wheel.jpg" to "image/jpeg",
            "session.js" to "text/javascript", "haws.js" to "text/javascript", "connect.js" to "text/javascript", "mark.svg" to "image/svg+xml",
            "inter.woff2" to "font/woff2", "icon-192.png" to "image/png", "icon-512.png" to "image/png",
            "manifest.webmanifest" to "application/manifest+json", "splash.html" to "text/html", "THIRD-PARTY.txt" to "text/plain",
            "HAWS-LICENSE.md" to "text/plain", "INTER-LICENSE.txt" to "text/plain",
            "BOILERNAYA-NOTICE.txt" to "text/plain",
            "ZXING-LICENSE.txt" to "text/plain", "LICENSE.txt" to "text/plain", "NOTICE.txt" to "text/plain")
    }
}


























