package com.bettershift.offline;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import org.json.JSONObject;

final class Messages {
    static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int n;
        while ((n = in.read(buffer)) != -1) out.write(buffer,0,n);
        return out.toString("UTF-8");
    }

    static String get(Context context, String key) {
        String lang = context.getResources().getConfiguration().getLocales().get(0).getLanguage();
        if (!lang.matches("de|es|fr|it|cs")) lang = "en";
        try (InputStream in = context.getAssets().open("messages/" + lang + ".json")) {
            return new JSONObject(read(in)).getString(key);
        } catch (Exception e) { return "BetterShift"; }
    }
}
