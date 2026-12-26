import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.BarcodeFormat
import ru.boilernaya.home.QrDecoder

// Run on the JVM with QrDecoder.kt and the same ZXing jar as the APK.
fun main() {
    val link = "https://home.test/connect/home/00000000-0000-4000-8000-000000000001"
    val qr = QRCodeWriter().encode(link, BarcodeFormat.QR_CODE, 270, 270)
    for ((left,black,white) in listOf(Triple(505,0,255), Triple(20,41,139), Triple(505,235,34))) {
        val camera = ByteArray(1280*720) { 24 }
        for (x in 0 until qr.width) for (y in 0 until qr.height) {
            camera[(225+y)*1280+left+x] = (if (qr[y,qr.width-1-x]) black else white).toByte()
        }
        val decoder = QrDecoder()
        check((1..3).any { decoder.decode(camera,1280,720) == link })
    }
    check(QrDecoder().decode(ByteArray(1),1280,720) == null)
}
