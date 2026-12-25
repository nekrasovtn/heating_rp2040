# Boilernaya Connect context

## Branch and deployment
- Work only in the `developer` branch of `nekrasovtn/heating_rp2040`.
- Do not update or reinstall the Home Assistant add-on unless the user explicitly asks.
- The Connect server is deployed with `/home/ubuntu/Install-Connect.py --apply`.
- The server tunnel target is `homeassistant:80`.
- FRP Client is an existing HA component and must never be deleted or reconfigured by Connect.

## Proxy and HA
- Nginx keeps the public Host header for API and Chisel locations.
- The HA upstream uses `Host 127.0.0.1` and omits `X-Forwarded-For` because HA rejects that header without trusted proxies.

## Subscription link semantics
- The one-time activation link contains an activation code, for example `boilernaya://connect?server=...&activation=...`. It is only for first activation and must never be shown as the normal Android remote-access link.
- The persistent remote-access link is `external_url`, in the form `https://<connect-server>/connect/home/<home_id>`.
- Subscription activation is completed on the HA server using the one-time activation code. Android must never receive, store, or activate that one-time code.\n- After HA activation, Android pairing uses only the persistent `external_url` and its `home_id`.\n- Android manual pairing and the Android QR code must use only this persistent `external_url`.
- The HA UI must show the complete remote-access URL without truncation. Do not add a copy button or invent another link unless the user requests it.
- If a requested flow is ambiguous, ask the user before implementing it.

## Android onboarding and subscription
- First launch sequence is welcome animation, HA discovery, HA login, subscription-found notification, then household-size question.
- Advanced connection settings belong under `Ещё` and must remain available when connection fails.
- A saved Connect subscription uses `connectServer` and `connectHome` and restores the routing cookie before opening HA.
- When a subscription is bound, the app may use the Connect remote-access URL outside the local network.
- APK updates are read from the `developer` branch directly and must not require an add-on update.

## Snow state
- Snow depth is a Home Assistant user-data state shared by the HA panel and Android. Android must not maintain an independent authoritative snow model.

## Release checklist
- Work only on `developer`.
- Run JavaScript syntax checks and the Android build before publishing.
- Publish the signed APK and matching `update.json`.
- Bump the add-on version only when server/add-on files changed.


## Current product requirements
- Connect subscription activation may start from the HA Boilernaya subscription screen or from Android.
- When started from Android, Android is only a relay. It sends the one-time activation code to the HA Boilernaya service. HA performs activation and returns the persistent remote-access URL. Android then stores only the returned remote-access data.
- The QR shown by Boilernaya is an Android pairing QR for the persistent remote-access URL. It is not the one-time subscription activation QR.
- Subscription management belongs in the Boilernaya HA add-on app, opened from the HA sidebar, under its `Подписка` tab. It must not be added to the Android `Ещё` menu or the separate dashboard app.
- That tab shows the complete persistent `external_url` and a locally generated Android pairing QR. The QR never contains the one-time activation code.
- Android `Настройки сети` and `Обновление приложения` are separate menu items.
- First-launch scene must visually match the house card with house, trees, path, and seasonal ground. Winter uses snow, summer uses grass, based on the season and without requiring HA weather data.
- Household setup starts with people count `0`. A separate `Есть дети` checkbox reveals the children count field.
- Snow depth must have one authoritative value calculated and stored by HA and shared with Android.
