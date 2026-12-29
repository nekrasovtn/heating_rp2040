package ru.boilernaya.home

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.ViewOutlineProvider
import android.view.animation.PathInterpolator
import android.widget.*

/** Companion to the WebView's appearance sheet. The activity already applies IME and system insets. */
class SettingsSheet(
    context:Context, title:String, val scroll:ScrollView, solid:Int, ink:Int, glass:Int,
    motion:Boolean, outside:Boolean=true, val onClose:()->Unit
):FrameLayout(context) {
    private fun dp(value:Int)=(value*resources.displayMetrics.density+.5f).toInt()
    private val move=motion && ValueAnimator.areAnimatorsEnabled()
    private val scrim=View(context)
    private val card=object:LinearLayout(context){
        override fun onMeasure(w:Int,h:Int){
            val width=minOf(MeasureSpec.getSize(w),dp(520))
            val height=(MeasureSpec.getSize(h)*.90f).toInt()
            super.onMeasure(MeasureSpec.makeMeasureSpec(width,MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(height,MeasureSpec.AT_MOST))
        }
    }
    private var leaving=false
    init {
        isClickable=true
        scrim.setBackgroundColor(0x32121923)
        if(outside)scrim.setOnClickListener{dismiss()}
        addView(scrim,LayoutParams(MATCH_PARENT,MATCH_PARENT))
        card.orientation=LinearLayout.VERTICAL
        card.isClickable=true
        val opacity=(255*(1-glass.coerceIn(0,90)*.0055)).toInt()
        card.background=GradientDrawable().apply {
            orientation=GradientDrawable.Orientation.TL_BR
            colors=intArrayOf((solid and 0xffffff) or (minOf(255,opacity+23) shl 24),
                (solid and 0xffffff) or (opacity shl 24))
            setStroke(dp(1),(ink and 0xffffff) or 0x19000000)
            val r=dp(29).toFloat()
            cornerRadii=floatArrayOf(r,r,r,r,0f,0f,0f,0f)
        }
        card.outlineProvider=object:ViewOutlineProvider(){
            override fun getOutline(v:View,o:Outline){
                o.setRoundRect(0,0,v.width,v.height+dp(29),dp(29).toFloat())
            }
        }
        card.clipToOutline=true
        val header=LinearLayout(context).apply {
            gravity=Gravity.CENTER_VERTICAL
            setPadding(dp(18),dp(20),dp(18),dp(10))
            isFocusableInTouchMode=true
        }
        header.addView(TextView(context).apply {
            text=title
            textSize=22f
            letterSpacing=-.035f
            typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
            setTextColor(ink)
            setPadding(0,0,dp(8),0)
            if(android.os.Build.VERSION.SDK_INT>=28)isAccessibilityHeading=true
        },LinearLayout.LayoutParams(0,WRAP_CONTENT,1f))
        header.addView(Button(context).apply {
            text="×"
            contentDescription="Закрыть"
            textSize=25f
            typeface=Typeface.create("sans-serif-light",Typeface.NORMAL)
            gravity=Gravity.CENTER
            setTextColor(ink)
            setPadding(0,0,0,0)
            background=GradientDrawable().apply {
                cornerRadius=dp(15).toFloat()
                setColor((ink and 0xffffff) or 0x14000000)
            }
            setOnClickListener{dismiss()}
        },dp(46),dp(46))
        card.addView(header,LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT))
        scroll.isFillViewport=false
        scroll.overScrollMode=View.OVER_SCROLL_IF_CONTENT_SCROLLS
        card.addView(scroll,LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT))
        addView(card,LayoutParams(MATCH_PARENT,WRAP_CONTENT,Gravity.CENTER_HORIZONTAL or Gravity.BOTTOM))
        if(move){
            scrim.alpha=0f
            card.alpha=.2f
            card.translationY=dp(45).toFloat()
            card.animate().translationY(0f).alpha(1f).setDuration(290)
                .setInterpolator(PathInterpolator(.17f,.8f,.28f,1f)).start()
            scrim.animate().alpha(1f).setDuration(240).start()
        }
        header.requestFocus()
    }
    fun dismiss(){
        if(leaving)return
        leaving=true
        (context.getSystemService(Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager)
            .hideSoftInputFromWindow(windowToken,0)
        if(!move)return onClose()
        scrim.animate().alpha(0f).setDuration(155).start()
        card.animate().translationY(dp(32).toFloat()).alpha(0f).setDuration(155)
            .setInterpolator(android.view.animation.AccelerateInterpolator()).withEndAction{onClose()}.start()
    }
}
