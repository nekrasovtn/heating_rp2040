package ru.boilernaya.home

import android.annotation.SuppressLint
import android.app.*
import android.app.job.*
import android.content.*
import android.os.Handler
import android.os.Looper
import android.webkit.*
import org.json.JSONArray
import java.io.ByteArrayInputStream

/** A short, opt-in HA check using the existing WebView session, without a second token store. */
class NoticeJob : JobService() {
    companion object {
        private const val JOB=2501
        var visible=false
        private fun target(context: Context):String? {
            val p=context.getSharedPreferences("home",MODE_PRIVATE)
            if(!Widgets.background(context) && !ConnectJob.fallback(context) && (!p.getBoolean("notifications",true) || !p.getBoolean("background",true)))return null
            return signedIn(context)
        }
        fun signedIn(context:Context):String? {
            val p=context.getSharedPreferences("home",MODE_PRIVATE)
            val external=p.getString("external","")
            return listOfNotNull(https(context),Server.origin(p.getString("origin","").orEmpty())).firstOrNull { url->
                val homeId=if(url==external)p.getString("connectHome","").orEmpty() else ""
                url.startsWith("https://") && p.contains("session:$url:$homeId")
            }
        }
        fun https(context:Context):String? {
            val p=context.getSharedPreferences("home",MODE_PRIVATE)
            val home=Server.origin(p.getString("origin","").orEmpty())?:return null
            // No access to location or Wi-Fi names in the background.
            val remote=Server.origin(p.getString("external","").orEmpty())
            return (remote?:home).takeIf{it.startsWith("https://")}
        }
        fun sync(context:Context){
            val scheduler=context.getSystemService(JobScheduler::class.java)?:return
            if(target(context)==null)scheduler.cancel(JOB)
            else if(scheduler.getPendingJob(JOB)==null)
                scheduler.schedule(JobInfo.Builder(JOB,ComponentName(context,NoticeJob::class.java))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(900000L).setPersisted(true).build())
        }
    }
    private var vault:SessionVault?=null
    private var browser:WebView?=null
    private val handler=Handler(Looper.getMainLooper())
    private fun release(){
        handler.removeCallbacksAndMessages(null)
        vault?.close()
        vault=null
        browser?.destroy()
        browser=null
    }
    override fun onStopJob(params:JobParameters):Boolean {release();return false}

    @SuppressLint("SetJavaScriptEnabled")
    override fun onStartJob(params:JobParameters):Boolean {
        val origin=target(this)?:return false
        val notifications=getSystemService(NotificationManager::class.java)?.areNotificationsEnabled()==true
        if(visible || !notifications && !Widgets.background(this))return false
        val web=runCatching{WebView(this)}.getOrNull()?:return false
        browser=web
        fun finish(){
            if(web!==browser)return
            release()
            jobFinished(params,false)
        }
        web.settings.apply{
            javaScriptEnabled=true
            domStorageEnabled=true
            allowFileAccess=false
            allowContentAccess=false
            userAgentString+=" BoilernayaAndroid/background"
        }
        val prefs=getSharedPreferences("home",MODE_PRIVATE)
        val routed=if(origin==prefs.getString("external",""))prefs.getString("connectHome","").orEmpty() else ""
        val mode=ConnectJob.fallback(this)
        val session=SessionVault(this,origin,routed)
        vault=session
        val html="""<html data-vault><script>window.domNoAlerts=${!notifications}</script><meta charset="utf-8"><script src="session.js"></script><script src="haws.js"></script><script src="house.js"></script><script src="notices.js"></script>"""
        web.webViewClient=object:WebViewClient(){
            override fun onPageFinished(view:WebView,url:String){
                if(browser===view)session.attach(view,url)
            }
            override fun shouldOverrideUrlLoading(view:WebView,req:WebResourceRequest)=true
            override fun shouldInterceptRequest(view:WebView,req:WebResourceRequest):WebResourceResponse?{
                val url=req.url.toString()
                val name=url.removePrefix(origin+Server.PATH)
                return when{
                    url==origin+Server.START -> WebResourceResponse("text/html","UTF-8",ByteArrayInputStream(html.toByteArray()))
                    name in listOf("session.js","haws.js","house.js","notices.js") -> WebResourceResponse("text/javascript","UTF-8",assets.open(name))
                    url==origin+"/auth/token" || url==origin+"/.well-known/oauth-authorization-server" -> null
                    ConnectJob.fallback(this@NoticeJob) && req.method=="POST" && url.startsWith(origin+"/") &&
                        url.removePrefix(origin).matches(Regex("/api/hassio_ingress/[a-zA-Z0-9_-]+=*/api/connect")) -> null
                    else -> WebResourceResponse("text/plain","UTF-8",null)
                }
            }
            override fun onRenderProcessGone(view:WebView,detail:RenderProcessGoneDetail):Boolean{
                handler.post{finish()}
                return true
            }
        }
        // Old Connect installations use a 30-day routing cookie. Restore only
        // the saved route, before loading a page with the encrypted HA session.
        val server=prefs.getString("connectServer",null)
        val cookies=CookieManager.getInstance()
        fun currentRoute()=web===browser && !visible && target(this)==origin &&
            (routed.isEmpty() || prefs.getString("connectHome","")==routed && prefs.getString("external","")==origin)
        fun load(){ if(currentRoute())web.loadUrl(origin+Server.START) else finish() }
        val hasRoute=cookies.getCookie(origin).orEmpty().split(';').any{it.trim()=="connect_home=$routed"}
        if(server==origin && routed.isNotEmpty() && !hasRoute){
            Thread {
                val dest=runCatching{Connect.resolve("$origin/connect/home/$routed",routed)}.getOrNull()
                handler.post {
                    if(!currentRoute() || dest?.origin!=origin || dest.cookie==null)finish()
                    else cookies.setCookie(origin,dest.cookie){ok->if(ok)load() else finish()}
                }
            }.start()
        }else load()
        handler.postDelayed({finish()},30000)
        handler.postDelayed(object:Runnable{
            override fun run(){
                if(web!==browser)return
                if(!currentRoute())return finish()
                web.evaluateJavascript("window.noticeResult"){result->
                    if(web!==browser)return@evaluateJavascript
                    if(result?.startsWith("[")!=true)handler.postDelayed(this,600)
                    else {
                        if(notifications && !visible && target(this@NoticeJob)==origin && mode==ConnectJob.fallback(this@NoticeJob))runCatching{
                            val batch=JSONArray(result)
                            for(i in 0 until batch.length())notifyHome(batch.getString(i))
                        }
                        finish()
                    }
                }
            }
        },800)
        return true
    }
}

fun Context.notifyHome(message:String){
    val manager=getSystemService(NotificationManager::class.java)?:return
    manager.createNotificationChannel(NotificationChannel("home","События дома",NotificationManager.IMPORTANCE_DEFAULT))
    val launch=Intent(this,HomeActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val tap=PendingIntent.getActivity(this,1,launch,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    manager.notify(message.hashCode(), Notification.Builder(this,"home").setSmallIcon(resources.getIdentifier("notice","drawable",packageName))
        .setContentTitle("Мой дом").setContentText(message).setStyle(Notification.BigTextStyle().bigText(message))
        .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(tap).setAutoCancel(true).build())
}
