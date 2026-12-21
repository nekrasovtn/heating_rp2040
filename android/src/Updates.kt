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
    private val cache=File(host.cacheDir,"home-update.apk")
    private var checking=false
    private var manualRequest=false
    private var active=false
    private val startedAt=android.os.SystemClock.elapsedRealtime()
    private var firstResume=true
    private var deferred:(()->Unit)?=null
    private fun toast(text:String)=Toast.makeText(host,text,Toast.LENGTH_LONG).show()
    companion object {
        // PackageInstaller replies through an explicit, non-exported receiver. Only
        // a resumed screen may launch its confirmation, including on Android 15+.
        private var foreground:Updates?=null
        private var confirmation:Intent?=null
        private var installing=false
        fun result(context:Context,intent:Intent){
            val status=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE)
            installing=false
            confirmation=null
            if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
                confirmation=intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                if(confirmation!=null){
                    foreground?.confirm()
                    return
                }
            }
            if(status==PackageInstaller.STATUS_SUCCESS)return
            context.getSharedPreferences("home",Context.MODE_PRIVATE).edit().remove("lastCheck").apply()
            val reason=when(status){
                PackageInstaller.STATUS_FAILURE_ABORTED -> "Установка отменена"
                PackageInstaller.STATUS_FAILURE_BLOCKED -> "Android заблокировал установку. Проверьте разрешение на установку приложений."
                PackageInstaller.STATUS_FAILURE_STORAGE -> "Недостаточно места для обновления"
                PackageInstaller.STATUS_FAILURE_CONFLICT -> "Android обнаружил конфликт с установленной версией"
                else -> "Android не установил обновление (код $status)"
            }
            Toast.makeText(context,reason,Toast.LENGTH_LONG).show()
        }
    }
    private fun confirm(){
        val intent=confirmation?:return
        if(!active || host.isFinishing || host.isDestroyed)return
        try{
            host.startActivity(intent)
            confirmation=null
        }catch(e:RuntimeException){
            confirmation=null
            prefs.edit().remove("lastCheck").apply()
            toast("Android не открыл окно установки. Проверьте разрешение для «Моего дома».")
        }
    }
    fun pause(){
        active=false
        if(foreground===this)foreground=null
    }
    fun resume(){
        active=true
        foreground=this
        val startup=firstResume
        firstResume=false
        if(confirmation!=null)return confirm()
        val pending=deferred
        deferred=null
        if(pending!=null)return pending()
        val time=prefs.getLong("installAfterPermission",0)
        if(time!=0L){
            prefs.edit().remove("installAfterPermission").apply()
            if(System.currentTimeMillis()-time in 0..600000L){
                if(pm.canRequestPackageInstalls())checkNow(true,approved=true)
                else toast("Нет разрешения на установку приложений")
                return
            }
        }
        checkNow(false,startup)
    }
    private fun verified(meta:JSONObject):Pair<String,ByteArray>{
        val code=meta.getInt("versionCode")
        val hash=meta.getString("sha256")
        require(code>installed.versionCode && hash.matches(Regex("[a-f0-9]{64}")))
        fun valid(data:ByteArray)=MessageDigest.getInstance("SHA-256").digest(data).joinToString(""){"%02x".format(it)}==hash
        val saved=if(cache.length() in 1..LIMIT.toLong())cache.readBytes().takeIf(::valid) else null
        val apk=saved?:fetch("moy-dom.apk?v=$hash",LIMIT)
        check(valid(apk))
        if(saved==null)cache.writeBytes(apk)
        val info=checkNotNull(pm.getPackageArchiveInfo(cache.path,PackageManager.GET_SIGNATURES))
        check(info.packageName==host.packageName && info.versionCode==code)
        check(info.signatures?.singleOrNull()==checkNotNull(installed.signatures).single())
        prefs.edit().putString("verifiedUpdate",meta.toString()).apply()
        return Pair(info.versionName ?: code.toString(),apk)
    }
    fun checkNow(manual:Boolean,startup:Boolean=false,approved:Boolean=false){
        if(confirmation!=null)return confirm()
        if(installing){if(manual)toast("Обновление передано Android");return}
        if(checking){
            if(manual){manualRequest=true;toast("Проверяем обновления…")}
            return
        }
        val now=System.currentTimeMillis()
        if(!manual && (!prefs.getBoolean("autoUpdate",true) || now-prefs.getLong("lastCheck",0) in 0 until 21600000L))return
        checking=true
        manualRequest=manual
        if(manual)toast(if(approved)"Подготовка установки…" else "Проверяем обновления «Моего дома»…")
        Thread {
            val result=runCatching {
                val meta=if(approved)JSONObject(checkNotNull(prefs.getString("verifiedUpdate",null)))
                    else JSONObject(String(fetch("update.json?t="+now/60000,4096),Charsets.UTF_8))
                if(meta.getInt("versionCode")<=installed.versionCode){
                    cache.delete()
                    return@runCatching null
                }
                verified(meta)
            }
            host.runOnUiThread{
                checking=false
                if(host.isDestroyed || host.isFinishing)return@runOnUiThread
                val requested=manualRequest
                val display={showResult(result,requested,startup,approved)}
                if(active)display() else deferred=display
            }
        }.start()
    }
    private fun showResult(result:Result<Pair<String,ByteArray>?>,manual:Boolean,startup:Boolean,approved:Boolean){
        if(!manual && !prefs.getBoolean("autoUpdate",true))return
        if(result.isFailure){
            if(manual)toast("Не удалось загрузить или проверить обновление. Проверьте доступ к GitHub.")
            return
        }
        val update=result.getOrNull()
        if(update==null){
            prefs.edit().putLong("lastCheck",System.currentTimeMillis()).apply()
            if(manual)toast("Установлена актуальная версия")
            return
        }
        val (version,bytes)=update
        val allowed=pm.canRequestPackageInstalls()
        val auto=startup && !manual && prefs.getBoolean("installOnStart",false) &&
            android.os.SystemClock.elapsedRealtime()-startedAt<12000
        if(allowed && (approved || auto))return install(bytes,auto)
        AlertDialog.Builder(host).setTitle("Мой дом $version")
            .setMessage(if(allowed)"Подпись проверена. Сохраните изменения перед установкой."
                else "Разрешите «Моему дому» устанавливать приложения в настройках Android. По возвращении откроется установка.")
            .setNegativeButton("Позже"){_,_->prefs.edit().putLong("lastCheck",System.currentTimeMillis()).apply()}
            .setPositiveButton(if(allowed)"Установить" else "Разрешить и установить"){ _,_->
                if(allowed)install(bytes,false) else {
                    prefs.edit().putLong("installAfterPermission",System.currentTimeMillis()).apply()
                    runCatching {host.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+host.packageName)))}
                        .onFailure{prefs.edit().remove("installAfterPermission").apply();toast("Откройте настройки установки приложений Android")}
                }
            }.show()
    }
    private fun install(bytes:ByteArray,auto:Boolean){
        if(installing)return
        installing=true
        toast("Передаём обновление Android…")
        Thread {
            val installer=pm.packageInstaller
            val result=runCatching {
                val params=PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
                params.setAppPackageName(host.packageName)
                params.setSize(bytes.size.toLong())
                if(Build.VERSION.SDK_INT>=31)params.setRequireUserAction(if(auto)PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED else PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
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
            if(result.isFailure)host.runOnUiThread{
                installing=false
                prefs.edit().remove("lastCheck").apply()
                toast("Android не смог подготовить установку")
            }
        }.start()
    }
}

class InstallResult:BroadcastReceiver(){
    override fun onReceive(context:Context,intent:Intent)=Updates.result(context,intent)
}
