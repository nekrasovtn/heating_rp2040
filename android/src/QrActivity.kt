@file:Suppress("DEPRECATION")

package ru.boilernaya.home

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.SurfaceTexture
import android.hardware.Camera
import android.os.Bundle
import android.view.Gravity
import android.view.TextureView
import android.view.WindowManager
import android.widget.*
import com.google.zxing.BinaryBitmap
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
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

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)
        preview = TextureView(this)
        root.addView(preview, FrameLayout.LayoutParams(-1,-1,Gravity.CENTER))
        preview.surfaceTextureListener = this
        hint = TextView(this).apply {
            text = "Наведите камеру на QR-код Connect"
            textSize = 18f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setBackgroundColor(0xB0101823.toInt())
            setPadding(32,100,32,48)
        }
        root.addView(hint, FrameLayout.LayoutParams(-1,-2,Gravity.TOP))
        root.addView(Button(this).apply {
            text = "Ввести ссылку вручную"
            isAllCaps = false
            setOnClickListener { setResult(RESULT_FIRST_USER); finish() }
        }, FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
            bottomMargin = (54 * resources.displayMetrics.density).toInt()
        })
        setContentView(root)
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
        runCatching { old.setOneShotPreviewCallback(null); old.stopPreview() }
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
            if (Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE in params.supportedFocusModes)
                params.focusMode = Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE
            cam.parameters = params
            val w = if (rotation%180==0) size.width else size.height
            val h = if (rotation%180==0) size.height else size.width
            val scale = max(preview.width.toFloat()/w, preview.height.toFloat()/h)
            preview.layoutParams = FrameLayout.LayoutParams((w*scale).roundToInt(),(h*scale).roundToInt(),Gravity.CENTER)
            cam.setPreviewTexture(surface)
            cam.startPreview()
            scan(cam,size.width,size.height)
        } catch (_:Exception) {
            stopCamera()
            hint.text = "Не удалось открыть камеру. Проверьте разрешение или введите ссылку."
        }
    }

    private fun scan(cam:Camera,w:Int,h:Int) {
        if (cam !== camera || !active) return
        cam.setOneShotPreviewCallback { data,_ ->
            if (cam !== camera || !active) return@setOneShotPreviewCallback
            worker.execute {
                val raw = runCatching {
                    val source = PlanarYUVLuminanceSource(data,w,h,0,0,w,h,false)
                    QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source))).text.trim()
                }.getOrNull()
                runOnUiThread {
                    if (cam !== camera || !active) return@runOnUiThread
                    if (raw != null && raw.length <= 4096 &&
                        (Connect.existingHome(raw) != null || Connect.invitation(raw) != null)) {
                        stopCamera()
                        setResult(RESULT_OK,Intent().putExtra("link",raw))
                        finish()
                    } else {
                        if (raw != null) hint.text = "Это другой QR-код. Покажите приглашение или ссылку дома Connect."
                        preview.postDelayed({ scan(cam,w,h) },140)
                    }
                }
            }
        }
    }
}
