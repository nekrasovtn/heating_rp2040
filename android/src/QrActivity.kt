@file:Suppress("DEPRECATION")

package ru.boilernaya.home

import android.app.Activity
import android.content.Intent
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.view.View
import android.view.WindowInsets
import zxingcpp.BarcodeReader
import android.hardware.Camera
import android.os.Bundle
import android.view.Gravity
import android.view.TextureView
import android.view.WindowManager
import android.widget.*
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

/** Native preview only. One frame at a time, no files, network or WebView camera access. */
class QrActivity : Activity(), TextureView.SurfaceTextureListener {
    private lateinit var preview: TextureView
    private lateinit var hint: TextView
    private val worker = Executors.newSingleThreadExecutor()
    private var camera: Camera? = null
    private var active = false
    private val decoder = QrDecoder()
    private var misses = 0
    private var decoding = false
    private var focusMode: String? = null

    private fun focus(cam: Camera) {
        if (camera !== cam || focusMode == null) return
        runCatching {
            cam.cancelAutoFocus()
            cam.autoFocus { _, current ->
                // Release the focus lock so continuous AF can follow changes in distance.
                preview.postDelayed({
                    if (current === camera) runCatching { current.cancelAutoFocus() }
                }, 1100)
            }
        }
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)
        if(android.os.Build.VERSION.SDK_INT>=30){
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { view,insets->
                val bars=insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom)
                insets
            }
        }
        preview = TextureView(this)
        preview.setOnClickListener { camera?.let { focus(it) } }
        root.addView(preview, FrameLayout.LayoutParams(-1,-1,Gravity.CENTER))
        preview.surfaceTextureListener = this
        root.addView(object:View(this){
            private val brush=Paint(Paint.ANTI_ALIAS_FLAG)
            private val path=Path()
            private val frame=RectF()
            override fun onDraw(canvas:Canvas){
                val edge=minOf(width*.76f,height*.50f)
                val x=(width-edge)/2
                val y=(height-edge)/2
                val r=dp(26).toFloat().coerceAtMost(edge/5)
                frame.set(x,y,x+edge,y+edge)
                path.reset()
                path.addRect(0f,0f,width.toFloat(),height.toFloat(),Path.Direction.CW)
                path.addRoundRect(frame,r,r,Path.Direction.CCW)
                brush.style=Paint.Style.FILL
                brush.color=0x9c061224.toInt()
                canvas.drawPath(path,brush)
                brush.color=0xff95ffe2.toInt()
                brush.style=Paint.Style.STROKE
                brush.strokeWidth=dp(4).toFloat()
                brush.strokeCap=Paint.Cap.ROUND
                canvas.save()
                repeat(4){
                    canvas.drawArc(x,y,x+2*r,y+2*r,180f,90f,false,brush)
                    canvas.drawLine(x,y+r,x,y+1.65f*r,brush)
                    canvas.drawLine(x+r,y,x+1.65f*r,y,brush)
                    canvas.rotate(90f,width/2f,height/2f)
                }
                canvas.restore()
                if(camera!=null && active){
                    val k=android.os.SystemClock.uptimeMillis()%3600L
                    val line=y+r+(edge-2*r)*(.5f-.5f*kotlin.math.cos(k*.00174533f))
                    brush.strokeWidth=dp(1).toFloat()
                    brush.alpha=175
                    canvas.drawLine(x+r,line,x+edge-r,line,brush)
                }
                postInvalidateOnAnimation()
            }
        })
        fun chip(title:String,click:()->Unit)=Button(this).apply{
            isAllCaps=false
            text=title
            textSize=15f
            minWidth=0
            setTextColor(Color.WHITE)
            background=GradientDrawable().apply {
                cornerRadius=dp(24).toFloat()
                setColor(0x9a23364a.toInt())
                setStroke(dp(1),0x44ffffff)
            }
            setPadding(dp(16),0,dp(16),0)
            setOnClickListener{click()}
        }
        root.addView(chip("Закрыть"){ finish() },FrameLayout.LayoutParams(-2,dp(46),Gravity.TOP or Gravity.START).apply{
            setMargins(dp(14),dp(14),dp(14),0)
        })
        torch=chip("Фонарик"){toggleTorch()}
        torch.visibility=View.INVISIBLE
        root.addView(torch,FrameLayout.LayoutParams(-2,dp(46),Gravity.TOP or Gravity.END).apply{
            setMargins(dp(14),dp(14),dp(14),0)
        })
        hint=TextView(this).apply{
            text="Наведите на QR-код дома • Коснитесь для фокусировки"
            textSize=15f
            setTextColor(Color.WHITE)
            gravity=Gravity.CENTER
            setShadowLayer(6f,0f,1f,Color.BLACK)
        }
        val landscape=resources.configuration.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE
        if(landscape)root.addView(hint,FrameLayout.LayoutParams(dp(145),-2,Gravity.START or Gravity.CENTER_VERTICAL).apply{
            setMargins(dp(12),0,dp(12),0)
        }) else root.addView(hint,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM).apply{
            setMargins(dp(24),0,dp(24),dp(76))
        })
        val bar=LinearLayout(this)
        fun add(button:Button)=bar.addView(button,LinearLayout.LayoutParams(0,dp(48),1f).apply{setMargins(dp(5),0,dp(5),0)})
        add(chip("Из галереи"){
            val pick=Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                type="image/*"
                addCategory(Intent.CATEGORY_OPENABLE)
            }
            runCatching { startActivityForResult(pick,1) }.onFailure { hint.text="Не удалось открыть галерею" }
        })
        add(chip("Ввести ссылку"){setResult(RESULT_FIRST_USER);finish()})
        root.addView(bar,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM).apply{setMargins(dp(10),0,dp(10),dp(14))})
        setContentView(root)
    }
    private lateinit var torch:Button
    private fun dp(n:Int)=(n*resources.displayMetrics.density).roundToInt()
    private fun toggleTorch(){
        val cam=camera?:return
        runCatching{
            val p=cam.parameters
            val on=p.flashMode!=Camera.Parameters.FLASH_MODE_TORCH
            p.flashMode=if(on)Camera.Parameters.FLASH_MODE_TORCH else Camera.Parameters.FLASH_MODE_OFF
            cam.parameters=p
            torch.text=if(on)"Погасить" else "Фонарик"
        }.onFailure{torch.visibility=View.INVISIBLE}
    }
    private val nativeReader by lazy {
        runCatching{BarcodeReader(BarcodeReader.Options(formats=setOf(BarcodeReader.Format.QR_CODE),
            tryHarder=true,tryRotate=true,tryInvert=true,tryDownscale=true))}.getOrNull()
    }
    private fun decode(frame:ByteArray,w:Int,h:Int):String? {
        val codes=runCatching {nativeReader?.read(frame,w,h)?.mapNotNull{it.text?.trim()?.removePrefix("\uFEFF")}}.getOrNull()
        return codes?.firstOrNull{Connect.existingHome(it)!=null || Connect.invitation(it)!=null}
            ?:decoder.decode(frame,w,h)?:codes?.firstOrNull()
    }
    override fun onResume() { super.onResume(); active=true; preview.surfaceTexture?.let { start(it) } }
    override fun onPause() { active=false; stopCamera(); super.onPause() }
    override fun onDestroy() { worker.shutdownNow(); super.onDestroy() }
    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) = start(texture)
    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) {}
    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) {}
    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean { stopCamera(); return true }

    private fun stopCamera() {
        val old = camera ?: return
        camera = null
        runCatching { old.setPreviewCallback(null); old.stopPreview() }
        old.release()
    }

    private fun start(surface: SurfaceTexture) {
        if (!active || camera != null) return
        try {
            val info = Camera.CameraInfo()
            val id = (0 until Camera.getNumberOfCameras()).firstOrNull {
                Camera.getCameraInfo(it,info)
                info.facing == Camera.CameraInfo.CAMERA_FACING_BACK
            } ?: error("No rear camera")
            val cam = Camera.open(id)
            camera = cam
            val rotation = (info.orientation - 90 * windowManager.defaultDisplay.rotation + 360) % 360
            cam.setDisplayOrientation(rotation)
            val params = cam.parameters
            val size = params.supportedPreviewSizes.minBy { kotlin.math.abs(it.width * it.height - 1280*720) }
            params.setPreviewSize(size.width,size.height)
            params.previewFormat = android.graphics.ImageFormat.NV21
            focusMode = listOf(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE,
                Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO, Camera.Parameters.FOCUS_MODE_AUTO)
                .firstOrNull { it in params.supportedFocusModes.orEmpty() }
            focusMode?.let { params.focusMode = it }
            cam.parameters = params
            val w = if (rotation%180==0) size.width else size.height
            val h = if (rotation%180==0) size.height else size.width
            val scale = max(preview.width.toFloat()/w, preview.height.toFloat()/h)
            preview.layoutParams = FrameLayout.LayoutParams((w*scale).roundToInt(),(h*scale).roundToInt(),Gravity.CENTER)
            surface.setDefaultBufferSize(size.width,size.height)
            cam.setPreviewTexture(surface)
            cam.startPreview()
            torch.text="Фонарик"
            torch.visibility=if(Camera.Parameters.FLASH_MODE_TORCH in params.supportedFlashModes.orEmpty())View.VISIBLE else View.INVISIBLE
            val actual = cam.parameters.previewSize
            misses = 0
            preview.postDelayed({ focus(cam) },500)
            scan(cam,actual.width,actual.height)
        } catch (_:Exception) {
            stopCamera()
            hint.text = "Не удалось открыть камеру. Проверьте разрешение или введите ссылку."
        }
    }

    private fun accept(raw:String?):Boolean {
        if(raw==null || raw.length>4096)return false
        if(Connect.existingHome(raw)==null && Connect.invitation(raw)==null){
            hint.text="Это другой QR-код. Покажите приглашение или ссылку дома Connect."
            return false
        }
        stopCamera()
        setResult(RESULT_OK,Intent().putExtra("link",raw))
        finish()
        return true
    }

    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?){
        super.onActivityResult(requestCode,resultCode,data)
        val uri=data?.data?.takeIf{it.scheme=="content"}?:return
        if(requestCode!=1 || resultCode!=RESULT_OK)return
        hint.text="Проверяем изображение…"
        worker.execute {
            val result=runCatching {
                val opts=android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds=true }
                fun load()=contentResolver.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it,null,opts) }
                load()
                require(opts.outWidth>0 && opts.outHeight>0)
                opts.inJustDecodeBounds=false
                while(max(opts.outWidth,opts.outHeight)/opts.inSampleSize.coerceAtLeast(1)>2048)
                    opts.inSampleSize=opts.inSampleSize.coerceAtLeast(1)*2
                val bitmap=load()?:return@runCatching null
                val w=bitmap.width
                val h=bitmap.height
                val pixels=IntArray(w*h)
                bitmap.getPixels(pixels,0,w,0,0,w,h)
                bitmap.recycle()
                val grey=ByteArray(w*h){ (pixels[it] shr 8).toByte() }
                decode(grey,w,h)?.let { return@runCatching it }
                repeat(4){ decoder.decode(grey,w,h)?.let { return@runCatching it } }
                null
            }.getOrNull()
            runOnUiThread {
                if(!isFinishing && !isDestroyed && !accept(result) && result==null)
                    hint.text="QR не найден. Выберите более чёткий снимок или наведите камеру."
            }
        }
    }

    private fun scan(cam:Camera,w:Int,h:Int) {
        var next=0L
        var checkPreview=0L
        fun submit(frame:ByteArray,width:Int,height:Int){
            decoding=true
            worker.execute {
                val raw=runCatching { decode(frame,width,height) }.getOrNull()
                runOnUiThread {
                    decoding=false
                    if(cam!==camera || !active || accept(raw))return@runOnUiThread
                    if(++misses%24==0){
                        focus(cam)
                        if(raw==null)hint.text="Покажите все четыре угла QR-кода или выберите снимок экрана."
                    }
                }
            }
        }
        cam.setPreviewCallback { data,_ ->
            val now=android.os.SystemClock.elapsedRealtime()
            if(cam!==camera || !active || decoding || now<next || data==null || data.size<w*h)
                return@setPreviewCallback
            next=now+120
            submit(data.copyOf(w*h),w,h)
        }
        // Some HALs pad rows or stop NV21 callbacks after focus. Sample what the
        // user sees as well, without including the overlay or writing images.
        preview.postDelayed(object:Runnable{
            override fun run(){
                if(camera!==cam || !active)return
                val now=android.os.SystemClock.elapsedRealtime()
                if(!decoding && now>=checkPreview && preview.isAvailable){
                    checkPreview=now+1700
                    val width=preview.width.coerceAtMost(if(preview.width>preview.height)1440 else 880)
                    val height=width*preview.height/preview.width.coerceAtLeast(1)
                    val bitmap=runCatching{preview.getBitmap(width,height)}.getOrNull()
                    if(bitmap!=null){
                        val pixels=IntArray(width*height)
                        bitmap.getPixels(pixels,0,width,0,0,width,height)
                        bitmap.recycle()
                        submit(ByteArray(pixels.size){(pixels[it] shr 8).toByte()},width,height)
                    }
                }
                preview.postDelayed(this,275)
            }
        },900)
    }
}
