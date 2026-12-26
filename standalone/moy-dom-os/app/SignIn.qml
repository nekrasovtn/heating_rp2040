import QtQuick
import QtWebEngine

Item {
    id: sign
    property real unit: Math.max(.68,Math.min(width/900,height/620,2.4))
    property string authUrl: ""
    property string problem: ""
    property bool keyboard: true
    signal connected()
    function back(message) {
        osHost.cancel()
        timeout.stop()
        authUrl=""
        problem=message
        keyboard=true
        address.forceActiveFocus()
    }
    function go(){
        problem=""
        authUrl=osHost.signIn(address.text)
        if(!authUrl)problem="Укажите локальный IP или HTTPS-адрес без пути"
        else timeout.restart()
    }
    Connections {
        target: osHost
        function onLoginDone(error){
            if(error)sign.back(error)
            else sign.connected()
        }
    }
    Timer {id: timeout;interval:30000;onTriggered:sign.back("Нет ответа. Проверьте адрес и сеть.")}
    component Action: Rectangle {
        property string title
        property bool primary: false
        signal tapped()
        height: 48*sign.unit
        width: label.implicitWidth+34*sign.unit
        radius: 15*sign.unit
        color: hit.pressed?"#516276":primary?"#ffae84":"#273542"
        Text {
            id: label
            anchors.centerIn: parent
            text: parent.title
            color: parent.primary?"#19232c":"#f6f7fa"
            font.pixelSize: 17*sign.unit
            font.weight: Font.DemiBold
        }
        MouseArea {id: hit; anchors.fill: parent;onClicked:parent.tapped()}
    }
    Rectangle {
        anchors.fill: parent
        gradient: Gradient {
            GradientStop {position:0;color:"#203444"}
            GradientStop {position:1;color:"#10151e"}
        }
    }
    Item {
        anchors {top:parent.top;left:parent.left;right:parent.right;bottom:keys.top}
        visible: !sign.authUrl
        Column {
            width: Math.min(545*sign.unit,parent.width-30)
            anchors.centerIn: parent
            spacing: 13*sign.unit
            Text {text:"МОЙ ДОМ   /   ПАНЕЛЬ";font.pixelSize:14*sign.unit;font.letterSpacing:2;color:"#ffae84"}
            Text {text:"Подключите свой дом";font.pixelSize:32*sign.unit;font.weight:Font.DemiBold;color:"#f4f7fc"}
            Text {text:"Адрес Home Assistant";font.pixelSize:17*sign.unit;color:"#c4d2de"}
            Rectangle {
                height: 58*sign.unit;width:parent.width;radius:16*sign.unit
                color:"#16232f";border.color:address.activeFocus?"#ffae84":"#485e6d"
                TextInput {
                    id: address
                    objectName:"address"
                    anchors.fill:parent
                    anchors.margins:14*sign.unit
                    verticalAlignment:TextInput.AlignVCenter
                    clip:true;color:"white";font.pixelSize:20*sign.unit
                    text:osHost.address()
                    maximumLength:300
                    onAccepted:sign.go()
                    Component.onCompleted:forceActiveFocus()
                    Text {
                        visible: !address.text
                        anchors.verticalCenter:parent.verticalCenter
                        color:"#8396a7";font:address.font;text:"192.168.1.10:8123"
                    }
                }
            }
            Text {
                text: sign.problem||"Локальный IP · HTTP без шифрования. Для HTTPS укажите https://"
                color: sign.problem?"#ffad94":"#bac9d6"
                font.pixelSize:15*sign.unit
                width:parent.width;wrapMode:Text.Wrap
            }
            Action {primary:true;title:"Войти через Home Assistant   →";width:parent.width;onTapped:sign.go()}
        }
    }
    Row {
        id: bar
        visible: !!sign.authUrl
        anchors {top:parent.top;left:parent.left;right:parent.right;margins:7*sign.unit}
        Action {id: cancel;title:"‹  Назад";onTapped:sign.back("")}
        Text {
            text: osHost.address()
            textFormat:Text.PlainText
            color:"#eff4fa";font.pixelSize:17*sign.unit
            width:bar.width-cancel.width-toggle.width;height:cancel.height
            horizontalAlignment:Text.AlignHCenter;verticalAlignment:Text.AlignVCenter;elide:Text.ElideRight
        }
        Action {id:toggle;title:sign.keyboard?"Скрыть клавиатуру":"Клавиатура";onTapped:sign.keyboard=!sign.keyboard}
    }
    Loader {
        id: browser
        active: !!sign.authUrl
        anchors {top:bar.bottom;topMargin:7*sign.unit;bottom:keys.top;left:parent.left;right:parent.right}
        sourceComponent: WebEngineView {
            id: login
            profile: WebEngineProfile {offTheRecord:true}
            focus:true
            zoomFactor: Math.max(.72,Math.min(sign.width/990,sign.height/700,2.4))
            settings.javascriptCanOpenWindows:false
            settings.fullScreenSupportEnabled:false
            settings.localContentCanAccessFileUrls:false
            onContextMenuRequested: request=>request.accepted=true
            onNavigationRequested: request=>{
                if(!request.isMainFrame||!osHost.navigate(request.url))request.reject()
            }
            onLoadingChanged: info=>{
                if(info.status===WebEngineView.LoadSucceededStatus)timeout.stop()
                if(info.status===WebEngineView.LoadFailedStatus && info.errorCode!==-3)
                    Qt.callLater(()=>sign.back("Ошибка соединения. Проверьте адрес и сертификат HA."))
            }
            onRenderProcessTerminated:Qt.callLater(()=>sign.back("Окно входа закрылось. Повторите попытку."))
            // Do not write login page messages or OAuth parameters to the journal.
            onJavaScriptConsoleMessage: {}
            Component.onCompleted:{forceActiveFocus();url=sign.authUrl}
        }
    }
    TouchKeys {
        id:keys
        unit:sign.unit
        visible:sign.keyboard
        anchors {left:parent.left;right:parent.right;bottom:parent.bottom}
        onPressed: text=>{
            if(browser.item)browser.item.forceActiveFocus()
            else address.forceActiveFocus()
            osHost.typeKey(text)
        }
    }
}
