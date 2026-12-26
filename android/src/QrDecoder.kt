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
        val pass = frame++ % 3
        fun read(image: BinaryBitmap) = try {
            reader.decode(image,hints).text.trim()
        } catch (_: ReaderException) { null }
        return read(BinaryBitmap(HybridBinarizer(center))) ?: when (pass) {
            0 -> read(BinaryBitmap(HybridBinarizer(source)))
            1 -> read(BinaryBitmap(GlobalHistogramBinarizer(source)))
            else -> read(BinaryBitmap(HybridBinarizer(source.invert())))
        }
    }
}
