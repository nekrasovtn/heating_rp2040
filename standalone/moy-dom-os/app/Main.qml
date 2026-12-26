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

                // The bundled dashboard already defers its HA refresh and family
                // canvas in scrollTick/scrollIdle. Group short scrollend events
                // into a single gesture without changing the HA or Android client.
                const tick = host.scrollTick, idle = host.scrollIdle;
                const dashboard = typeof tick==="function" && typeof idle==="function"
                                  && host.page && host.main && host.sheet;
                if (dashboard) {
                    window.removeEventListener("scroll", tick);
                    document.removeEventListener("scrollend", idle);
                }
                let timer, owned = false, sky, outOfView = false;
                const paused = new Set();
                function skyMotion() {
                    const hold = !!timer || outOfView || document.hidden;
                    if (!timer) host.toggleAttribute("data-moy-sky-hidden", outOfView);
                    if (hold && sky?.isConnected) {
                        // CSS animation-play-state does not cover Web Animations.
                        for (const a of sky.getAnimations({subtree:true})) {
                            if (a.playState!=="running" || a.animationName || a.transitionProperty) continue;
                            a.pause();
                            paused.add(a);
                        }
                    } else {
                        for (const a of paused) {
                            if (a.playState==="paused" && a.effect?.target?.isConnected) a.play();
                        }
                        paused.clear();
                    }
                }
                const observer = new IntersectionObserver(entries=>{
                    for (const e of entries) if(e.target===sky) {
                        outOfView = !e.isIntersecting;
                        // Crossing the viewport during a swipe needs no style change.
                        if (!timer) skyMotion();
                    }
                });
                function bindSky() {
                    const next = root.querySelector(".summary .sky");
                    if (next===sky) return;
                    observer.disconnect();
                    paused.clear();
                    sky = next;
                    outOfView = false;
                    host.removeAttribute("data-moy-sky-hidden");
                    if (sky) {
                        observer.observe(sky);
                        skyMotion();
                    }
                }
                if (host.main) new MutationObserver(bindSky).observe(host.main,{childList:true});
                bindSky();
                function finish() {
                    clearTimeout(timer);
                    timer = 0;
                    host.removeAttribute("data-moy-pan");
                    skyMotion();
                    if (owned) {
                        owned = false;
                        idle.call(host);
                    }
                }
                function pan(event) {
                    const first = !timer;
                    clearTimeout(timer);
                    timer = setTimeout(finish, 280);
                    if (first) {
                        skyMotion();
                        host.setAttribute("data-moy-pan","");
                    }
                    if (dashboard && !owned && event.type==="scroll" && event.target===document &&
                        !host.draft && !host.sheet?.open) {
                        tick.call(host);
                        owned = host.scrolling===true;
                        if (owned) clearTimeout(host.idleTimer);
                    }
                }
                for (const event of ["touchmove","scroll","wheel"])
                    window.addEventListener(event, pan, {capture:true, passive:true});
                document.addEventListener("visibilitychange",()=>{
                    if (document.hidden && timer) finish();
                    else skyMotion();
                });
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
        .native .summary {contain:paint}
        :host([data-moy-sky-hidden]) .native .summary .sky * {animation-play-state:paused!important}
        .native .moving .grid[data-browse]>article {animation-fill-mode:backwards}
        :host([data-moy-pan]) .native .inner :is(svg *, .machine *, .hero *){animation-play-state:paused!important}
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
    // Chromium reports feature paths separately from the Qt GL context.
    // Read only the active configuration. No remote debugger or listening port.
    property bool details: false
    property string composition: "…"
    property string raster: "…"
    property string chromiumDriver: ""
    property double checkedAt: 0
    function feature(code, gl) {
        if (/^(disabled|unavailable|blocked|software)/.test(code)) return "CPU"
        if (!/^enabled($|_)/.test(code)) return "?"
        if (/swiftshader|llvmpipe|softpipe|swrast|software rasterizer/i.test(gl)) return "CPU"
        if (!gl || /^(disabled|unknown)$/i.test(gl)) return "?"
        return "GPU"
    }
    function finishProbe(result) {
        if (!probe.active) return
        const gl = result ? result[2] : ""
        composition = feature(result ? result[0] : "",gl)
        raster = feature(result ? result[1] : "",gl)
        chromiumDriver = gl
        console.info("MoyDom Chromium · Композиция " + composition + " · Растр " + raster +
                     (result ? " | " + result.join(" | ") : " | нет данных chrome://gpu"))
        checkedAt = Date.now()
        probe.active = false
    }
    function showDetails() {
        details = true
        hide.restart()
        if (!probe.active && (!checkedAt || Date.now()-checkedAt > 15000))
            probe.active = true
    }
    onOnlineChanged: if (online) showDetails()
    Loader {
        id: probe
        active: false
        visible: false
        sourceComponent: WebEngineView {
            id: report
            width: 8
            height: 8
            visible: false
            profile: WebEngineProfile { offTheRecord:true }
            url: "chrome://gpu/"
            property bool pending: false
            Timer {
                interval: 350
                running: true
                repeat: true
                onTriggered: {
                    if (report.pending || report.loading || report.url.toString() !== "chrome://gpu/") return
                    report.pending = true
                    report.runJavaScript(`(() => {
                        const info = window.browserBridge?.gpuInfo;
                        const flags = info?.featureStatus?.featureStatus;
                        if (!window.gpuPagePopulated || !flags) return null;
                        const driver = info.basicInfo?.find(row => row.description === "GL_RENDERER")?.value;
                        return [flags.gpu_compositing || "", flags.rasterization || "",
                                String(driver || "").replace(/[\\r\\n]/g, " ").slice(0,200)];
                    })()`, function(result) {
                        if (!report) return
                        report.pending = false
                        if (result && result.length === 3) screen.finishProbe(result)
                    })
                }
            }
            Timer { interval: 9000; running: true; onTriggered: screen.finishProbe(null) }
        }
    }

    // Count swaps of the final window, not JS callbacks or the nominal HDMI rate.
    // Only the once-per-second sample updates bindings, so the counter does not
    // request a frame on every swap. No continuous animation for an idle page.
    property var samples: ({start:0,last:0,count:0,peak:0})
    property int fps: 0
    property int gap: 0
    function recordSwap(now) {
        const s = samples
        if (!s.last || now < s.last || now-s.last > 1600) {
            s.start = s.last = now
            s.count = s.peak = 0
            return
        }
        s.peak = Math.max(s.peak, now-s.last)
        s.last = now
        s.count++
        const elapsed = now-s.start
        if (elapsed < 1000) return
        fps = Math.round(s.count * 1000 / elapsed)
        gap = s.peak
        s.start = now
        s.count = s.peak = 0
    }
    // Sample main-document movement on submitted frames. A redraw of the
    // counter itself cannot count as a scrolling frame at the same offset.
    property var swipe: ({y:null,first:0,last:0,count:0,peak:0})
    property string lastSwipe: ""
    function finishSwipe() {
        const s = swipe
        const elapsed = s.last-s.first
        if (s.count>=2 && elapsed>=180) {
            lastSwipe = "Прокрутка " + Math.round(1000*s.count/elapsed) +
                        " FPS  ·  макс. " + s.peak + " мс"
        }
        s.first = s.last = s.count = s.peak = 0
    }
    function recordScroll(now, y) {
        const s = swipe
        if (s.y === null) { s.y=y; return }
        if (s.y === y) return
        s.y=y
        if (now < s.last || now-s.last > 800) finishSwipe()
        if (!s.last) s.first=now
        else {
            s.count++
            s.peak=Math.max(s.peak,now-s.last)
        }
        s.last=now
    }
    onFrameSwapped: {
        if (screen.online) {
            const now=Date.now()
            recordSwap(now)
            recordScroll(now,view.scrollPosition.y)
        }
    }
    Timer {
        interval: 450; repeat: true; running: screen.online
        onTriggered: {
            const now=Date.now()
            if (screen.swipe.last && now-screen.swipe.last>800) screen.finishSwipe()
            if (screen.fps && now-screen.samples.last>1600) screen.fps = screen.gap = 0
        }
    }
    Rectangle {
        id: meter
        visible: screen.online
        z: 5
        readonly property real unit: Math.max(13,Math.min(25,Math.min(screen.height,screen.width)/45))
        readonly property color ink: !screen.fps ? "#bed0e5" : screen.fps>=30 ? "#82e6d7" :
                                     screen.fps>=20 ? "#ffcd91" : "#ff9f87"
        x: view.width/view.zoomFactor >= 1000 ? unit*.6 : (screen.width-width)/2
        y: unit*.6
        width: unit*6.6
        height: unit*3.2
        radius: unit*.78
        color: "#ee141d2a"
        border.color: "#596e88"
        Column {
            anchors.centerIn: parent
            spacing: meter.unit*.08
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                text: (screen.fps || "—") + " FPS"
                font.pixelSize: meter.unit*1.14
                font.bold: true
                color: meter.ink
            }
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                text: screen.gap ? "макс. " + screen.gap + " мс" : "в покое"
                font.pixelSize: meter.unit*.73
                color: "#c5d3e4"
            }
        }
        DragHandler {
            xAxis.minimum: 0; xAxis.maximum: screen.width-meter.width
            yAxis.minimum: 0; yAxis.maximum: screen.height-meter.height
        }
        TapHandler {
            onTapped: {
                if (screen.details) screen.details = false
                else screen.showDetails()
            }
        }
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
        visible: screen.details
        Column {
            id: labels
            anchors.centerIn: parent
            width: parent.width-badge.unit*2
            spacing: badge.unit*0.25
            Text {
                id: driver
                width: parent.width
                text: !screen.driverName ? "Qt · нет данных GL" : (badge.cpu ? "Qt · CPU · " : badge.mali ? "Qt · GPU · " : "Qt · ") + screen.driverName
                color: badge.cpu ? "#ffc28a" : "#ffffff"
                font.pixelSize: badge.unit
                font.bold: true
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
            Text {
                id: detail
                width: parent.width
                text: (screen.driverVersion ? screen.driverVersion + "\n" : "") + screen.surface
                font.pixelSize: badge.unit*0.82
                color: "#ced9ee"
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
            Text {
                width: parent.width
                text: "Chromium  ·  Композиция " + screen.composition + "  ·  Растр " + screen.raster
                color: screen.composition==="GPU" && screen.raster==="GPU" ? "#82e6d7" : "#ffcd91"
                font.pixelSize: badge.unit*.88
                font.bold: true
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
            Text {
                width: parent.width
                visible: screen.chromiumDriver!=="" && screen.chromiumDriver!=="Disabled"
                text: screen.chromiumDriver
                textFormat: Text.PlainText
                color: "#ced9ee"
                font.pixelSize: badge.unit*.74
                horizontalAlignment: Text.AlignHCenter
                maximumLineCount: 2
                elide: Text.ElideRight
                wrapMode: Text.Wrap
            }
            Text {
                width: parent.width
                visible: screen.lastSwipe.length>0
                text: screen.lastSwipe
                color: "#ced9ee"
                font.pixelSize: badge.unit*.84
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
        }
        Timer { id: hide; interval: 12000; onTriggered: screen.details=false }
    }
}
