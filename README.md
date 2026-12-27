# BetterShift Android

This branch is a standalone project. Do not merge its tree into the web app branch.

Independent Android client for self-hosted [BetterShift](https://github.com/panteLx/BetterShift). Based on the Android contribution in PR 276, with the original MIT license. No server project is included. Connect online first to populate the WebView cache.

Run `node --test android/tests/*.test.mjs` with Node 22.13 or later (built-in SQLite). To build, run `bash setup-ui.sh` followed by `gradle :android:assembleDebug` with Gradle 8.10.2, JDK 17 and Android SDK 35. The setup script fetches a pinned BetterShift revision for the UI, dependencies and icon. It overlays the two portal components and bundles the Android views locally.

See [offline behavior](android/README.md) and [manual signing](android/SIGNING.md).

## Upstream compatibility

Android 0.6.3 is built from the official [BetterShift main revision 712e84e](https://github.com/panteLx/BetterShift/commit/712e84e31971181cc7273fa526e44ab664c992a7), dated December 25, 2026. The upstream package version at this revision is 3.5.0. This incorporates the seven commits since the earlier UI pin, including the updated UI dependencies. The APK contains the exact upstream repository, revision and version in `assets/upstream-ui.json`, checked before artifact upload.

The server itself is still installed and upgraded separately. The upstream 3.5.0 security changes and the Better Auth 1.7 update take effect on the server when it is upgraded. See the [official upgrade guide](https://github.com/panteLx/BetterShift/blob/712e84e31971181cc7273fa526e44ab664c992a7/docs/UPGRADING.md). Calendar and signup routes were unchanged between the pins. The Android queue continues using those routes, while authentication and external sync remain server-controlled. Custom OIDC provider sign-in redirects have not been verified end to end on Android.

## Progress

- [x] Separate Android source and restrict workflow permissions. Manual signed artifacts only.
- [x] Isolate sync conflicts by shift and allow individual retry or discard. Verified with mocked transport tests on December 24, 2026.
- [x] Edit and save OCR column mappings, require missing times and preserve simultaneous duties. Tested with synthetic rosters on December 25, 2026.
- [x] Day 4, December 26, 2026. Removed the native calendar and background sync. Added [read-only recovery and six UI languages](android/README.md#upgrading-from-the-native-calendar). All 19 local tests passed, including synthetic SQLite queries and localization checks. Android export and upgrade behavior still need device testing.
- [x] Day 5, December 27, 2026. All 21 local tests passed. Fixed short dates inheriting the previous shift date and mixed rows losing ordinary duties beside labelled roles. The debug build now checks the APK signature, application ID, version, archive integrity, UI assets, six catalogs and bundled OCR model before upload.
- [x] Upstream refresh, December 27, 2026. Updated the pin, preserved existing Android storage and capabilities, guarded registration and legacy account deletion against pending edits, and verified the current auth and external-sync response paths with 23 local tests.

## Verification and remaining checks

Use the [standalone workflow runs](https://github.com/yousaf465/BetterShift/actions/workflows/android-apk.yml?query=branch%3Aandroid-standalone) for commit-specific results. The debug ZIP is for testing. A different signing certificate can prevent upgrades. Preserve pending data and use a separate test installation. Stable signing is manual.

The regression suite uses simulated transport, synthetic OCR text coordinates and SQLite fixtures. No authorized live instance or Android device was available for the December 27 checks. Before a stable release, verify the following on a test installation.

1. Sign in online and open the dashboard. Restart offline, edit two shifts and reconnect after changing one on another client. Verify independent replay, conflict review and account isolation.
2. Scan a synthetic image with adjacent duties and a blank time. Verify the review prompt, overnight dates and duplicate prevention against the server.
3. On a configured test server running the updated upstream revision, verify local login and any configured OIDC provider, then confirm rejected account deletion and external sync requests are reported by the original UI.
4. Upgrade a same-certificate installation with synthetic pending legacy data. Check the warning, private export, retained originals and WebView queue. Verify translated controls, theme and file picker on a physical device.
