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
    property bool ready: osHost.signedIn()
    Loader {
        anchors.fill:parent
        active:!screen.ready
        sourceComponent:SignIn {onConnected:screen.ready=true}
    }
    WebEngineView {
        id: view
        anchors.fill: parent
        profile: osProfile
        visible: screen.ready
        focus: screen.ready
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
        url: screen.ready?"moy://panel/boilernaya-android/index.html":"about:blank"
    }
    Timer {
        interval: 3000; repeat:true; running:screen.ready
        onTriggered: view.runJavaScript("window.moyPanelCheck?.()||0", result => {
            if (result>0) {
                screen.online=true
                osHost.healthy()
                if(result===2 && osHost.newer()) Qt.exit(42)
            }
        })
    }
    Timer {
        interval:90000;running:screen.ready
        onTriggered:if(!screen.online && osHost.testing())osHost.reject()
    }
}
