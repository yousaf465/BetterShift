# BetterShift Android (offline-first preview)

This folder is a **native Android app** for the self-hosted BetterShift server in the repository root. It is a separate user interface; it does not replace or bundle the Next.js server.

## Build and install

1. For production use, download `BetterShift-Android-signed.apk` from **GitHub Releases**, after [signing is configured](SIGNING.md). For testing, download the `BetterShift-Android-debug` Actions artifact from a successful run.
2. Unzip the artifact and install `android-debug.apk` on Android 8.0+ (Android may ask you to permit installation from that source).
3. In the app tap **Server** and enter the address of your running BetterShift instance, such as `https://shifts.example.com` or `http://192.168.1.10:3000` while on your trusted LAN.
4. Tap **Sign in**, use the BetterShift sign-in page, and tap **Done**. Email/password is recommended; embedded browser OAuth sign-in is blocked by some identity providers.
5. Tap **Sync** while online to download accessible calendars, shifts, and presets. The original web app remains unchanged and can be used simultaneously.

The workflow produces a debug-signed APK for testing and, when the four GitHub repository signing secrets are configured, a stable release-signed APK that can be upgraded in place in subsequent releases. See [SIGNING.md](SIGNING.md).

## Offline behavior

- SQLite on the device caches accessible calendars, shifts and presets so schedules remain readable without a connection.
- Create and edit shifts offline. Long-press a shift to queue deletion.
- Sync automatically when the app regains connectivity while open, and through a network-constrained Android job (roughly every 15 minutes when the OS permits). Tap **Sync** for immediate upload and refresh.
- Pending edits remain local until the API returns success; no write is discarded on connection failure. A shift changed elsewhere since it was downloaded becomes a **conflict** with options to discard the local edit or retry against the current server version.
- The app uses Better Auth session cookies from the embedded sign-in screen. The server still enforces the original calendar permission rules. The app binds its cache to the original account and server; switching accounts requires a local-cache reset after pending edits are resolved.
- Shift self-signup and self-withdrawal are supported offline through a durable outbox. Tap a shift in the native calendar to queue the action; the server checks signup capacity and permissions on reconnect. Offline signup of other staff is not yet available.
- In-app update notifications check official signed GitHub Releases; manual check is available in settings.
- The original web interface, including its signup UI, runs in the online Web mode. The native offline UI is separate and is not a pixel-perfect web copy.
- Externally synced shifts are read-only, following BetterShift server rules. The app supports preset-stamping permissions on calendars that do not grant arbitrary shift creation.

## Limits of this first Android version

- Offline editing covers the basic shift fields (date, title, start/end, all-day, notes, color, preset). The richer web UI for share management, administration, statistics, assigning other users to shifts, custom fields, multiple time segments, notes, and external sync settings is not reproduced.
- The server must be reachable for first-time login and the initial download; offline edits are then possible.
- Background jobs are scheduled by Android and are not guaranteed to run immediately after connectivity returns when the app is closed.
- Conflict checking uses the server's `updatedAt` field; the existing API does not yet provide an atomic server-side compare-and-swap or idempotency key. A disconnection exactly after a successful POST but before its reply may cause a duplicated shift when retried. For multi-user critical rosters, implement transactional, idempotent server-side sync before depending on this preview as the source of truth.
- Device data is stored in app-private **unencrypted** SQLite. Android automatic backup is disabled. Use device lock and trusted devices.
- Plain HTTP is accepted only for private-network hostnames/IP addresses; use HTTPS for remote access because sign-in cookies and shift data are otherwise exposed on the LAN.
- Clear the local cache through **Server → Clear local cache** only when zero edits are pending.

## Developer build

Install JDK 17, Android SDK Platform 35 and Gradle 8.10.2, then from the repo root run:

```bash
gradle :android:assembleDebug
```

The APK will be at `android/build/outputs/apk/debug/android-debug.apk`. Android source is under `android/src/main/java/com/bettershift/offline`; the server-side account identity endpoint is `GET /api/auth/mobile-session`.
