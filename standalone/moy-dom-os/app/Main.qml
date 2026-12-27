import QtQuick
import QtQuick.Window
import QtWebEngine
import Moy.Panel 1.0

PanelWindow {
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
        onScrollPositionChanged: osHost.scrollPosition(scrollPosition.y)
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
                    const hold = !!timer || outOfView || document.hidden || host.sheet?.open;
                    if (!timer) host.toggleAttribute("data-moy-sky-hidden", outOfView);
                    if (hold && sky?.isConnected) {
                        // CSS animation-play-state does not cover Web Animations.
                        // Use the animation handles directly. Enumerating all animations
                        // in the SVG forces a synchronous style update on first touch.
                        for (const node of sky.querySelectorAll(".drift,.sun-body")) {
                            const a = node.flight || node.travel;
                            if (a?.playState!=="running") continue;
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
                // The live dashboard sits behind the native dialog. Pause its
                // visuals, but keep HA updates and the foreground controls live.
                if (host.sheet && host.main && !host.main.contains(host.sheet)) {
                    let clickTime = 0, generation = 0;
                    host.main.addEventListener("click", event => {
                        clickTime = event.timeStamp;
                        // Only attribute a synchronous open to this activation.
                        const stamp = clickTime;
                        setTimeout(() => { if (clickTime===stamp) clickTime=0; },0);
                    },true);
                    const syncSheet = () => {
                        const id = ++generation;
                        const start = clickTime;
                        if (host.sheet.open && start && ["device","equipment"].includes(host.modal)) {
                            const built = performance.now();
                            // Two animation callbacks approximate the first paint
                            // opportunity. They do not measure display scan-out.
                            requestAnimationFrame(() => requestAnimationFrame(() => {
                                if (id===generation && host.sheet.open)
                                    window.moyCardTimes = [Math.round(built-start),Math.round(performance.now()-start)];
                            }));
                        }
                        host.main.classList.toggle("in-scroll",host.sheet.open);
                        skyMotion();
                        host.family?.schedule();
                    };
                    new MutationObserver(syncSheet).observe(host.sheet,{attributeFilter:["open"]});
                    if (host.sheet.open) syncSheet();
                }

                // Pass a single interval back with the existing health check.
                // No per-event calls across the WebEngine process boundary.
                let firstMove, lastMove, recent;
                window.moyTakeGesture = () => {
                    if (!recent) return [];
                    const result = [performance.now()-recent.end,recent.duration];
                    recent = null;
                    return result;
                };
                function finish() {
                    if (lastMove-firstMove>=180)
                        recent = {end:lastMove,duration:Math.min(10000,lastMove-firstMove)};
                    firstMove=lastMove=undefined;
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
                    if (event.type==="scroll" && event.target===document) {
                        lastMove=performance.now();
                        firstMove ??= lastMove;
                    }
                    const first = !timer;
                    clearTimeout(timer);
                    timer = setTimeout(finish, 280);
                    if (first) {
                        skyMotion();
                        // The native grid already uses in-scroll. Do not invalidate the
                        // entire shadow tree a second time on the built-in background.
                        const grid = dashboard && !host.sheet.open && !host.draft &&
                            !host.page.classList.contains("photo") && host.main.querySelector(".grid[data-browse]");
                        if (!grid) host.setAttribute("data-moy-pan","");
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
        .native .inner.in-scroll, .native .inner.in-scroll * {
            animation-play-state:paused!important;
        }
    `
    readonly property string surface: "WebEngine " + view.width + "×" + view.height
                                     + "  →  Qt " + screen.width + "×" + screen.height
    property bool geometryReported: false
    Timer {
        interval: screen.online ? 3000 : 750; repeat:true; running:screen.ready
        onTriggered: view.runJavaScript("[window.moyPanelCheck?.()||0,window.moyTakeGesture?.()||[],window.moyCardTimes||[]]", data => {
            if (!data) return
            screen.readGesture(data[1])
            screen.readCard(data[2])
            const result=data[0]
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
    function readGesture(bounds) {
        if (bounds && bounds.length===2) osHost.windowGesture(bounds[0],bounds[1])
    }
    property string cardReport: ""
    function readCard(times) {
        if (times && times.length===2)
            cardReport="Карточка  ·  разметка " + times[0] + " мс  ·  до кадра ≈ " + times[1] + " мс"
    }
    function showDetails() {
        view.runJavaScript("[window.moyTakeGesture?.()||[],window.moyCardTimes||[]]", data=>{
            if (!data) return
            screen.readGesture(data[0])
            screen.readCard(data[1])
        })
        details = true
        hide.restart()
        if (!probe.active && (!checkedAt || composition==="?" || raster==="?"))
            probe.active = true
    }
    onOnlineChanged: if (online) {
        armIntervals()
        showDetails()
    }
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

    // A compact snapshot. Keep the Qt/Chromium render path free of per-swap JS.
    property int fps: 0
    property int gap: 0
    property string lastSwipe: ""
    property var stages: []
    property int submitMode: -1
    property string previousSwipe: ""
    property string submitInfo: ""
    function toggleSubmit() {
        hide.restart()
        if (!osHost.changeSubmit(submitMode===0)) {
            previousSwipe="Не удалось сохранить режим"
            return
        }
        previousSwipe=lastSwipe ? (submitMode===1 ? "Ранняя" : "Штатная") + " · " +
                      lastSwipe + (stages.length>=13 ? " · вывод " + stages[11] + " мс" : "") : ""
        submitMode=osHost.submitMode()
        lastSwipe=submitInfo=""
        fps=gap=0
        stages=[]
    }
    function showSample(s) {
        fps=s[0]
        gap=s[1]
        if (!s[2]) return
        lastSwipe=(s[4] ? "Окно при прокрутке " : "Прокрутка ") + s[2] + " FPS  ·  макс. " + s[3] + " мс"
        submitInfo=s.length===20 ? "В среднем за шаг  ·  отправка " + s[18].toFixed(1) +
                                  " мс  ·  после неё " + s[19].toFixed(1) + " мс" : ""
        const next=s.slice(5,18)
        if (next.length!==stages.length || next.some((v,i)=>v!==stages[i])) stages=next
    }
    Timer {
        interval: 500; repeat: true; running: screen.online
        onTriggered: {
            if (screen.submitMode<0 && typeof osHost.submitMode==="function")
                screen.submitMode=osHost.submitMode()
            screen.showSample(osHost.frameStats())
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
        width: Math.min(screen.width-24, unit*36)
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
            Text {
                width: parent.width
                visible: screen.cardReport.length>0
                text: screen.cardReport
                color: "#ced9ee"
                font.pixelSize: badge.unit*.8
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
            Grid {
                width: parent.width
                visible: screen.stages.length>=6
                columns: 7
                rowSpacing: badge.unit*.18
                Repeater {
                    model: screen.stages.length===13 ? 21 : 14
                    Text {
                        required property int index
                        readonly property int col: index%7
                        readonly property int row: Math.floor(index/7)
                        width: labels.width/7
                        font.pixelSize: badge.unit*(row && col ? .87 : .70)
                        fontSizeMode: Text.HorizontalFit
                        minimumPixelSize: 8
                        font.bold: row>0 && col>0
                        color: row===0 || col===0 ? "#a4b7cf" :
                               Number(text)>33 ? "#ffac80" : "#f2f7ff"
                        horizontalAlignment: Text.AlignHCenter
                        text: {
                            if (!row) return ["мс","До кадра","Сцена","WebEngine","Сборка","Qt","Вывод"][col]
                            if (!col) return row===1 ? "Пауза" : "Среднее"
                            return String(screen.stages[(row-1)*6+col-1] ?? "—")
                        }
                    }
                }
            }
            Text {
                width: parent.width
                visible: screen.submitInfo!==""
                text: screen.submitInfo
                font.pixelSize: badge.unit*.74
                color: "#ced9ee"
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
            Text {
                width: parent.width
                visible: screen.previousSwipe!==""
                text: screen.previousSwipe
                font.pixelSize: badge.unit*.74
                color: "#a4b7cf"
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
            }
            Rectangle {
                visible: screen.submitMode>=0
                width: parent.width
                height: badge.unit*2.15
                radius: badge.unit*.55
                color: submitTap.pressed ? "#275990" : "#1d3d60"
                Text {
                    anchors.centerIn: parent
                    text: screen.submitMode===1 ? "Ранняя отправка на GPU  ·  Вернуть штатную" :
                                                  "Штатная отправка  ·  Включить раннюю"
                    color: "#cce8ff"
                    font.pixelSize: badge.unit*.84
                }
                TapHandler { id: submitTap; onTapped: screen.toggleSubmit() }
            }
        }
        Timer { id: hide; interval: 12000; onTriggered: screen.details=false }
    }
}
