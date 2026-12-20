package ru.boilernaya.home

import android.app.Activity
import android.app.AlertDialog
import android.app.PendingIntent
import android.content.*
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import org.json.JSONObject
import java.io.File
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

// Only the developer channel. No HA address, token or identifier is sent to GitHub.
private const val BASE="https://raw.githubusercontent.com/nekrasovtn/heating_rp2040/developer/boilernaya/app/android/"
private const val LIMIT=16*1024*1024
private fun fetch(name:String,limit:Int):ByteArray {
    val c=URL(BASE+name).openConnection() as HttpsURLConnection
    try {
        c.instanceFollowRedirects=false
        c.useCaches=false
        c.connectTimeout=9000
        c.readTimeout=16000
        check(c.responseCode==200 && c.contentLengthLong<=limit)
        return c.inputStream.use { input ->
            val out=java.io.ByteArrayOutputStream()
            val buffer=ByteArray(32768)
            while(true){
                val n=input.read(buffer)
                if(n<0)break
                check(out.size()+n<=limit)
                out.write(buffer,0,n)
            }
            out.toByteArray()
        }
    } finally { c.disconnect() }
}

@Suppress("DEPRECATION")
class Updates(private val host:Activity) {
    private val prefs=host.getSharedPreferences("home",Context.MODE_PRIVATE)
    private val pm=host.packageManager
    private val installed=pm.getPackageInfo(host.packageName,PackageManager.GET_SIGNATURES)
    private var busy=false
    private var awaiting=false
    private var active=false
    private val startedAt=android.os.SystemClock.elapsedRealtime()
    private var firstResume=true
    private fun toast(text:String)=Toast.makeText(host,text,Toast.LENGTH_LONG).show()
    fun pause(){ active=false }
    fun resume(){
        active=true
        if(awaiting){
            awaiting=false
            if(pm.canRequestPackageInstalls())checkNow(true)
        }else checkNow(false,firstResume)
        firstResume=false
    }
    fun checkNow(manual:Boolean,startup:Boolean=false){
        if(busy)return
        val now=System.currentTimeMillis()
        if(!manual && (!prefs.getBoolean("autoUpdate",true) || now-prefs.getLong("lastCheck",0) in 0 until 21600000L))return
        busy=true
        if(manual)toast("Проверяем обновления «Моего дома»…")
        Thread {
            val result=runCatching {
                val meta=JSONObject(String(fetch("update.json",4096),Charsets.UTF_8))
                val code=meta.getInt("versionCode")
                if(code<=installed.versionCode)return@runCatching null
                val apk=fetch("moy-dom.apk",LIMIT)
                val digest=MessageDigest.getInstance("SHA-256").digest(apk).joinToString(""){"%02x".format(it)}
                check(digest==meta.getString("sha256"))
                val file=File.createTempFile("verified-", ".apk",host.cacheDir)
                try{
                    file.writeBytes(apk)
                    val info=checkNotNull(pm.getPackageArchiveInfo(file.path,PackageManager.GET_SIGNATURES))
                    check(info.packageName==host.packageName && info.versionCode==code)
                    val signer=checkNotNull(installed.signatures).single()
                    check(info.signatures?.singleOrNull()==signer)
                    Pair(info.versionName ?: code.toString(),apk)
                }finally{file.delete()}
            }
            host.runOnUiThread{
                busy=false
                if(!active || host.isDestroyed || host.isFinishing)return@runOnUiThread
                if(result.isFailure){
                    if(manual)toast("Не удалось проверить обновление. Проверьте доступ к GitHub.")
                    return@runOnUiThread
                }
                if(!manual && !prefs.getBoolean("autoUpdate",true))return@runOnUiThread
                prefs.edit().putLong("lastCheck",now).apply()
                val update=result.getOrNull()
                if(update==null){
                    if(manual)toast("Установлена актуальная версия")
                    return@runOnUiThread
                }
                val (version,bytes)=update
                val allowed=pm.canRequestPackageInstalls()
                if(startup && allowed && prefs.getBoolean("installOnStart",false) &&
                    android.os.SystemClock.elapsedRealtime()-startedAt<12000){
                    toast("Устанавливаем «Мой дом» $version")
                    install(bytes)
                    return@runOnUiThread
                }
                AlertDialog.Builder(host).setTitle("Мой дом $version")
                    .setMessage(if(allowed)"Обновление загружено, подпись проверена. Приложение перезапустится. Сохраните изменения перед установкой."
                        else "Обновление готово. Разрешите «Моему дому» устанавливать приложения в настройках Android. После возврата продолжим установку.")
                    .setNegativeButton("Позже",null)
                    .setPositiveButton(if(allowed)"Установить" else "Разрешить"){ _,_->
                        if(allowed)install(bytes) else {
                            awaiting=true
                            runCatching {host.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+host.packageName)))}
                                .onFailure{awaiting=false;toast("Откройте настройки установки приложений Android")}
                        }
                    }.show()
            }
        }.start()
    }
    private fun install(bytes:ByteArray){
        busy=true
        Thread {
            val installer=pm.packageInstaller
            val result=runCatching {
                val params=PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
                params.setAppPackageName(host.packageName)
                params.setSize(bytes.size.toLong())
                if(Build.VERSION.SDK_INT>=31)params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                val id=installer.createSession(params)
                try {
                    installer.openSession(id).use{ session ->
                        session.openWrite("base.apk",0,bytes.size.toLong()).use{ out->out.write(bytes); session.fsync(out) }
                        val flags=PendingIntent.FLAG_UPDATE_CURRENT or (if(Build.VERSION.SDK_INT>=31)PendingIntent.FLAG_MUTABLE else 0)
                        val callback=PendingIntent.getBroadcast(host,id,Intent(host,InstallResult::class.java),flags)
                        session.commit(callback.intentSender)
                    }
                }catch(e:Exception){installer.abandonSession(id);throw e}
            }
            host.runOnUiThread{busy=false;if(result.isFailure)toast("Android не смог установить обновление")}
        }.start()
    }
}

class InstallResult:BroadcastReceiver(){
    @Suppress("DEPRECATION")
    override fun onReceive(context:Context,intent:Intent){
        when(intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE)){
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm=intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?:return
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS -> Unit
            else -> Toast.makeText(context,"Обновление не установлено. Повторите проверку в настройках.",Toast.LENGTH_LONG).show()
        }
    }
}
