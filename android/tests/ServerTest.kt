import ru.boilernaya.home.Server
fun main() {
    val valid = mapOf(" HA.EXAMPLE.org:443/ " to "https://ha.example.org",
        "http://homeassistant.local:8123" to "http://homeassistant.local:8123",
        "http://10.9.8.7:80" to "http://10.9.8.7", "http://[fd00::1]:8123" to "http://[fd00::1]:8123")
    for ((value, expected) in valid) check(Server.origin(value) == expected) {value}
    for (value in listOf("http://public.org", "http://172.32.0.1", "http://192.0168.2.3",
        "http://10.1", "javascript:alert(1)", "file:///etc", "https://a@b", "https://a?secret",
        "https://a:0", "https://foo/#q", "https://foo/bar", "https://foo\\@evil", "http://0x7f000001",
        "https://a:70000", "", "http://192.168.3.8.evil.com")) check(Server.origin(value)==null) {value}
    val home = "http://192.168.10.3:8123"
    val remote = "https://home.example.org"
    check(Server.route(home, remote, "Квартира", false, "Квартира") == home)
    check(Server.route(home, remote, "Квартира", false, "Гости") == remote)
    check(Server.route(home, remote, "Квартира", false, null) == remote)
    check(Server.route(home, remote, "", false, null) == home)
    check(Server.route(home, remote, "", true, null) == remote)
    check(Server.route(home, "http://10.1.1.1", "", true, null) == home)
    println("Server address checks passed")
}
