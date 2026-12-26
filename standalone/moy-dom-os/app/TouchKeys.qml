import QtQuick

Rectangle {
    id: pad
    property bool russian: false
    property bool shift: false
    property bool symbols: false
    property real unit: 1
    property real gap: Math.max(3,4*unit)
    property real keyHeight: Math.min(51*unit,parent.height*.069)
    signal pressed(string text)
    readonly property var letters: russian ? ["йцукенгшщзхъ","фывапролджэ","ячсмитьбюё"] : ["qwertyuiop","asdfghjkl","zxcvbnm"]
    readonly property var rows: ["1234567890".split(""),
        ...(symbols ? ["!@#$%^&*()","_+-=[]{}<>","~`|\\:;\"'?,/"] : letters).map(r=>r.split("")),
        ["⇧",russian?"EN":"РУ",symbols?"АБВ":"#+=","⇥",":","/",".","Пробел","-","⌫","↵"]]
    color: "#101922"
    height: visible ? (keyHeight+gap)*5+gap*2 : 0
    Column {
        anchors.centerIn: parent
        spacing: pad.gap
        Repeater {
            model: pad.rows
            Row {
                id: row
                required property var modelData
                spacing: pad.gap
                anchors.horizontalCenter: parent.horizontalCenter
                Repeater {
                    model: row.modelData
                    Rectangle {
                        id: key
                        required property string modelData
                        readonly property string label: pad.shift && modelData.length===1 ? modelData.toUpperCase() : modelData
                        width: (Math.min(pad.width-12,980*pad.unit)+pad.gap)/12*(label==="Пробел"?2:1)-pad.gap
                        height: pad.keyHeight
                        radius: 8*pad.unit
                        color: touch.pressed?"#596a7b":label==="↵"||label==="⇧"&&pad.shift?"#ffab80":"#293745"
                        Text {
                            anchors.centerIn: parent
                            text: key.label
                            color: parent.color=="#ffab80"?"#19212b":"#f4f7ff"
                            font.pixelSize: Math.min(key.height*.52,key.width*.36)
                        }
                        MouseArea {
                            id: touch
                            anchors.fill: parent
                            onClicked: {
                                const k=key.label
                                if(k==="⇧")pad.shift=!pad.shift
                                else if(k==="EN"||k==="РУ"){pad.russian=!pad.russian;pad.symbols=false}
                                else if(k==="#+="||k==="АБВ")pad.symbols=!pad.symbols
                                else {pad.pressed(k==="Пробел"?" ":k);if(k!=="⌫")pad.shift=false}
                            }
                        }
                    }
                }
            }
        }
    }
}
