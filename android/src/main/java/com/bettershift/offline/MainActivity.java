package com.bettershift.offline;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.job.JobScheduler;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.*;
import java.net.URI;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private SharedPreferences prefs;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private int pending;
    private static final int EXPORT = 602;
    private String t(String key) { return Messages.get(this,key); }
    private String base() { return prefs.getString("base", "").trim(); }
    private void openWeb() { startActivity(new Intent(this, WebActivity.class)); }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("bettershift-mobile", MODE_PRIVATE);
        JobScheduler jobs = getSystemService(JobScheduler.class);
        if (jobs != null) jobs.cancel(641901);
        work.execute(() -> {
            int count = PreviousEdits.count(this);
            ui.post(() -> {
                if (isFinishing() || isDestroyed()) return;
                pending = count;
                showSetup();
                if (saved == null && pending == 0 && !base().isEmpty()) openWeb();
            });
        });
    }

    private void exportEdits() {
        if (pending <= 0) return;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, "BetterShift-pending.json");
        try { startActivityForResult(intent, EXPORT); }
        catch (Exception e) { toast(t("exportFailed")); }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request != EXPORT || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri target = data.getData();
        work.execute(() -> {
            try {
                PreviousEdits.export(this,target);
                ui.post(() -> toast(t("exported")));
            } catch (Exception e) { ui.post(() -> toast(t("exportFailed"))); }
        });
    }

    private android.webkit.WebView setupWeb;
    private androidx.webkit.JavaScriptReplyProxy setupReply;
    private static final String SETUP_ORIGIN="https://appassets.androidplatform.net";
    private static final String SETUP_PAGE=SETUP_ORIGIN+"/assets/server-connection.html";
    private void sendSetupState(String notice,String error){
        if(setupReply==null)return;
        try{
            JSONObject state=new JSONObject().put("base",base()).put("pending",pending)
              .put("dark",prefs.getBoolean("dark",(getResources().getConfiguration().uiMode&48)==32));
            if(notice!=null)state.put("message",notice);
            if(error!=null)state.put("error",error);
            setupReply.postMessage(state.toString());
        }catch(Exception ignored){}
    }
    private void showSetup(){
        if(isFinishing()||isDestroyed())return;
        if(!androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER)){
            showNativeSetup();return;
        }
        try(java.io.InputStream ignored=getAssets().open("server-connection.js");
            java.io.InputStream messages=getAssets().open("android-i18n.js")){}catch(Exception missing){showNativeSetup();return;}
        final androidx.webkit.WebViewAssetLoader loader=new androidx.webkit.WebViewAssetLoader.Builder()
            .addPathHandler("/assets/",new androidx.webkit.WebViewAssetLoader.AssetsPathHandler(this)).build();
        setupWeb=new android.webkit.WebView(this);
        android.webkit.WebSettings settings=setupWeb.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(false);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        setupWeb.setWebViewClient(new android.webkit.WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(android.webkit.WebView v,android.webkit.WebResourceRequest request){return !SETUP_PAGE.equals(request.getUrl().toString());}
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(android.webkit.WebView v,android.webkit.WebResourceRequest request){
                String url=request.getUrl().toString();
                if(url.equals(SETUP_ORIGIN+"/assets/android-i18n.js")||url.equals(SETUP_PAGE)||url.equals(SETUP_ORIGIN+"/assets/server-connection.js")||url.equals(SETUP_ORIGIN+"/assets/server-connection.css")){
                    android.webkit.WebResourceResponse response=loader.shouldInterceptRequest(request.getUrl());if(response!=null)return response;
                }
                return new android.webkit.WebResourceResponse("text/plain","UTF-8",403,"Forbidden",java.util.Collections.emptyMap(),new java.io.ByteArrayInputStream(new byte[0]));
            }
        });
        androidx.webkit.WebViewCompat.addWebMessageListener(setupWeb,"ServerConnection",java.util.Collections.singleton(SETUP_ORIGIN),(view,msg,origin,mainFrame,reply)->{
            if(!mainFrame||!SETUP_ORIGIN.equals(origin.toString())||!SETUP_PAGE.equals(view.getUrl())||isFinishing()||isDestroyed())return;
            setupReply=reply;
            try{
                JSONObject data=new JSONObject(msg.getData());
                switch(data.optString("action")){
                    case "init":sendSetupState(null,null);break;
                    case "theme":prefs.edit().putBoolean("dark",data.optBoolean("dark")).apply();sendSetupState(null,null);break;
                    case "connect":{
                        String next=checkedServer(data.optString("address"));
                        saveAndOpen(next);
                        break;
                    }
                    case "export":exportEdits();break;
                    case "updates":checkForUpdates(true);break;
                    default:break;
                }
            }catch(Exception e){sendSetupState(null,t("invalidUrl"));}
        });
        setContentView(setupWeb);setupWeb.loadUrl(SETUP_PAGE);
    }

    private void saveAndOpen(String next) {
        if (!next.equals(base())) {
            if (pending != 0) {
                sendSetupState(null,t("protected"));
                toast(t("protected"));
                return;
            }
            prefs.edit().putString("base",next).apply();
        }
        sendSetupState(null,null);
        openWeb();
    }

    private void showNativeSetup() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = (int)(20 * getResources().getDisplayMetrics().density);
        root.setPadding(pad,pad,pad,pad);
        TextView title = new TextView(this);
        title.setText(t("connection"));
        root.addView(title);
        if (pending != 0) {
            TextView warning = new TextView(this);
            warning.setText(t(pending < 0 ? "unreadable" : "protected"));
            root.addView(warning);
            if (pending > 0) addButton(root, "export", this::exportEdits);
        }
        EditText address = new EditText(this);
        address.setHint(t("address"));
        address.setText(base());
        address.setSingleLine(true);
        address.setEnabled(pending == 0);
        root.addView(address);
        addButton(root, "connect", () -> {
            try { saveAndOpen(checkedServer(address.getText().toString())); }
            catch (Exception e) { toast(t("invalidUrl")); }
        });
        addButton(root, "updates", () -> checkForUpdates(true));
        setContentView(root);
    }

    private void addButton(LinearLayout root, String key, Runnable action) {
        Button button = new Button(this);
        button.setText(t(key));
        button.setOnClickListener(v -> action.run());
        root.addView(button);
    }

    private static String checkedServer(String input) throws Exception {
        String candidate = input.trim();
        if (candidate.endsWith("/")) candidate = candidate.substring(0, candidate.length() - 1);
        URI uri = new URI(candidate);
        String scheme = uri.getScheme(), host = uri.getHost();
        if (scheme == null || host == null || uri.getUserInfo() != null || uri.getRawQuery() != null
            || uri.getRawFragment() != null || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())) {
            throw new IllegalArgumentException();
        }
        if (!"https".equalsIgnoreCase(scheme)) {
            if (!"http".equalsIgnoreCase(scheme)) throw new IllegalArgumentException();
            String h = host.toLowerCase(Locale.ROOT);
            boolean lan = h.equals("localhost") || h.equals("127.0.0.1") || h.endsWith(".local")
                || h.startsWith("192.168.") || h.startsWith("10.");
            if (h.startsWith("172.")) {
                String[] seg = h.split("\\.");
                if (seg.length > 1) {
                    try { int second = Integer.parseInt(seg[1]); lan |= second >= 16 && second <= 31; }
                    catch (NumberFormatException ignored) { }
                }
            }
            if (!lan) throw new IllegalArgumentException();
        }
        return candidate;
    }

    private void toast(String value) { Toast.makeText(this, value, Toast.LENGTH_LONG).show(); }

    private void checkForUpdates(boolean manual) {
        long now = System.currentTimeMillis();
        long lastCheck = prefs.getLong("lastUpdateCheck", 0);
        if (!manual && now - lastCheck < 12L * 60 * 60 * 1000) return;
        work.execute(() -> {
            try {
                UpdateChecker.Update update = UpdateChecker.check(this);
                prefs.edit().putLong("lastUpdateCheck", System.currentTimeMillis()).apply();
                ui.post(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    if (update == null) {
                        if (manual) toast(t("current"));
                        return;
                    }
                    if (!manual && prefs.getInt("dismissedUpdateCode", 0) == update.versionCode) return;
                    new AlertDialog.Builder(this)
                        .setTitle(t("available"))
                        .setMessage(update.releaseName + "\n\n" + t("updateNotice"))
                        .setPositiveButton(t("download"), (dialog, which) -> {
                            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(update.downloadUrl));
                            try { startActivity(view); }
                            catch (Exception e) { toast(t("openFailed")); }
                        })
                        .setNegativeButton(t("later"), (dialog, which) ->
                            prefs.edit().putInt("dismissedUpdateCode", update.versionCode).apply())
                        .show();
                });
            } catch (Exception e) {
                if (manual) ui.post(() -> {
                    if (!isFinishing() && !isDestroyed()) toast(t("updateFailed"));
                });
            }
        });
    }

    @Override protected void onDestroy() {
        work.shutdown();
        if(setupWeb!=null){setupWeb.destroy();setupWeb=null;setupReply=null;}
        super.onDestroy();
    }
}
