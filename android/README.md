# BetterShift Android — offline WebView (0.6.3 preview)

The app opens the **actual BetterShift web dashboard** from your configured self-hosted server. It does not duplicate the React calendar, dialogs, themes, fonts or icons in a native UI. Android launcher artwork is copied from the repository's original BetterShift PNG during the build.

## Installation and first offline session

1. For stable installation, configure the permanent signing key following [SIGNING.md](SIGNING.md) and download the signed release APK. Debug APKs are available as GitHub Actions artifacts for testing.
2. On Android 8.0+, install the APK and use an up-to-date Android System WebView. Android may request permission to install an APK from your chosen source.
3. Enter your server address (HTTPS recommended; trusted LAN HTTP also works). Sign in using the original web login.
4. While connected, open each calendar you intend to use offline. Visit the shift dialogs and other views you need so their data and lazily loaded resources are available in the cache.
5. Disconnect the network. The same dashboard stays open. Supported changes appear immediately in the original web UI and are durably saved on the device. A small themed status chip displays pending or conflicting changes.
6. Reconnect to the **same server and account**. While the WebView is open or resumed, the queue automatically synchronizes, and normal dashboard polling refreshes the latest server data.

There is no new server endpoint or Docker image requirement for this transport: it uses the existing scheduler and Better Auth session endpoints. An older instance must already expose the API capabilities that a specific action needs. Exact online UI always follows the version installed on that server. Android 0.6.3 bundles the scanner and connection-screen components from upstream 3.5.0 main (commit `712e84e`), including Better Auth 1.7-era dependencies. Upgrade the self-hosted server separately to receive its security fixes. Online-only authentication and external sync requests are forwarded unchanged; sign-in, sign-up, sign-out and account deletion are blocked while offline edits remain. Login with an external identity provider has not been verified on Android; external HTTPS navigation currently opens the browser.

## Review a sync conflict

Tap the sync status chip to review a blocked change. Changes to other shifts continue syncing. Edits, signups and deletions for the same shift wait in order, including changes made before a new shift received its server ID.

- Expand **Local change** and compare it with the server. **Retry** asks for confirmation. A stale edit or deletion is checked against the version shown, so a later change requires another review. For interrupted creations, check the server first to avoid duplicates.
- **Discard** asks for confirmation and removes only the selected local operation. Waiting changes remain queued. To abandon a new shift that has waiting changes, discard those changes individually before discarding its creation.
- Sync checks the active session before sending each queued write. If the account changes, return to the original account to resume. Refresh the dashboard to see the latest result.

## Offline scope and safeguards

- The native resource cache stores the root dashboard HTML and same-origin Next.js static assets, including official styles and icons. It does not cache redirects, login pages, admin pages, or arbitrary private API responses.
- The injected WebView transport stores supported authenticated read responses and an account-specific IndexedDB outbox. Offline shift creation, editing, deletion, preset stamping, signup and withdrawal use the same original web controls. Coworker signup requests require the appropriate cached permission and server permission on replay.
- The transport keeps the full original request body, including custom-field and segment values where the server supports them. Server validation remains authoritative.
- New local shifts receive temporary IDs and dependent queued changes are mapped to server IDs after creation. Replayed edits and deletes compare the server's updatedAt to the cached version, and signups check current membership before sending.
- A lost response from a queued non-idempotent mutation is marked for review, not automatically retried. The server API still lacks atomic compare-and-swap/idempotency, so this preview must not be treated as a fully transactional roster database.
- A valid online session is required for initial offline caching. Authentication-disabled and guest-only servers can still be used online but are not supported for offline writes. Account changes never replay another account's queued operations.
- Unsupported writes (calendar administration, note/preset management, account settings, etc.) are online only. Offline stats and other cached read-only data may be stale. Routes, lazy-loaded components and data not previously cached may fail to open offline.
- Keep the app open or resume it to replay queued edits. The app no longer schedules background uploads.
- The application shell can be recovered after an offline restart when cached resources are available. End-to-end Android device rendering and actual-server synchronization must still be tested.
- The cache and outbox reside in app-private device storage; they are not additionally encrypted at rest. Never clear app data or uninstall with pending changes. A first transition from the old debug certificate to a permanent release certificate may require uninstalling after syncing.

## Upgrading from the native calendar

Sync before upgrading if possible. Keep the same application ID and signing certificate. The dashboard continues to use the existing WebView queue and session. The app cancels the retired background job on launch.

If the old database has pending changes, setup appears first. Choose **Export pending edits** and save the JSON to private storage. It may contain sensitive shift details and account IDs. Compare the shift operations and signup requests against the original account on the same server. Apply only changes still needed. This export is a recovery copy with no automatic import, upload or deletion.

You can still open the configured server. Switching servers remains locked while older edits exist, even after export, or if the database is unreadable. If recovery fails, keep the installation and app data intact. Never uninstall to bypass this warning.

## Interface languages

Edit German strings in `src/main/assets/messages/de.json` and mirror each key in English, Czech, Spanish, French and Italian. Run `node scripts/prepare-android-messages.mjs` from the repository root to rebuild the WebView messages. Setup runs this automatically. Dashboard controls prefer the BetterShift locale cookie, then page and browser languages. Setup and native prompts use device preferences with English fallback. Editable OCR headings and duty names remain roster data so a language change cannot change matching or saved titles.


## Scan a duty roster

In the dashboard scanner, enter the name printed on the roster and separate alternate spellings with commas. Select the year, month and destination calendar. Choose a starting layout.

| Layout | Suggested hours |
| --- | --- |
| General | Morning, Evening and Night with blank times |
| Medical | Morning 08:00–15:00, Evening 15:00–21:00, Night 21:00–08:00 and Extended day ending at 20:00 |
| Radiology | USG 15:00–21:00, Day 08:00–20:00 and Night 21:00–08:00. External CT/MRI calls have blank times. |

Use **Edit columns and times** to add or remove mappings. Enter each printed heading, optional comma-separated alternatives, the calendar duty name and suggested hours. **Save layout** replaces one saved layout on this device for this server. The scanner saves only the mappings, so leave staff names out of the settings. Anyone using that WebView profile on the same server can access the saved layout.

ML Kit reads the image locally. The parser expects a line of horizontal headings with dates to the left, followed by names in the corresponding columns. Use day-first numeric dates, ISO dates or day numbers with the selected month and year. Map every duty heading and check the results against the scan. Missing headings, skew and wrapped text can affect column assignment. **Re-extract** applies new settings to the current scan and replaces manual edits.

Complete both times for each selected duty or deselect it. Earlier end times indicate overnight shifts. Review and confirm the import. In the selected calendar, the scanner skips timed duties with matching date, start, end and title (ignoring case and extra spaces). Different titles at identical hours are retained. Offline changes sync on reconnect.

## Updates and builds

In-app update prompts continue to check standalone signed GitHub Release assets. For a production-signed update, supply the same four signing secrets documented in [SIGNING.md](SIGNING.md). Do not change the permanent signing certificate between releases.

```bash
bash setup-ui.sh
node --check android/src/main/assets/bettershift-offline.js
node --test android/tests/*.test.mjs
gradle :android:assembleDebug
```

CI checks the JavaScript transport and simulates offline reload, shift creation/editing, signup, withdrawal, account isolation, and stale-edit conflicts. It also builds an Android APK and exercises release signing with a disposable CI key on pull requests. Real device and Docker-server testing are separate from these mocked tests.
