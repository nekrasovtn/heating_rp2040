package ru.boilernaya.home

import android.app.*
import android.appwidget.*
import android.content.*
import android.graphics.Color
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.*

abstract class ReadingWidget(val kind:String): AppWidgetProvider() {
    override fun onUpdate(c:Context,m:AppWidgetManager,ids:IntArray){
        ids.forEach { Widgets.draw(c,m,it,kind) }
        NoticeJob.sync(c)
    }
    override fun onAppWidgetOptionsChanged(c:Context,m:AppWidgetManager,id:Int,opts:Bundle){
        Widgets.draw(c,m,id,kind)
    }
    override fun onDisabled(c:Context){ NoticeJob.sync(c) }
}

class HomeWidget: ReadingWidget("home")
class HeatWidget: ReadingWidget("heat")
class RoomWidget: ReadingWidget("room")
class VentWidget: ReadingWidget("vent")
class EnergyWidget: ReadingWidget("energy")
class SepticWidget: ReadingWidget("septic")
class SoftWidget: ReadingWidget("soft")
class OxWidget: ReadingWidget("ox")

/** One private, read-only snapshot for every launcher instance. No network calls from receivers. */
object Widgets {
    private val types=listOf(HomeWidget(),RoomWidget(),HeatWidget(),VentWidget(),EnergyWidget(),
        SepticWidget(),SoftWidget(),OxWidget()).associateBy{it.kind}
    private val titles=mapOf("home" to "Мой дом","room" to "Термостат","heat" to "Отопление",
        "vent" to "Вентиляция","energy" to "Энергия","septic" to "Септик","soft" to "Умягчитель","ox" to "Оксидайзер")
    private val colors=mapOf("heat" to "#FFAB7A","vent" to "#6EE0CA","energy" to "#FFD081",
        "septic" to "#69D9ED","soft" to "#91C5FF","ox" to "#FFCF80","room" to "#FFBA9D")
    private fun prefs(c:Context)=c.getSharedPreferences("readings",Context.MODE_PRIVATE)
    private fun ids(c:Context,w:ReadingWidget)=AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c,w.javaClass))
    fun installed(c:Context)=types.values.any{ids(c,it).isNotEmpty()}
    fun background(c:Context)=prefs(c).getBoolean("sync",true) && installed(c)
    fun pin(host:Activity,key:String):Boolean {
        val widget=types[key]?:return false
        val manager=AppWidgetManager.getInstance(host)
        return manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(ComponentName(host,widget.javaClass),null,null)
    }
    fun settings(c:Context,params:JSONObject){
        val room=params.optString("room")
        require(room.isEmpty()||room.matches(Regex("climate\\.[a-z0-9_]{1,250}")))
        prefs(c).edit().putString("room",room).putBoolean("sync",params.getBoolean("sync"))
            .putBoolean("motion",params.getBoolean("motion")).apply()
        NoticeJob.sync(c)
        refresh(c)
    }
    fun info(c:Context,reply:JSONObject):JSONObject {
        val p=prefs(c)
        reply.put("sync",p.getBoolean("sync",true)).put("motion",p.getBoolean("motion",true))
        if(isXiaomi())reply.put("rear",org.json.JSONArray(displays(c).map{
            JSONObject().put("name",it.name).put("id",it.displayId)
        }))
        return reply
    }
    fun init(c:Context):String {
        val p=prefs(c)
        val active=if(c is NoticeJob)background(c) else installed(c)
        return "window.domWidgets=$active;window.domWidgetRoom="+JSONObject.quote(p.getString("room",""))+
            ";window.domWidgetLights="+p.getString("lights","[]")+";"
    }
    fun clear(c:Context){
        stop()
        prefs(c).edit().remove("owner").remove("lights").remove("room").remove("cards").remove("time").apply()
        refresh(c)
    }
    fun accept(c:Context,data:JSONObject):Boolean {
        val p=prefs(c)
        val user=data.getString("user")
        require(user.isNotBlank() && user.length<128)
        val prior=p.getString("owner",null)
        if(c is NoticeJob && (!background(c)||NoticeJob.visible||prior!=null && prior!=user))return false
        if(prior!=null && prior!=user)clear(c)
        val cards=data.getJSONObject("cards")
        require(cards.has("home") && cards.length()<=types.size && cards.toString().length<8192)
        val now=System.currentTimeMillis()
        val edit=p.edit()
        if(c is HomeActivity){
            val extra=data.optJSONArray("extra")
            val valid=Regex("switch[.][a-z0-9_]{1,250}")
            if(extra!=null && extra.length()<=100 && (0 until extra.length()).all{extra.getString(it).matches(valid)})
                edit.putString("lights",extra.toString())
        }
        val raw=cards.toString()
        val changed=p.getString("cards",null)!=raw || now-p.getLong("time",0) !in 0L..59999L
        if(changed)edit.putString("cards",raw).putString("owner",user).putLong("time",now)
        edit.apply()
        if(changed)refresh(c)
        return true
    }
    private fun refresh(c:Context){
        val manager=AppWidgetManager.getInstance(c)
        for(w in types.values)for(id in ids(c,w))draw(c,manager,id,w.kind)
        presentation?.let{ if(it.isShowing)it.setContentView(view(it.context,"home",true).apply(it.context,null)) }
    }
    internal fun draw(c:Context,m:AppWidgetManager,id:Int,key:String){
        val height=m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
        m.updateAppWidget(id,view(c,key,height>=143))
    }
    fun view(c:Context,key:String,tall:Boolean):RemoteViews {
        fun res(type:String,name:String)=c.resources.getIdentifier(name,type,c.packageName)
        fun id(name:String)=res("id",name)
        val home=key=="home"
        val rv=RemoteViews(c.packageName,res("layout",if(home)"widget_home" else "widget_card"))
        val p=prefs(c)
        val row=JSONObject(p.getString("cards","{}")!!).optJSONObject(key)
        fun text(name:String,value:String)=rv.setTextViewText(id(name),value.take(52))
        fun image(name:String,asset:String)=rv.setImageViewResource(id(name),res("drawable","w_$asset"))
        fun show(name:String,on:Boolean)=rv.setViewVisibility(id(name),if(on)View.VISIBLE else View.GONE)
        val at=p.getLong("time",0)
        val age=System.currentTimeMillis()-at
        val stale=at>0 && age !in 0..2700000L
        val stamp=SimpleDateFormat(if(age<86400000L)"HH:mm" else "dd.MM HH:mm",Locale.getDefault()).format(Date(at))
        text("title",row?.optString("label",titles.getValue(key))?:titles.getValue(key))
        text("value",row?.optString("value")?:"—")
        text("detail",row?.optString("detail")?:if(at==0L)"Откройте дом" else "Нет данных")
        text("extra",row?.optString("extra").orEmpty())
        show("extra",tall && !row?.optString("extra").isNullOrEmpty())
        text("stamp",when{at==0L->"Мой дом  ›";stale->"Давно · $stamp";else->"↻  $stamp"})
        if(stale)rv.setTextColor(id("stamp"),Color.parseColor("#FFB484"))
        else rv.setTextColor(id("stamp"),Color.parseColor("#C2D3E5"))
        if(home){
            val cal=Calendar.getInstance()
            val night=if(row==null||row.isNull("night"))cal.get(Calendar.HOUR_OF_DAY) !in 7..18 else row.optBoolean("night")
            val time=if(night)"night" else "day"
            val weather=row?.optString("weather").orEmpty()
            val snow=weather.startsWith("snow")
            val season=if(snow)"snow" else listOf("winter","spring","summer","autumn")[(cal.get(Calendar.MONTH)+1)%12/3]
            val lit=if(row?.optBoolean("lit")==true)"_lit" else ""
            image("sky","sky_${season}_$time")
            image("house","${season}_$time$lit")
            val motion=p.getBoolean("motion",true) && android.animation.ValueAnimator.areAnimatorsEnabled()
            // A GONE ViewFlipper still posts callbacks. Only attach the layers in use.
            rv.removeAllViews(id("clouds"))
            rv.removeAllViews(id("precipitation"))
            if(motion){
                val clouds=RemoteViews(c.packageName,res("layout","widget_drift"))
                for(i in 0..5){
                    val suffix=if(i==0)"" else i.toString()
                    clouds.setImageViewResource(id("cloud_$i"),res("drawable","w_clouds_$time$suffix"))
                }
                rv.addView(id("clouds"),clouds)
                val rain=weather in setOf("rainy","pouring","lightning-rainy","hail")
                if(!stale && (rain || snow))rv.addView(id("precipitation"),
                    RemoteViews(c.packageName,res("layout",if(snow)"widget_snow" else "widget_rain")))
            }
        }else{
            val progress=row?.optInt("progress",-1)?:-1
            show("level",progress in 0..100)
            if(progress>=0)rv.setProgressBar(id("level"),100,progress,false)
            image("machine",if(key=="heat" && row?.optBoolean("flame")==true && !stale)"flame" else key)
            rv.setTextColor(id("title"),Color.parseColor(if(row?.optBoolean("warn")==true)"#FF987F" else colors.getValue(key)))
        }
        val launch=Intent(c,HomeActivity::class.java).setAction("widget.$key")
        rv.setOnClickPendingIntent(id("widget_root"),PendingIntent.getActivity(c,0,launch,PendingIntent.FLAG_IMMUTABLE))
        return rv
    }
    fun destination(intent:Intent)=intent.action?.removePrefix("widget.")?.takeIf{it in types && intent.action=="widget.$it"}
    // Optional foreground test only. Do not select or persist a display automatically.
    private var presentation:Presentation?=null
    private fun isXiaomi()=Build.MANUFACTURER.equals("xiaomi",ignoreCase=true)
    private fun displays(c:Context)=c.getSystemService(DisplayManager::class.java)!!
        .getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION).filter{it.isValid && it.displayId!=0}
    fun stop(){presentation?.dismiss();presentation=null}
    fun present(host:Activity,number:Int):Boolean {
        stop()
        if(number==-1)return true
        if(!isXiaomi() || host.isFinishing || !NoticeJob.visible)return false
        val display=displays(host).firstOrNull{it.displayId==number}?:return false
        val screen=Presentation(host,display)
        screen.setContentView(view(screen.context,"home",true).apply(screen.context,null))
        screen.setOnDismissListener{if(presentation===screen)presentation=null}
        screen.show()
        presentation=screen
        return true
    }
}
