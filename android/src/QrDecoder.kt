package ru.boilernaya.home

import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader

/** NV21 luminance only. ZXing finds the orientation from the finder patterns. */
internal class QrDecoder {
    private val reader = QRCodeReader()
    private val hints = mapOf(DecodeHintType.TRY_HARDER to true)
    private var frame = 0

    fun decode(data: ByteArray, w: Int, h: Int): String? {
        if (w <= 0 || h <= 0 || data.size < w*h) return null
        val source = PlanarYUVLuminanceSource(data,w,h,0,0,w,h,false)
        // Isolate the code from the surrounding text and adjacent screen controls.
        val size = minOf(w,h)
        val center = source.crop((w-size)/2,(h-size)/2,size,size)
        val pass = frame++ % 4
        fun read(image: BinaryBitmap) = try {
            reader.decode(image,hints).text.trim()
        } catch (_: ReaderException) { null }
        return read(BinaryBitmap(HybridBinarizer(center))) ?: when (pass) {
            0 -> read(BinaryBitmap(HybridBinarizer(source)))
            1 -> read(BinaryBitmap(GlobalHistogramBinarizer(source)))
            2 -> read(BinaryBitmap(HybridBinarizer(source.invert())))
            else -> {
                // Average 2×2 pixels to suppress display moiré and sensor noise.
                val width=w/2
                val height=h/2
                if(width<60 || height<60)return null
                val small=ByteArray(width*height)
                fun y(i:Int)=data[i].toInt() and 255
                for(row in 0 until height)for(col in 0 until width){
                    val k=2*(row*w+col)
                    small[row*width+col]=((y(k)+y(k+1)+y(k+w)+y(k+w+1))/4).toByte()
                }
                read(BinaryBitmap(HybridBinarizer(PlanarYUVLuminanceSource(small,width,height,0,0,width,height,false))))
            }
        }
    }
}
