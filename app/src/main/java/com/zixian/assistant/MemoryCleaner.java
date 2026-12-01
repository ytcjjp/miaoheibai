package com.zixian.assistant;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.VpnService;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Telephony;
import android.telecom.TelecomManager;
import android.view.accessibility.AccessibilityManager;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

final class MemoryCleaner {
    private static final AtomicBoolean BUSY = new AtomicBoolean();
    private static volatile String lastResult = "null";
    private static long lastFinished;
    private MemoryCleaner() { }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("memory-assistant", Context.MODE_PRIVATE);
    }
    private static Set<String> protectedApps(Context context) {
        return new HashSet<>(prefs(context).getStringSet("protected", new HashSet<>(Arrays.asList(
                "com.tencent.mm", "com.tencent.mobileqq"))));
    }
    private static void add(Map<String, String> roles, String name, String reason) {
        if (name != null && !name.isEmpty()) roles.put(name, reason);
    }
    private static Map<String, String> automatic(Context context) {
        Map<String, String> roles = new HashMap<>();
        add(roles, context.getPackageName(), "喵黑白");
        add(roles, "cn.kuwo.player", "酷我音乐");
        PackageManager pm = context.getPackageManager();
        List<ResolveInfo> homes = pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0);
        for (ResolveInfo home : homes) if (home.activityInfo != null) add(roles, home.activityInfo.packageName, "桌面");
        InputMethodManager input = context.getSystemService(InputMethodManager.class);
        if (input != null) {
            List<InputMethodInfo> methods = input.getEnabledInputMethodList();
            if (methods != null) for (InputMethodInfo method : methods) add(roles, method.getPackageName(), "已启用的输入法");
        }
        add(roles, Telephony.Sms.getDefaultSmsPackage(context), "默认短信");
        TelecomManager telecom = context.getSystemService(TelecomManager.class);
        if (telecom != null) add(roles, telecom.getDefaultDialerPackage(), "默认电话");
        AccessibilityManager accessibility = context.getSystemService(AccessibilityManager.class);
        if (accessibility != null) for (AccessibilityServiceInfo service : accessibility.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
            if (service.getResolveInfo() != null && service.getResolveInfo().serviceInfo != null)
                add(roles, service.getResolveInfo().serviceInfo.packageName, "已启用的辅助功能");
        }
        for (ResolveInfo vpn : pm.queryIntentServices(new Intent(VpnService.SERVICE_INTERFACE), 0)) {
            if (vpn.serviceInfo != null) add(roles, vpn.serviceInfo.packageName, "VPN 应用");
        }
        return roles;
    }
    private static JSONArray applications(Context context) throws Exception {
        PackageManager pm = context.getPackageManager();
        Map<String, String> roles = automatic(context);
        Set<String> chosen = protectedApps(context), allProtected = new HashSet<>(chosen);
        allProtected.addAll(roles.keySet());
        Map<String, ApplicationInfo> visible = new TreeMap<>();
        for (ResolveInfo resolved : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            if (resolved.activityInfo == null || resolved.activityInfo.applicationInfo == null) continue;
            ApplicationInfo app = resolved.activityInfo.applicationInfo;
            boolean system = (app.flags & (ApplicationInfo.FLAG_SYSTEM | ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0;
            if (MemoryPolicy.selectable(app.packageName, app.uid, context.getApplicationInfo().uid, system)) visible.put(app.packageName, app);
        }
        List<JSONObject> rows = new ArrayList<>();
        for (ApplicationInfo app : visible.values()) {
            String reason = roles.getOrDefault(app.packageName, "");
            if (reason.isEmpty() && !chosen.contains(app.packageName)
                    && MemoryPolicy.sharesProtection(pm.getPackagesForUid(app.uid), allProtected)) reason = "与受保护应用共享进程身份";
            rows.add(new JSONObject().put("packageName", app.packageName).put("label", pm.getApplicationLabel(app).toString())
                    .put("automatic", !reason.isEmpty()).put("reason", reason)
                    .put("protected", !reason.isEmpty() || chosen.contains(app.packageName)));
        }
        Collections.sort(rows, (a, b) -> a.optString("label").compareToIgnoreCase(b.optString("label")));
        JSONArray result = new JSONArray(); for (JSONObject row : rows) result.put(row); return result;
    }
    static JSONObject snapshot(Context context) throws Exception {
        ActivityManager manager = context.getSystemService(ActivityManager.class);
        if (manager == null) throw new IllegalStateException("系统未提供内存信息");
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo(); manager.getMemoryInfo(info);
        return new JSONObject().put("total", info.totalMem).put("available", info.availMem).put("lowMemory", info.lowMemory)
                .put("sdk", Build.VERSION.SDK_INT).put("android", Build.VERSION.RELEASE)
                .put("kernel", System.getProperty("os.version", "未知"))
                .put("managerAvailable", managerIntent(context).getComponent() != null)
                .put("supported", MemoryPolicy.supportsOtherApps(Build.VERSION.SDK_INT)).put("busy", BUSY.get())
                .put("result", "null".equals(lastResult) ? JSONObject.NULL : new JSONObject(lastResult));
    }
    static JSONObject appList(Context context) throws Exception {
        return new JSONObject().put("apps", applications(context)).put("protectedPackages", new JSONArray(protectedApps(context)));
    }
    static JSONObject saveProtection(Context context, String raw) throws Exception {
        if (BUSY.get()) throw new IllegalStateException("请等本次清理结束后再修改保护名单");
        JSONArray values = new JSONArray(raw);
        if (values.length() > 1000) throw new IllegalArgumentException("保护名单过长");
        Set<String> selected = new HashSet<>();
        for (int i = 0; i < values.length(); i++) {
            String name = values.getString(i);
            if (name.length() > 240 || !name.matches("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+")) throw new IllegalArgumentException("应用名称无效");
            selected.add(name);
        }
        if (!prefs(context).edit().putStringSet("protected", selected).commit()) throw new IllegalStateException("保护名单保存失败");
        return appList(context);
    }
    static JSONObject clean(Context context) throws Exception {
        if (!MemoryPolicy.supportsOtherApps(Build.VERSION.SDK_INT)) throw new IllegalStateException("此安卓版本请使用系统管家清理");
        if (!BUSY.compareAndSet(false, true)) throw new IllegalStateException("正在清理，请稍候");
        try {
            if (lastFinished > 0 && SystemClock.elapsedRealtime() - lastFinished < 5000) throw new IllegalStateException("刚刚已清理，请稍后再试");
            JSONObject before = snapshot(context);
            JSONArray apps = applications(context); int requested = 0, skipped = 0, failed = 0;
            ActivityManager manager = context.getSystemService(ActivityManager.class);
            for (int i = 0; i < apps.length(); i++) {
                if (Thread.currentThread().isInterrupted()) break;
                JSONObject app = apps.getJSONObject(i);
                if (app.getBoolean("protected")) { skipped++; continue; }
                try { manager.killBackgroundProcesses(app.getString("packageName")); requested++; }
                catch (RuntimeException ignored) { failed++; }
            }
            SystemClock.sleep(1200);
            JSONObject after = snapshot(context);
            lastResult = new JSONObject().put("at", System.currentTimeMillis()).put("requested", requested).put("skipped", skipped).put("failed", failed)
                    .put("before", before.getLong("available")).put("after", after.getLong("available"))
                    .put("change", MemoryPolicy.availableChange(before.getLong("available"), after.getLong("available"))).toString();
            lastFinished = SystemClock.elapsedRealtime();
        } finally { BUSY.set(false); }
        return snapshot(context);
    }
    static Intent managerIntent(Context context) {
        String[] packages = {"com.miui.securitycenter", "com.huawei.systemmanager", "com.coloros.safecenter", "com.oplus.safecenter", "com.iqoo.secure", "com.samsung.android.lool"};
        for (String name : packages) {
            try {
                Intent intent = context.getPackageManager().getLaunchIntentForPackage(name);
                if (intent != null) return intent;
            } catch (RuntimeException ignored) { }
        }
        return new Intent(android.provider.Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS);
    }
}
