package com.bettershift.offline;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.net.URI;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Offline-first shift editor. Changes are durable before any network attempt. */
public final class MainActivity extends Activity {
    private OfflineStore store;
    private SharedPreferences prefs;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final AtomicBoolean syncing = new AtomicBoolean(false);
    private ConnectivityManager connectivity;
    private ConnectivityManager.NetworkCallback networkCallback;
    private Spinner calendarSpinner;
    private ListView shiftList;
    private TextView status;
    private Button addButton;
    private final List<JSONObject> shownCalendars = new ArrayList<>();
    private final List<JSONObject> shownShifts = new ArrayList<>();
    private String calendarId = "";
    private String lastMessage = "Offline cache ready";

    private int dp(int value) { return (int) (value * getResources().getDisplayMetrics().density + .5f); }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("bettershift-mobile", MODE_PRIVATE);
        store = new OfflineStore(this);
        BackgroundSyncService.schedule(this);
        buildUi();
        refreshUi();
    }

    private Button button(String label, LinearLayout parent, View.OnClickListener onClick) {
        Button b = new Button(this);
        b.setText(label);
        parent.addView(b);
        b.setOnClickListener(onClick);
        return b;
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(12), dp(12), dp(12), dp(8));
        TextView heading = new TextView(this);
        heading.setText("BetterShift  ·  Offline");
        heading.setTextSize(22);
        root.addView(heading);

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        root.addView(toolbar);
        Button server = new Button(this);
        server.setText("Server");
        toolbar.addView(server, new LinearLayout.LayoutParams(0, dp(52), 1));
        server.setOnClickListener(v -> configureServer());
        Button login = new Button(this);
        login.setText("Sign in");
        toolbar.addView(login, new LinearLayout.LayoutParams(0, dp(52), 1));
        login.setOnClickListener(v -> launchLogin());
        Button sync = new Button(this);
        sync.setText("Sync");
        toolbar.addView(sync, new LinearLayout.LayoutParams(0, dp(52), 1));
        sync.setOnClickListener(v -> syncNow());

        status = new TextView(this);
        status.setPadding(dp(4), dp(8), dp(4), dp(12));
        status.setTextSize(13);
        root.addView(status);

        LinearLayout calendarRow = new LinearLayout(this);
        calendarRow.setOrientation(LinearLayout.HORIZONTAL);
        root.addView(calendarRow);
        calendarSpinner = new Spinner(this);
        calendarRow.addView(calendarSpinner, new LinearLayout.LayoutParams(0, dp(54), 1));
        addButton = new Button(this);
        addButton.setText("+ Shift");
        calendarRow.addView(addButton);
        addButton.setOnClickListener(v -> editShift(null));
        calendarSpinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                if (pos < shownCalendars.size()) {
                    calendarId = shownCalendars.get(pos).optString("id");
                    refreshShifts();
                }
            }
            @Override public void onNothingSelected(AdapterView<?> parent) { }
        });

        shiftList = new ListView(this);
        root.addView(shiftList, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        shiftList.setOnItemClickListener((parent, view, pos, id) -> {
            if (pos >= shownShifts.size()) return;
            JSONObject shift = shownShifts.get(pos);
            if (shift.optString("_offlineStatus").startsWith("conflict:")) resolveConflict(shift);
            else editShift(shift);
        });
        shiftList.setOnItemLongClickListener((parent, view, pos, id) -> {
            if (pos < shownShifts.size()) confirmDelete(shownShifts.get(pos));
            return true;
        });
        setContentView(root);
    }

    private String base() { return prefs.getString("base", "").trim(); }

    private void refreshUi() {
        shownCalendars.clear();
        shownCalendars.addAll(store.calendars());
        List<String> names = new ArrayList<>();
        int selected = 0;
        for (int i = 0; i < shownCalendars.size(); i++) {
            JSONObject cal = shownCalendars.get(i);
            names.add(cal.optString("name", "Calendar"));
            if (cal.optString("id").equals(calendarId)) selected = i;
        }
        if (names.isEmpty()) names.add("No downloaded calendars");
        calendarSpinner.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, names));
        if (!shownCalendars.isEmpty()) {
            calendarSpinner.setSelection(selected);
            calendarId = shownCalendars.get(selected).optString("id");
        } else calendarId = "";
        refreshShifts();
        updateStatus();
    }

    private void refreshShifts() {
        shownShifts.clear();
        if (!calendarId.isEmpty()) shownShifts.addAll(store.shifts(calendarId));
        shownShifts.sort((a, b) -> {
            String x = a.optString("date") + a.optString("startTime");
            String y = b.optString("date") + b.optString("startTime");
            return x.compareTo(y);
        });
        List<String> lines = new ArrayList<>();
        for (JSONObject s : shownShifts) {
            String op = s.optString("_offlineOperation");
            String conflict = s.optString("_offlineStatus");
            String prefix = conflict.startsWith("conflict:") ? "⚠ Conflict · " : (!op.isEmpty() ? "◷ Queued · " : "");
            String time = s.optBoolean("isAllDay") ? "All day" : s.optString("startTime") + "–" + s.optString("endTime");
            String notes = s.optString("notes");
            lines.add(prefix + s.optString("date") + "   " + time + "\n" +
                s.optString("title", "Shift") + (notes.isEmpty() ? "" : "  ·  " + notes));
        }
        if (lines.isEmpty()) lines.add("No shifts saved locally. Connect and tap Sync.");
        shiftList.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, lines));
        addButton.setEnabled(!calendarId.isEmpty());
        updateStatus();
    }

    private void updateStatus() {
        status.setText(lastMessage + "\n" + store.pendingCount() + " pending / conflicted edits. Cached shifts remain available offline.");
    }

    private void message(String m) {
        lastMessage = m;
        updateStatus();
    }

    private static String checkedServer(String input) throws Exception {
        String candidate = input.trim();
        if (candidate.endsWith("/")) candidate = candidate.substring(0, candidate.length() - 1);
        URI uri = new URI(candidate);
        String scheme = uri.getScheme(), host = uri.getHost();
        if (scheme == null || host == null || uri.getUserInfo() != null || uri.getRawQuery() != null
            || uri.getRawFragment() != null || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())) {
            throw new Exception("Enter a server URL such as https://shifts.example.com");
        }
        if (!"https".equalsIgnoreCase(scheme)) {
            if (!"http".equalsIgnoreCase(scheme)) throw new Exception("Only HTTP and HTTPS are supported");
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
            if (!lan) throw new Exception("Use HTTPS for servers outside your local network");
        }
        return candidate;
    }

    private void configureServer() {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(base());
        input.setHint("https://shifts.example.com");
        LinearLayout panel = new LinearLayout(this);
        panel.setPadding(dp(22), dp(6), dp(22), dp(6));
        panel.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(58)));
        new AlertDialog.Builder(this).setTitle("BetterShift server").setView(panel)
            .setMessage("Use the address of your self-hosted instance. Plain HTTP is allowed only on a trusted local network.")
            .setPositiveButton("Save", (dialog, which) -> {
                try {
                    String next = checkedServer(input.getText().toString());
                    if (!next.equals(base())) {
                        if (store.pendingCount() != 0) {
                            toast("Sync or discard outstanding edits before changing servers");
                            return;
                        }
                        store.clearAll();
                        prefs.edit().remove("accountKey").putString("base", next).apply();
                        calendarId = "";
                        refreshUi();
                    }
                    message("Server saved. Sign in and Sync.");
                } catch (Exception ex) { toast(ex.getMessage()); }
            })
            .setNeutralButton("Clear local cache", (dialog, which) -> {
                if (store.pendingCount() != 0) {
                    toast("Cannot clear cache while offline edits are pending");
                    return;
                }
                store.clearAll();
                prefs.edit().remove("accountKey").apply();
                calendarId = "";
                refreshUi();
                message("Local cache cleared. Server records are unchanged.");
            })
            .setNegativeButton("Cancel", null).show();
    }

    private void launchLogin() {
        if (base().isEmpty()) { configureServer(); return; }
        Intent intent = new Intent(this, LoginActivity.class);
        intent.putExtra("base", base());
        startActivityForResult(intent, 711);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == 711 && resultCode == RESULT_OK) syncNow();
    }

    private void syncNow() {
        if (base().isEmpty()) { message("Configure the server address first"); return; }
        if (!syncing.compareAndSet(false, true)) return;
        message("Synchronizing…");
        work.execute(() -> {
            String result;
            try { result = new SyncClient(base(), store, prefs).sync(); }
            catch (Exception ex) { result = "Sync paused: " + ex.getMessage(); }
            syncing.set(false);
            final String outcome = result;
            ui.post(() -> {
                if (isFinishing() || isDestroyed()) return;
                lastMessage = outcome;
                refreshUi();
            });
        });
    }

    private JSONObject activeCalendar() {
        for (JSONObject c : shownCalendars) if (calendarId.equals(c.optString("id"))) return c;
        return null;
    }

    private static boolean allowed(JSONObject cal, String cap) {
        if (cal == null) return false;
        JSONArray caps = cal.optJSONArray("capabilities");
        if (caps == null) return false;
        for (int i = 0; i < caps.length(); i++) if (cap.equals(caps.optString(i))) return true;
        return false;
    }

    private EditText field(LinearLayout panel, String hint, String value) {
        EditText input = new EditText(this);
        input.setHint(hint);
        input.setText(value);
        input.setSingleLine(true);
        panel.addView(input);
        return input;
    }

    private static boolean validTime(String s) {
        if (!s.matches("\\d\\d:\\d\\d")) return false;
        int h = Integer.parseInt(s.substring(0, 2)), m = Integer.parseInt(s.substring(3));
        return h >= 0 && h <= 23 && m >= 0 && m <= 59;
    }

    private void editShift(JSONObject existing) {
        JSONObject cal = activeCalendar();
        if (cal == null) return;
        if (existing != null && (existing.optBoolean("syncedFromExternal") || !existing.isNull("externalSyncId") && existing.has("externalSyncId"))) {
            toast("Externally synchronized shifts are read-only");
            return;
        }
        boolean create = existing == null;
        boolean stampOnly = create && !allowed(cal, "createShift");
        if (stampOnly && !allowed(cal, "stampPreset")) {
            toast("You do not have permission to create shifts in this calendar");
            return;
        }
        if (!create && existing.optString("_offlineStatus").startsWith("conflict:")) {
            resolveConflict(existing);
            return;
        }

        ScrollView scroll = new ScrollView(this);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(22), dp(8), dp(22), dp(8));
        scroll.addView(panel);
        String today = LocalDate.now().toString();
        EditText date = field(panel, "Date (YYYY-MM-DD)", create ? today : existing.optString("date", today));
        date.setOnClickListener(v -> {
            try {
                LocalDate parsed = LocalDate.parse(date.getText().toString());
                new DatePickerDialog(this, (picker, year, month, day) ->
                    date.setText(String.format(Locale.ROOT, "%04d-%02d-%02d", year, month+1, day)),
                    parsed.getYear(), parsed.getMonthValue()-1, parsed.getDayOfMonth()).show();
            } catch (Exception ignored) { }
        });
        EditText title = field(panel, "Shift title", create ? "" : existing.optString("title"));
        EditText start = field(panel, "Start time (HH:mm)", create ? "08:00" : existing.optString("startTime", "08:00"));
        EditText end = field(panel, "End time (HH:mm)", create ? "16:00" : existing.optString("endTime", "16:00"));
        EditText notes = field(panel, "Notes", create ? "" : existing.optString("notes"));
        EditText color = field(panel, "Color (#RRGGBB)", create ? cal.optString("color", "#3b82f6") : existing.optString("color", "#3b82f6"));
        CheckBox allDay = new CheckBox(this);
        allDay.setText("All-day shift");
        allDay.setChecked(!create && existing.optBoolean("isAllDay"));
        panel.addView(allDay);

        List<JSONObject> presets = store.presets(calendarId);
        List<String> choices = new ArrayList<>();
        choices.add("Custom shift (no preset)");
        for (JSONObject p : presets) choices.add(p.optString("title", "Preset"));
        Spinner presetChoice = new Spinner(this);
        presetChoice.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, choices));
        panel.addView(presetChoice);
        boolean[] firstChoice = {true};
        presetChoice.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                if (firstChoice[0]) { firstChoice[0] = false; return; }
                if (position > 0 && position <= presets.size()) {
                    JSONObject p = presets.get(position - 1);
                    title.setText(p.optString("title"));
                    start.setText(p.optString("startTime", "08:00"));
                    end.setText(p.optString("endTime", "16:00"));
                    notes.setText(p.optString("notes"));
                    color.setText(p.optString("color", "#3b82f6"));
                    allDay.setChecked(p.optBoolean("isAllDay"));
                }
            }
            @Override public void onNothingSelected(AdapterView<?> parent) { }
        });
        if (stampOnly) {
            title.setEnabled(false);
            start.setEnabled(false);
            end.setEnabled(false);
            notes.setEnabled(false);
            color.setEnabled(false);
            allDay.setEnabled(false);
        }
        if (!create && existing.has("presetId")) {
            String chosen = existing.optString("presetId");
            for (int i = 0; i < presets.size(); i++)
                if (chosen.equals(presets.get(i).optString("id"))) presetChoice.setSelection(i + 1);
        }

        new AlertDialog.Builder(this)
            .setTitle(create ? "New shift (saved offline)" : "Edit shift (saved offline)")
            .setView(scroll)
            .setPositiveButton("Save", (dialog, which) -> {
                try {
                    LocalDate.parse(date.getText().toString().trim());
                    String chosenStart = start.getText().toString().trim();
                    String chosenEnd = end.getText().toString().trim();
                    if (!allDay.isChecked() && (!validTime(chosenStart) || !validTime(chosenEnd))) {
                        toast("Use 24-hour HH:mm times"); return;
                    }
                    String shiftTitle = title.getText().toString().trim();
                    if (shiftTitle.isEmpty()) { toast("Shift title is required"); return; }
                    int presetIndex = presetChoice.getSelectedItemPosition();
                    if (stampOnly && presetIndex == 0) { toast("Select an existing preset"); return; }
                    JSONObject obj = create ? new JSONObject() : new JSONObject(existing.toString());
                    obj.put("calendarId", calendarId);
                    obj.put("date", date.getText().toString().trim());
                    obj.put("title", shiftTitle);
                    obj.put("startTime", allDay.isChecked() ? "00:00" : chosenStart);
                    obj.put("endTime", allDay.isChecked() ? "23:59" : chosenEnd);
                    obj.put("notes", notes.getText().toString());
                    obj.put("color", color.getText().toString().trim());
                    obj.put("isAllDay", allDay.isChecked());
                    if (presetIndex > 0) obj.put("presetId", presets.get(presetIndex - 1).optString("id"));
                    if (create) store.create(obj);
                    else store.edit(obj);
                    refreshShifts();
                    message("Saved locally; waiting to sync");
                    syncNow();
                } catch (Exception ex) { toast("Could not save: " + ex.getMessage()); }
            })
            .setNegativeButton("Cancel", null).show();
    }

    private void confirmDelete(JSONObject shift) {
        if (shift.optBoolean("syncedFromExternal") ||
            (shift.has("externalSyncId") && !shift.isNull("externalSyncId"))) {
            toast("Externally synchronized shifts are read-only");
            return;
        }
        new AlertDialog.Builder(this).setTitle("Delete this shift?")
            .setMessage("The deletion is queued locally and sent to the server when connected.")
            .setPositiveButton("Delete", (d, w) -> {
                store.remove(shift.optString("id"));
                refreshShifts();
                message("Deletion queued");
                syncNow();
            }).setNegativeButton("Cancel", null).show();
    }

    private void resolveConflict(JSONObject shift) {
        String id = shift.optString("id");
        new AlertDialog.Builder(this).setTitle("Sync conflict")
            .setMessage(shift.optString("_offlineStatus").replace("conflict:", "") +
                "\n\nKeep server version discards local edits. Retry mine checks the latest server revision and attempts to upload your changes.")
            .setPositiveButton("Retry mine", (d, w) -> work.execute(() -> {
                String feedback;
                try {
                    String version = new SyncClient(base(), store, prefs).currentVersion(id);
                    store.retry(id, version);
                    feedback = "Conflict queued again";
                } catch (Exception ex) { feedback = "Retry failed: " + ex.getMessage(); }
                String result = feedback;
                ui.post(() -> { message(result); refreshShifts(); syncNow(); });
            }))
            .setNeutralButton("Keep server", (d, w) -> {
                store.discard(id);
                refreshShifts();
                syncNow();
            })
            .setNegativeButton("Cancel", null).show();
    }

    private void toast(String value) { Toast.makeText(this, value, Toast.LENGTH_LONG).show(); }

    @Override protected void onStart() {
        super.onStart();
        connectivity = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivity != null && networkCallback == null) {
            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network network) { ui.post(() -> syncNow()); }
            };
            try { connectivity.registerDefaultNetworkCallback(networkCallback); }
            catch (RuntimeException ignored) { networkCallback = null; }
        }
        if (!base().isEmpty()) syncNow();
    }

    @Override protected void onStop() {
        if (connectivity != null && networkCallback != null) {
            try { connectivity.unregisterNetworkCallback(networkCallback); }
            catch (RuntimeException ignored) { }
            networkCallback = null;
        }
        super.onStop();
    }

    @Override protected void onDestroy() {
        work.shutdown();
        store.close();
        super.onDestroy();
    }
}
