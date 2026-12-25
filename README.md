# BetterShift Android

This branch is a standalone project. Do not merge its tree into the web app branch.

Independent Android client for self-hosted [BetterShift](https://github.com/panteLx/BetterShift). Based on the Android contribution in PR 276, with the original MIT license. No server project is included. Connect online first to populate the WebView cache.

Run `node --test android/tests/*.test.mjs` with Node 22 or later. To build, run `bash setup-ui.sh` followed by `gradle :android:assembleDebug` with Gradle 8.10.2, JDK 17 and Android SDK 35. The setup script fetches a pinned BetterShift revision for the UI, dependencies and icon. It overlays the two portal components and bundles the Android views locally.

See [offline behavior](android/README.md) and [manual signing](android/SIGNING.md).

## Progress

- [x] Separate Android source and restrict workflow permissions. Manual signed artifacts only.
- [x] Isolate sync conflicts by shift and allow individual retry or discard. Verified with mocked transport tests on December 24, 2026.
- [x] Edit and save OCR column mappings, require missing times and preserve simultaneous duties. Tested with synthetic rosters on December 25, 2026.
- [ ] Remove legacy native migration code and translate interface strings.
- [ ] Check builds, server integration and device behavior. Record actual test coverage and remaining gaps.
