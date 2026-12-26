import QtQuick
import QtQuick.Window
import QtWebEngine

Window {
    id: screen
    visible: true
    width: 1152
    height: 720
    color: "#131a22"
    property bool online: false
    WebEngineView {
        id: view
        anchors.fill: parent
        profile: osProfile
        focus: true
        backgroundColor: screen.color
        zoomFactor: Math.max(.85,Math.min(3, Math.max(width,height)/1152, Math.min(width,height)/720))
        settings.javascriptCanOpenWindows:false
        settings.localContentCanAccessFileUrls:false
        settings.fullScreenSupportEnabled:false
        onContextMenuRequested: request => request.accepted=true
        onNavigationRequested: request => {
            if (request.url.toString() !== "moy://panel/boilernaya-android/index.html")
                request.reject()
        }
        onRenderProcessTerminated: (terminationStatus,exitCode) => Qt.exit(2)
        Component.onCompleted: url="moy://panel/boilernaya-android/index.html"
    }
    Timer {
        interval: 3000; repeat:true; running:true
        onTriggered: view.runJavaScript("window.moyPanelCheck?.()||0", result => {
            if (result>0) {
                screen.online=true
                osHost.healthy()
                if(result===2 && osHost.newer()) Qt.exit(42)
            }
        })
    }
    Timer {
        interval:90000;running:true
        onTriggered:if(!screen.online && osHost.testing())osHost.reject()
    }
}
