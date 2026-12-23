# Manual Android releases

Pushes to android-standalone or main and pull requests build debug artifacts. Pull requests also check signing with a disposable key. The workflow has read-only repository access and never publishes releases.

To prepare a signed artifact, configure ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD as repository secrets. Use the existing private release key for compatible upgrades. Never commit keys or credentials. On the android-standalone branch, manually run Android offline APK and enable the signed build option. Verify the certificate, version code and checksum before manually attaching the three signed build files to a release. Preserve the asset names so the updater can identify them. Version codes start at 10001 to avoid reusing the fork's low workflow numbers.

Always sync pending edits before changing installation or certificate.
