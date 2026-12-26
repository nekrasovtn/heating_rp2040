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
        onLoadingChanged: function(info) {
            if (info.status !== WebEngineView.LoadSucceededStatus ||
                url.toString() !== "moy://panel/boilernaya-android/index.html") return
            // Only the local dashboard. The sign-in view and the APK stay untouched.
            runJavaScript(`(() => {
                const host = document.querySelector("dom-application");
                const root = host?.shadowRoot;
                if (!root || root.getElementById("moy-native-glass")) return;
                const sheet = document.createElement("style");
                sheet.id = "moy-native-glass";
                sheet.textContent = ${JSON.stringify(screen.panelStyle)};
                root.append(sheet);

                // Keep one inexpensive state throughout a fling, including gaps
                // between scroll events on slower panels and photo backgrounds.
                let pending;
                function pan() {
                    if (!pending) host.toggleAttribute("data-moy-pan", true);
                    clearTimeout(pending);
                    pending = setTimeout(() => {
                        host.removeAttribute("data-moy-pan");
                        pending = 0;
                    }, 260);
                }
                for (const event of ["touchmove","scroll","wheel"])
                    window.addEventListener(event, pan, {capture:true, passive:true});
            })()`)
        }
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
    // Tint the readouts over the animated sky. Keep card opacity,
    // theme colours and motion, but avoid sampling the background for each tile.
    readonly property string panelStyle: `
        .native .summary :is(.fact-settings,.facts button) {
            backdrop-filter:none!important;
            background-image:linear-gradient(130deg,#fff8,#f5faff47);
        }
        .native .summary.night :is(.fact-settings,.facts button) {
            background-image:linear-gradient(130deg,#14243888,#1b2b4147);
        }
        .native .summary {contain:paint;will-change:transform}
        .native .dock {will-change:transform}
        .native .moving .grid[data-browse]>article {animation-fill-mode:backwards}
        :host([data-moy-pan]) .native .grid[data-browse]>article {box-shadow:none!important}
        .native:not(.photo) .grid[data-browse]>article,
        .native:not(.photo) .dock,
        .native:not(.photo) .inner :is(.pl-hero,.pl-zone,.pl-trend,.pl-list,.pl-filter,.pl-split,.pl-route),
        :host([data-moy-pan]) .native :is(.dock,.inner *),
        :host([data-moy-pan]) .native dialog,
        :host([data-moy-pan]) .native dialog::backdrop {
            backdrop-filter:none!important;
        }
    `
    readonly property string surface: "WebEngine " + view.width + "×" + view.height
                                     + "  →  Qt " + screen.width + "×" + screen.height
    property bool geometryReported: false
    Timer {
        interval: screen.online ? 3000 : 750; repeat:true; running:screen.ready
        onTriggered: view.runJavaScript("window.moyPanelCheck?.()||0", result => {
            if (result>0) {
                if (!screen.geometryReported) {
                    screen.geometryReported=true
                    console.info("MoyDom " + screen.surface)
                }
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
    property string driverName: ""
    property string driverVersion: ""
    Rectangle {
        id: badge
        readonly property real unit: Math.max(13,Math.min(26,screen.height/43))
        readonly property bool cpu: /llvmpipe|softpipe|swrast|swiftshader|software/i.test(screen.driverName)
        readonly property bool mali: /Mali/i.test(screen.driverName)
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: unit*1.25
        width: Math.min(screen.width-24, unit*32)
        height: labels.height+unit*1.5
        radius: unit
        color: "#f51a202c"
        border.color: cpu ? "#f8aa66" : "#7f96b5"
        visible: hide.running && screen.driverName.length>0
        Column {
            id: labels
            anchors.centerIn: parent
            width: parent.width-badge.unit*2
            spacing: badge.unit*0.25
            Text {
                id: driver
                width: parent.width
                text: (badge.cpu ? "Qt · CPU · " : badge.mali ? "Qt · GPU · " : "Qt · ") + screen.driverName
                color: badge.cpu ? "#ffc28a" : "#ffffff"
                font.pixelSize: badge.unit
                font.bold: true
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
            Text {
                id: detail
                width: parent.width
                text: screen.driverVersion + "\n" + screen.surface
                font.pixelSize: badge.unit*0.82
                color: "#ced9ee"
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
        }
        Timer { id: hide; interval: 15000; running: screen.driverName.length>0 }
    }
}
