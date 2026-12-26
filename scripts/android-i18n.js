// The build inserts the same UTF-8 catalogs used by native Android.
(() => {
  const messages = __ANDROID_MESSAGES__;
  function locale() {
    let cookie;
    try { cookie = document.cookie.match(/(?:^|;\s*)NEXT_LOCALE=([^;]+)/)?.[1]; } catch {}
    for (const candidate of [cookie,document.documentElement?.lang,...(navigator.languages || []),navigator.language]) {
      const language = candidate?.toLowerCase().split(/[-_]/)[0];
      if (Object.prototype.hasOwnProperty.call(messages,language)) return language;
    }
    return "en";
  }
  window.__betterShiftText = key => messages[locale()][key] ?? messages.en[key] ?? key;
})();
