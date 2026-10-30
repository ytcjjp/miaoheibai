package com.zixian.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.Toast;

public final class SystemMusicActivity extends Activity {
    private boolean awaitingOverlay;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) { finish(); return; }
        String action = getIntent().getAction();
        if ("setup".equals(action)) {
            if (!KuwoMusic.installed(this)) { toast("请先安装或启用酷我音乐"); finish(); return; }
            if (!KuwoMusic.access(this)) explainAccess();
            else { toast("酷我通知使用权已开启"); finish(); }
        } else if ("playlist".equals(action) || "open".equals(action)) {
            if (!KuwoMusic.installed(this)) { toast("请先安装或启用酷我音乐"); finish(); return; }
            if (!KuwoMusic.access(this)) explainAccess();
            else if (!Settings.canDrawOverlays(this)) explainOverlay();
            else showPlaylist();
        } else {
            if (!KuwoMusic.installed(this)) { toast("请先安装或启用酷我音乐"); finish(); return; }
            if (!KuwoMusic.access(this)) { explainAccess(); return; }
            String message = KuwoMusic.command(this, "play".equals(action) ? "play" : action, "", "");
            if (!message.isEmpty()) toast(message);
            CatWidget.updateAll(this); finish();
        }
    }
    private void explainAccess() {
        new AlertDialog.Builder(this).setTitle("连接酷我音乐")
                .setMessage("开启喵黑白的通知使用权后，可读取酷我的歌曲与播放列表，并在后台控制播放和切歌。")
                .setPositiveButton("去开启", (dialog, which) -> {
                    try {
                        Intent intent = new Intent(Build.VERSION.SDK_INT >= 30 ? Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS : Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                        if (Build.VERSION.SDK_INT >= 30) intent.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, KuwoMusic.listener(this).flattenToString());
                        startActivity(intent);
                    } catch (RuntimeException error) {
                        try { startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }
                        catch (RuntimeException ignored) { toast("请在系统设置中开启喵黑白的通知使用权"); }
                    }
                    finish();
                }).setNegativeButton("暂不", (dialog, which) -> finish()).setOnCancelListener(dialog -> finish()).show();
    }
    private void explainOverlay() {
        new AlertDialog.Builder(this).setTitle("开启悬浮播放列表")
                .setMessage("允许喵黑白显示在其他应用上层后，可在桌面和其他应用上方查看播放列表。")
                .setPositiveButton("去开启", (dialog, which) -> {
                    try {
                        awaitingOverlay = true;
                        startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
                    } catch (RuntimeException error) { toast("请在系统设置中开启显示在其他应用上层权限"); finish(); }
                }).setNegativeButton("暂不", (dialog, which) -> finish()).setOnCancelListener(dialog -> finish()).show();
    }
    @Override protected void onResume() {
        super.onResume();
        if (awaitingOverlay) {
            awaitingOverlay = false;
            if (Settings.canDrawOverlays(this)) showPlaylist(); else finish();
        }
    }
    private void showPlaylist() {
        try { startForegroundService(new Intent(this, MusicOverlayService.class).setAction("show")); }
        catch (RuntimeException error) { toast("播放列表未能打开，请重试"); }
        finish();
    }
    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); }
}
