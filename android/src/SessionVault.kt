package ru.boilernaya.home

import android.content.Context
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebView
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** One slot per origin and Connect home. A document can only update its own slot. */
class SessionVault(private val context:Context, private val origin:String, homeId:String) {
    private val prefs=context.getSharedPreferences("home",Context.MODE_PRIVATE)
    private val slot="session:$origin:$homeId"
    private var port: WebMessagePort?=null
    private fun key():SecretKey {
        val store=KeyStore.getInstance("AndroidKeyStore").apply {load(null)}
        (store.getKey("dom_sessions",null) as? SecretKey)?.let{return it}
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("dom_sessions",KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build())
        }.generateKey()
    }
    internal fun read(slot:String=this.slot):String {
        val packed=prefs.getString(slot,null)?:return ""
        return runCatching {
            val bytes=Base64.decode(packed,Base64.NO_WRAP)
            val cipher=Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,bytes.copyOfRange(0,12)))
            cipher.updateAAD(slot.toByteArray())
            String(cipher.doFinal(bytes,12,bytes.size-12),Charsets.UTF_8)
        }.getOrDefault("")
    }
    internal fun save(value:String,slot:String=this.slot) {
        if(value.isEmpty()){
            prefs.edit().remove(slot).apply()
            return
        }
        val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key())
        cipher.updateAAD(slot.toByteArray())
        val data=cipher.iv+cipher.doFinal(value.toByteArray())
        prefs.edit().putString(slot,Base64.encodeToString(data,Base64.NO_WRAP)).apply()
    }
    fun close(){port?.close();port=null}
    fun attach(web:WebView,url:String){
        if(url.substringBefore('?').substringBefore('#')!=origin+Server.START || url!=web.url)return
        close()
        val pair=web.createWebMessageChannel()
        port=pair[0]
        var current=prefs.getString(slot,null)
        pair[0].setWebMessageCallback(object:WebMessagePort.WebMessageCallback(){
            override fun onMessage(sender:WebMessagePort,msg:WebMessage){
                if(port!==pair[0] || current!=prefs.getString(slot,null))return
                val raw=msg.data?:return
                if(raw.length>65536)return
                if(raw.startsWith("dom-mail:")){
                    val req=runCatching { org.json.JSONObject(raw.substring(9)) }.getOrNull()?:return
                    if(req.optString("action")=="snapshot"){
                        val ok=current!=null && runCatching { Widgets.accept(context,req.getJSONObject("data")) }.getOrDefault(false)
                        sender.postMessage(WebMessage(org.json.JSONObject().put("ok",ok).put("id",req.optInt("id")).toString()))
                        return
                    }
                    val host=context as? HomeActivity?:return
                    if(req.optString("action")=="widgets"){
                        sender.postMessage(WebMessage(Widgets.info(host,org.json.JSONObject()).put("id",req.optInt("id")).toString()))
                        return
                    }
                    fun respond(ok:Boolean){
                        if(port===pair[0])sender.postMessage(WebMessage(ConnectJob.status(host)
                            .put("ok",ok).put("id",req.optInt("id")).toString()))
                    }
                    if(req.optString("action")=="permission"){
                        prefs.edit().putBoolean("askedNotices",true).apply()
                        host.mailPermission { NoticeJob.sync(host);respond(it) }
                        return
                    }
                    respond(runCatching {
                        when(req.getString("action")){
                            "enable" -> ConnectJob.bind(host,req.getJSONObject("data"))
                            "disable" -> {
                                prefs.edit().putBoolean("mailWanted",false).apply()
                                ConnectJob.clear(host)
                            }
                            "fallback" -> {
                                if(!ConnectJob.enabled(host))prefs.edit().putBoolean("mailWanted",true)
                                    .putLong("mailFallback",prefs.getLong("mailFallback",System.currentTimeMillis())).apply()
                            }
                            "home" -> {
                                val data=req.getJSONObject("data")
                                prefs.edit().putBoolean("notifications",data.getBoolean("ha"))
                                    .putBoolean("background",data.getBoolean("background")).apply()
                            }
                            "permissions" -> host.startActivity(android.content.Intent(
                                android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,host.packageName))
                            "widgetPrefs" -> Widgets.settings(host,req.getJSONObject("data"))
                            "pin-widget" -> check(Widgets.pin(host,req.getJSONObject("data").getString("key")))
                            "rear" -> check(Widgets.present(host,req.getJSONObject("data").getInt("key")))
                            "status" -> Unit
                            else -> error("action")
                        }
                        NoticeJob.sync(host)
                    }.isSuccess)
                    return
                }
                if(raw.isEmpty()){Widgets.clear(context);ConnectJob.clear(context);NoticeJob.sync(context)}
                if(runCatching{save(raw)}.isSuccess)current=prefs.getString(slot,null)
            }
        })
        val onlyMail=!prefs.getBoolean("notifications",true) ||
            (context is NoticeJob && !prefs.getBoolean("background",true))
        val fallback=if(ConnectJob.fallback(context))prefs.getLong("mailFallback",0) else 0
        val widget=if(context is HomeActivity)Widgets.destination(context.intent) else null
        if(widget!=null && context is HomeActivity)context.intent.action=null
        web.evaluateJavascript(Widgets.init(context)+"window.domWidgetOpen="+org.json.JSONObject.quote(widget.orEmpty())+";"+
            "window.domDirectMail=${ConnectJob.enabled(context) || !ConnectJob.wanted(context)};"+
            "window.domOnlyConnect=$onlyMail;window.domFallbackSince=$fallback",null)
        if(context is HomeActivity && context.intent?.action==ConnectJob.OPEN){
            web.evaluateJavascript("window.domOpenSupport=true",null)
            context.intent.action=null
        }
        web.postWebMessage(WebMessage("dom-session:"+read(),arrayOf(pair[1])),Uri.parse(origin))
    }
}
