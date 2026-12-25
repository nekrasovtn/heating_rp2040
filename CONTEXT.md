# Boilernaya Connect context

- Work only in the `developer` branch of `nekrasovtn/heating_rp2040`.
- Do not update or reinstall the Home Assistant add-on unless the user explicitly asks.
- The Connect server is deployed with `/home/ubuntu/Install-Connect.py --apply`.
- HA add-on build must not download Chisel during Docker build. Runtime download is verified by SHA-256.
- The server tunnel target is `homeassistant:80`. HA add-ons use the Supervisor bridge DNS name, not a fixed IP.
- Nginx API and Chisel locations keep the public Host header. The HA upstream location uses `Host 127.0.0.1` and omits `X-Forwarded-For` because HA rejects that header without trusted proxies.
- FRP Client is an existing HA component and must not be deleted. Its configuration is independent of Connect.
- Android Connect state is stored in SharedPreferences. `connectServer` and `connectHome` identify the saved subscription cookie.
- Before publishing Android changes, run `android/build.sh` with the configured Android and Kotlin toolchains. Publish the APK and `update.json` in `developer`.
