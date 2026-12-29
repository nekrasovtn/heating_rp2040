package ru.boilernaya.home

import android.app.*
import android.app.job.*
import android.content.*
import org.json.JSONObject
import java.net.URL
import java.util.UUID
import javax.net.ssl.HttpsURLConnection

/** Independent of the HA session, tunnel, WebView and location permissions. */
class ConnectJob : JobService() {
    companion object {
        const val OPEN="ru.boilernaya.home.SUPPORT"
        private const val JOB=2502
        private const val SLOT="connect:mail"
        private fun prefs(c:Context)=c.getSharedPreferences("home",MODE_PRIVATE)
        private fun vault(c:Context)=SessionVault(c,"","")
        private fun current(c:Context)=runCatching { JSONObject(vault(c).read(SLOT)) }.getOrNull()
        fun enabled(c:Context)=prefs(c).getLong("mailUntil",0)>System.currentTimeMillis()/1000
        fun wanted(c:Context)=prefs(c).getBoolean("mailWanted",true)
        fun fallback(c:Context)=wanted(c) && !enabled(c) && prefs(c).getLong("mailFallback",0)>0
        fun status(c:Context):JSONObject {
            val p=prefs(c)
            val id=p.getString("mailInstall",null)?:UUID.randomUUID().toString().replace("-","").also {
                p.edit().putString("mailInstall",it).apply()
            }
            return JSONObject().put("installation",id).put("enabled",enabled(c))
                .put("until",p.getLong("mailUntil",0)).put("checked",p.getLong("mailChecked",0))
                .put("wanted",wanted(c)).put("fallback",fallback(c)).put("https",NoticeJob.https(c)!=null)
                .put("backgroundReady",NoticeJob.signedIn(c)!=null)
                .put("ha",p.getBoolean("notifications",true)).put("background",p.getBoolean("background",true))
                .put("asked",p.getBoolean("askedNotices",false))
                .put("permission",c.getSystemService(NotificationManager::class.java).areNotificationsEnabled())
        }
        fun bind(c:Context,data:JSONObject){
            val origin=data.getString("server")
            require(Server.origin(origin)==origin && origin.startsWith("https://"))
            require(Regex("[a-zA-Z0-9_-]{40,128}").matches(data.getString("token")))
            val until=data.getLong("until")
            require(until>System.currentTimeMillis()/1000)
            val scheduler=c.getSystemService(JobScheduler::class.java)
            vault(c).save(data.toString(),SLOT)
            prefs(c).edit().putBoolean("mailWanted",true).remove("mailFallback").putLong("mailUntil",until).remove("mailChecked").remove("mailSeen").apply()
            val info=JobInfo.Builder(JOB,ComponentName(c,ConnectJob::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(900000L).setPersisted(true).build()
            if(scheduler.schedule(info)!=JobScheduler.RESULT_SUCCESS){clear(c);error("schedule")}
        }
        fun clear(c:Context){
            prefs(c).edit().remove("mailFallback").apply()
            if(!prefs(c).contains(SLOT))return
            val old=current(c)
            prefs(c).edit().remove(SLOT).remove("mailUntil").remove("mailChecked").remove("mailSeen").apply()
            c.getSystemService(JobScheduler::class.java).cancel(JOB)
            val manager=c.getSystemService(NotificationManager::class.java)
            manager.activeNotifications.filter { it.tag=="connect" }.forEach { manager.cancel(it.tag,it.id) }
            if(old!=null)Thread { runCatching { request(old,"disconnect") } }.start()
        }
        private fun request(cfg:JSONObject,action:String):JSONObject?{
            val conn=URL(cfg.getString("server")+"/connect/api/v1/mobile/"+action).openConnection() as HttpsURLConnection
            try {
                conn.connectTimeout=10000
                conn.readTimeout=12000
                conn.instanceFollowRedirects=false
                conn.useCaches=false
                conn.requestMethod="POST"
                conn.setRequestProperty("Authorization","Bearer "+cfg.getString("token"))
                if(conn.responseCode==401)return null
                check(conn.responseCode==200)
                val bytes=conn.inputStream.use { stream ->
                    val out=java.io.ByteArrayOutputStream()
                    val buffer=ByteArray(8192)
                    while(true){
                        val n=stream.read(buffer)
                        if(n<0)break
                        check(out.size()+n<=262144)
                        out.write(buffer,0,n)
                    }
                    out.toByteArray()
                }
                return JSONObject(String(bytes,Charsets.UTF_8))
            } finally {conn.disconnect()}
        }
    }

    @Volatile private var running:JobParameters?=null
    override fun onStopJob(params:JobParameters):Boolean {running=null;return false}
    override fun onStartJob(params:JobParameters):Boolean {
        val p=prefs(this)
        val snapshot=p.getString(SLOT,null)?:return false
        if(!enabled(this)){clear(this);return false}
        val manager=getSystemService(NotificationManager::class.java)
        if(!manager.areNotificationsEnabled())return false
        running=params
        Thread {
            try {
                val cfg=current(this)?:return@Thread
                val result=request(cfg,"inbox")
                android.os.Handler(mainLooper).post {
                    if(running===params && p.getString(SLOT,null)==snapshot){
                        if(result==null)clear(this) else runCatching { deliver(result,manager) }
                    }
                }
            } catch(_:Exception){ /* Offline: retry at the next system interval. */ }
            finally {
                android.os.Handler(mainLooper).post {
                    if(running===params){running=null;jobFinished(params,false)}
                }
            }
        }.start()
        return true
    }
    private fun deliver(batch:JSONObject,manager:NotificationManager){
        val p=prefs(this)
        val seen=p.getStringSet("mailSeen",emptySet()).orEmpty()
        val latest=mutableSetOf<String>()
        manager.createNotificationChannel(NotificationChannel("connect","Connect и ответы",NotificationManager.IMPORTANCE_DEFAULT))
        fun post(key:String,title:String,body:String,reply:Boolean){
            if(!latest.add(key) || key in seen)return
            val launch=Intent(this,HomeActivity::class.java).apply {
                if(reply)action=OPEN
                addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            val tap=PendingIntent.getActivity(this,if(reply) 3 else 2,launch,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            manager.notify("connect",key.hashCode(), Notification.Builder(this,"connect")
                .setSmallIcon(resources.getIdentifier("notice","drawable",packageName))
                .setContentTitle(title).setContentText(body).setStyle(Notification.BigTextStyle().bigText(body))
                .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(tap).setAutoCancel(true).build())
        }
        val news=batch.getJSONArray("messages")
        for(i in news.length()-1 downTo 0){
            val n=news.getJSONObject(i)
            post(n.getString("id"),"Connect · "+n.getString("title"),n.getString("body"),false)
        }
        val answers=batch.getJSONArray("answers")
        for(i in answers.length()-1 downTo 0){
            val id=answers.getLong(i)
            post("reply:$id","Мой дом · Поддержка","Получен ответ на обращение №$id",true)
        }
        p.edit().putStringSet("mailSeen",latest).putLong("mailChecked",System.currentTimeMillis()).apply()
    }
}
