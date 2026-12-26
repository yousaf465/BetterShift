package com.bettershift.offline;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import java.io.File;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** Read-only recovery for retired v1/v2 databases. Never replay across accounts. */
final class PreviousEdits {
    private static final String FILE = "bettershift-offline.db";
    private static final String SHIFTS = "SELECT id, calendar_id, json, operation, base_updated, status FROM shifts WHERE operation != ''";
    private static final String SIGNUPS = "SELECT shift_id, user_id, desired, status FROM signup_outbox";

    private static SQLiteDatabase open(Context context) {
        // The platform default corruption handler can delete an unreadable database.
        return SQLiteDatabase.openDatabase(context.getDatabasePath(FILE).getPath(), null,
            SQLiteDatabase.OPEN_READONLY, db -> { throw new IllegalStateException(); });
    }

    static int count(Context context) {
        File file = context.getDatabasePath(FILE);
        if (!file.exists()) return 0;
        try (SQLiteDatabase db = open(context)) {
            if (db.getVersion() != 1 && db.getVersion() != 2) return -1;
            int count = query(db, SHIFTS, null);
            if (db.getVersion() == 2) count += query(db, SIGNUPS, null);
            return count;
        } catch (Exception failure) { return -1; }
    }

    private static int query(SQLiteDatabase db, String sql, JSONArray out) throws Exception {
        try (Cursor c = db.rawQuery(sql, null)) {
            if (out == null) return c.getCount();
            while (c.moveToNext()) {
                JSONObject row = new JSONObject();
                for (int i = 0; i < c.getColumnCount(); i++)
                    row.put(c.getColumnName(i), c.isNull(i) ? JSONObject.NULL : c.getString(i));
                out.put(row);
            }
            return out.length();
        }
    }

    static void export(Context context, Uri uri) throws Exception {
        JSONArray shifts = new JSONArray(), signups = new JSONArray();
        try (SQLiteDatabase db = open(context)) {
            if (db.getVersion() != 1 && db.getVersion() != 2) throw new IllegalStateException();
            query(db, SHIFTS, shifts);
            if (db.getVersion() == 2) query(db, SIGNUPS, signups);
        }
        if (shifts.length() + signups.length() == 0) throw new IllegalStateException();
        JSONObject data = new JSONObject().put("shifts", shifts).put("signups", signups);
        try (OutputStream out = context.getContentResolver().openOutputStream(uri,"wt")) {
            out.write(data.toString(2).getBytes(StandardCharsets.UTF_8));
        }
    }
}
