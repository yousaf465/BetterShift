package com.bettershift.offline;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.webkit.*;
import android.widget.*;
import android.view.*;
public final class WebActivity extends Activity {
 private WebView web;
 private String base;
 private void offline(){finish();}
 @Override public void onCreate(Bundle b){
 super.onCreate(b);
 base=getSharedPreferences("bettershift-mobile",MODE_PRIVATE).getString("base","");
 if(base.isEmpty()){finish();return;}
 LinearLayout root=new LinearLayout(this);root.setOrientation(1);
 LinearLayout bar=new LinearLayout(this);
 Button back=new Button(this);back.setText("Offline calendar");back.setAllCaps(false);back.setOnClickListener(v->offline());bar.addView(back,new LinearLayout.LayoutParams(0,-2,1));
 Button reload=new Button(this);reload.setText("Reload");reload.setAllCaps(false);reload.setOnClickListener(v->web.reload());bar.addView(reload);
 root.addView(bar);
 web=new WebView(this);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
 CookieManager.getInstance().setAcceptCookie(true);
 web.setWebViewClient(new WebViewClient(){
 @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
 Uri u=r.getUrl(), origin=Uri.parse(base);
 if(java.util.Objects.equals(u.getScheme(),origin.getScheme())&&java.util.Objects.equals(u.getHost(),origin.getHost())&&u.getPort()==origin.getPort())return false;
 if("https".equals(u.getScheme()))try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}
 return true;
 }
 @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame()){Toast.makeText(WebActivity.this,"Server unavailable; opening offline calendar",Toast.LENGTH_LONG).show();offline();}}
 });
 root.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);web.loadUrl(base+"/");
 }
 @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else finish();}
 @Override protected void onDestroy(){CookieManager.getInstance().flush();if(web!=null)web.destroy();super.onDestroy();}
}
