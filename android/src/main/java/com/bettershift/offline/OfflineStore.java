package com.bettershift.offline;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Local cache and durable outbox. No network calls are made from this class. */
public final class OfflineStore extends SQLiteOpenHelper {
    public OfflineStore(Context ctx) { super(ctx, "bettershift-offline.db", null, 1); }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE calendars (id TEXT PRIMARY KEY, json TEXT NOT NULL)");
        db.execSQL("CREATE TABLE presets (id TEXT PRIMARY KEY, calendar_id TEXT NOT NULL, json TEXT NOT NULL)");
        db.execSQL("CREATE TABLE shifts (id TEXT PRIMARY KEY, calendar_id TEXT NOT NULL, json TEXT NOT NULL, operation TEXT NOT NULL DEFAULT '', base_updated TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '')");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        throw new IllegalStateException("Unimplemented offline database migration");
    }

    public synchronized void clearAll() {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            db.delete("shifts", null, null);
            db.delete("presets", null, null);
            db.delete("calendars", null, null);
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }

    private static ContentValues values(JSONObject item, String calendarId) {
        ContentValues v = new ContentValues();
        v.put("id", item.optString("id"));
        v.put("calendar_id", calendarId);
        v.put("json", item.toString());
        return v;
    }

    public synchronized void saveCalendars(JSONArray incoming) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (int i = 0; i < incoming.length(); i++) {
                JSONObject obj = incoming.getJSONObject(i);
                if (obj.optString("id").isEmpty()) continue;
                ContentValues v = new ContentValues();
                v.put("id", obj.getString("id"));
                v.put("json", obj.toString());
                db.insertWithOnConflict("calendars", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            }
            db.setTransactionSuccessful();
        } catch (JSONException e) { throw new IllegalArgumentException(e); }
        finally { db.endTransaction(); }
    }

    public synchronized void saveCalendarData(String calendarId, JSONArray remoteShifts, JSONArray remotePresets) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            Set<String> seen = new HashSet<>();
            for (int i = 0; i < remoteShifts.length(); i++) {
                JSONObject row = remoteShifts.getJSONObject(i);
                String id = row.getString("id");
                seen.add(id);
                try (Cursor c = db.rawQuery("SELECT operation FROM shifts WHERE id=?", new String[]{id})) {
                    if (c.moveToFirst() && !c.getString(0).isEmpty()) continue;
                }
                ContentValues v = values(row, calendarId);
                v.put("operation", "");
                v.put("base_updated", "");
                v.put("status", "");
                db.insertWithOnConflict("shifts", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            }
            List<String> toRemove = new ArrayList<>();
            try (Cursor c = db.rawQuery("SELECT id FROM shifts WHERE calendar_id=? AND operation=''", new String[]{calendarId})) {
                while (c.moveToNext()) if (!seen.contains(c.getString(0))) toRemove.add(c.getString(0));
            }
            for (String id : toRemove) db.delete("shifts", "id=?", new String[]{id});
            db.delete("presets", "calendar_id=?", new String[]{calendarId});
            for (int i = 0; i < remotePresets.length(); i++) {
                JSONObject row = remotePresets.getJSONObject(i);
                db.insertWithOnConflict("presets", null, values(row, calendarId), SQLiteDatabase.CONFLICT_REPLACE);
            }
            db.setTransactionSuccessful();
        } catch (JSONException e) { throw new IllegalArgumentException(e); }
        finally { db.endTransaction(); }
    }

    private List<JSONObject> rows(String query, String... args) {
        List<JSONObject> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery(query, args)) {
            while (c.moveToNext()) {
                try {
                    JSONObject row = new JSONObject(c.getString(0));
                    if (c.getColumnCount() > 1) {
                        row.put("_offlineOperation", c.getString(1));
                        row.put("_offlineStatus", c.getString(2));
                    }
                    out.add(row);
                } catch (JSONException e) { throw new IllegalStateException(e); }
            }
        }
        return out;
    }

    public synchronized List<JSONObject> calendars() { return rows("SELECT json FROM calendars ORDER BY json"); }
    public synchronized List<JSONObject> presets(String calendarId) { return rows("SELECT json FROM presets WHERE calendar_id=? ORDER BY json", calendarId); }
    public synchronized List<JSONObject> shifts(String calendarId) {
        return rows("SELECT json, operation, status FROM shifts WHERE calendar_id=? AND operation!='delete' ORDER BY json", calendarId);
    }

    public synchronized JSONObject get(String id) {
        List<JSONObject> found = rows("SELECT json, operation, status FROM shifts WHERE id=?", id);
        return found.isEmpty() ? null : found.get(0);
    }

    public synchronized void create(JSONObject shift) {
        try { shift.put("id", "local:" + UUID.randomUUID()); }
        catch (JSONException e) { throw new IllegalArgumentException(e); }
        ContentValues v = values(shift, shift.optString("calendarId"));
        v.put("operation", "create");
        v.put("base_updated", "");
        v.put("status", "");
        getWritableDatabase().insertOrThrow("shifts", null, v);
    }

    public synchronized void edit(JSONObject shift) {
        String id = shift.optString("id");
        try (Cursor c = getReadableDatabase().rawQuery("SELECT operation,base_updated,json FROM shifts WHERE id=?", new String[]{id})) {
            if (!c.moveToFirst()) throw new IllegalArgumentException("Shift does not exist in offline cache");
            String originalOp = c.getString(0);
            String base = c.getString(1);
            if (originalOp.isEmpty()) {
                originalOp = "update";
                try { base = new JSONObject(c.getString(2)).optString("updatedAt"); }
                catch (JSONException e) { throw new IllegalArgumentException(e); }
            }
            ContentValues v = new ContentValues();
            v.put("json", shift.toString());
            v.put("operation", originalOp);
            v.put("base_updated", base);
            v.put("status", "");
            getWritableDatabase().update("shifts", v, "id=?", new String[]{id});
        }
    }

    public synchronized void remove(String id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT operation,json,base_updated FROM shifts WHERE id=?", new String[]{id})) {
            if (!c.moveToFirst()) return;
            if ("create".equals(c.getString(0))) {
                getWritableDatabase().delete("shifts", "id=?", new String[]{id});
                return;
            }
            String base = c.getString(2);
            if (c.getString(0).isEmpty()) {
                try { base = new JSONObject(c.getString(1)).optString("updatedAt"); }
                catch (JSONException e) { throw new IllegalArgumentException(e); }
            }
            ContentValues v = new ContentValues();
            v.put("operation", "delete");
            v.put("base_updated", base);
            v.put("status", "");
            getWritableDatabase().update("shifts", v, "id=?", new String[]{id});
        }
    }

    public static final class Pending {
        public final String id, operation, baseUpdated, status;
        public final JSONObject data;
        Pending(String id, String op, String base, String status, JSONObject data) {
            this.id=id; this.operation=op; this.baseUpdated=base; this.status=status; this.data=data;
        }
    }

    public synchronized List<Pending> pending() {
        List<Pending> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id,operation,base_updated,status,json FROM shifts WHERE operation!='' ORDER BY rowid", null)) {
            while (c.moveToNext()) {
                try { out.add(new Pending(c.getString(0), c.getString(1), c.getString(2), c.getString(3), new JSONObject(c.getString(4)))); }
                catch (JSONException e) { throw new IllegalStateException(e); }
            }
        }
        return out;
    }

    public synchronized int pendingCount() { return pending().size(); }

    public synchronized void synced(Pending item, JSONObject response) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            db.delete("shifts", "id=?", new String[]{item.id});
            if (!"delete".equals(item.operation)) {
                JSONObject record = response == null ? item.data : response;
                ContentValues v = values(record, item.data.optString("calendarId"));
                v.put("operation", "");
                v.put("base_updated", "");
                v.put("status", "");
                db.insertWithOnConflict("shifts", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }

    public synchronized void conflict(String id, String error) {
        ContentValues v = new ContentValues();
        v.put("status", "conflict:" + error);
        getWritableDatabase().update("shifts", v, "id=?", new String[]{id});
    }

    public synchronized void discard(String id) {
        getWritableDatabase().delete("shifts", "id=?", new String[]{id});
    }

    public synchronized void retry(String id, String currentServerVersion) {
        ContentValues v = new ContentValues();
        v.put("base_updated", currentServerVersion);
        v.put("status", "");
        getWritableDatabase().update("shifts", v, "id=?", new String[]{id});
    }
}
