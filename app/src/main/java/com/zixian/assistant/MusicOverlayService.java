package com.zixian.assistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.Context;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MusicOverlayService extends Service {
    private static final int NOTIFICATION = 84;
    private static final String CHANNEL = "kuwo_playlist";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private WindowManager manager;
    private WindowManager.LayoutParams params;
    private View panel;
    private TextView title, status, empty;
    private LinearLayout rows;
    private ImageButton play, previous, next;
    private Button setup;
    private String queueSignature = "";
    private final Runnable refresh = new Runnable() {
        @Override public void run() {
            if (!Settings.canDrawOverlays(MusicOverlayService.this)) { stopSelf(); return; }
            render();
            handler.postDelayed(this, 1000);
        }
    };
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || "close".equals(intent.getAction()) || !Settings.canDrawOverlays(this)) {
            stopSelf(); return START_NOT_STICKY;
        }
        NotificationManager notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "酷我悬浮播放列表", NotificationManager.IMPORTANCE_LOW));
        PendingIntent close = PendingIntent.getService(this, 84, new Intent(this, MusicOverlayService.class).setAction("close"),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.music_notification)
                .setContentTitle("酷我播放列表").setContentText("悬浮窗已打开")
                .setOngoing(true).setOnlyAlertOnce(true).addAction(R.drawable.bgm_icon_stop, "关闭悬浮窗", close).build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(NOTIFICATION, notification);
        if (panel == null) {
            try { show(); }
            catch (RuntimeException failure) { Toast.makeText(this, "悬浮窗未能打开，请检查显示在其他应用上层权限", Toast.LENGTH_LONG).show(); stopSelf(); }
        }
        handler.removeCallbacks(refresh);
        if (panel != null) handler.post(refresh);
        return START_NOT_STICKY;
    }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private TextView text(int size, int color) {
        TextView view = new TextView(this); view.setTextSize(size); view.setTextColor(color);
        return view;
    }
    private ImageButton icon(int resource, String label, Runnable action) {
        ImageButton button = new ImageButton(this);
        button.setImageResource(resource); button.setContentDescription(label);
        button.setBackgroundResource(R.drawable.cat_bubble); button.setPadding(dp(13), dp(13), dp(13), dp(13));
        button.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
        button.setOnClickListener(view -> action.run());
        return button;
    }
    private void show() {
        manager = getSystemService(WindowManager.class);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(12), dp(16), dp(16)); root.setBackgroundResource(R.drawable.music_overlay_background);
        root.setElevation(dp(10));
        LinearLayout header = new LinearLayout(this); header.setGravity(Gravity.CENTER_VERTICAL);
        TextView heading = new DragTitle(this); heading.setTextSize(17); heading.setTextColor(0xff3d3435);
        heading.setText("酷我播放列表"); heading.setTypeface(null, Typeface.BOLD); heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setContentDescription("拖动播放列表");
        header.addView(heading, new LinearLayout.LayoutParams(0, dp(44), 1));
        header.addView(icon(R.drawable.music_icon_close, "关闭播放列表", this::stopSelf), new LinearLayout.LayoutParams(dp(44), dp(44)));
        root.addView(header);
        title = text(16, 0xff3d3435); title.setMaxLines(2); title.setPadding(0, dp(12), 0, dp(4)); root.addView(title);
        status = text(12, 0xff8a7d7b); status.setMaxLines(3); root.addView(status);
        LinearLayout controls = new LinearLayout(this); controls.setGravity(Gravity.CENTER);
        previous = icon(R.drawable.bgm_icon_next, "上一首", () -> command("previous", "", "")); previous.setRotation(180);
        play = icon(R.drawable.bgm_icon_play, "播放", () -> command("toggle", "", ""));
        next = icon(R.drawable.bgm_icon_next, "下一首", () -> command("next", "", ""));
        for (ImageButton button : new ImageButton[]{previous, play, next}) {
            LinearLayout.LayoutParams layout = new LinearLayout.LayoutParams(dp(48), dp(48));
            layout.setMargins(dp(9), dp(12), dp(9), dp(12)); controls.addView(button, layout);
        }
        root.addView(controls);
        setup = new Button(this); setup.setText("连接设置"); setup.setAllCaps(false);
        setup.setOnClickListener(view -> startActivity(new Intent(this, SystemMusicActivity.class).setAction("setup").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
        root.addView(setup, new LinearLayout.LayoutParams(-1, dp(44)));
        empty = text(13, 0xff8a7d7b); empty.setPadding(0, dp(12), 0, dp(12)); root.addView(empty);
        ScrollView scroll = new ScrollView(this); scroll.setFillViewport(false);
        rows = new LinearLayout(this); rows.setOrientation(LinearLayout.VERTICAL); scroll.addView(rows);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        int width = getResources().getDisplayMetrics().widthPixels, height = getResources().getDisplayMetrics().heightPixels;
        params = new WindowManager.LayoutParams(Math.min(dp(400), width - dp(24)), Math.min(dp(600), Math.round(height * .8f)),
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL, PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.START; params.x = (width - params.width) / 2; params.y = Math.max(dp(24), (height - params.height) / 3);
        heading.setOnTouchListener(new View.OnTouchListener() {
            float downX, downY; int startX, startY;
            @Override public boolean onTouch(View view, MotionEvent event) {
                if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
                    downX = event.getRawX(); downY = event.getRawY(); startX = params.x; startY = params.y; return true;
                }
                if (event.getActionMasked() == MotionEvent.ACTION_MOVE) {
                    params.x = startX + Math.round(event.getRawX() - downX); params.y = startY + Math.round(event.getRawY() - downY);
                    clamp(); manager.updateViewLayout(panel, params); return true;
                }
                if (event.getActionMasked() == MotionEvent.ACTION_UP) { view.performClick(); return true; }
                return false;
            }
        });
        manager.addView(root, params); panel = root;
    }
    private void command(String action, String id, String token) {
        String error = KuwoMusic.command(this, action, id, token);
        if (!error.isEmpty()) Toast.makeText(this, error, Toast.LENGTH_LONG).show();
        handler.postDelayed(this::render, 250);
    }
    private void render() {
        if (panel == null) return;
        JSONObject state = KuwoMusic.snapshot(this);
        title.setText(state.optString("title", "酷我音乐"));
        boolean active = "playing".equals(state.optString("status")) || "loading".equals(state.optString("status"));
        status.setText(state.optString("message").isEmpty() ? state.optString("artist") + (active ? " · 播放中" : " · 已暂停") : state.optString("message"));
        play.setImageResource(active ? R.drawable.bgm_icon_pause : R.drawable.bgm_icon_play);
        play.setContentDescription(active ? "暂停" : "播放");
        play.setEnabled(state.optBoolean(active ? "canPause" : "canPlay"));
        previous.setEnabled(state.optBoolean("canPrevious")); next.setEnabled(state.optBoolean("canNext"));
        setup.setVisibility(state.optBoolean("access") ? View.GONE : View.VISIBLE);
        JSONArray queue = state.optJSONArray("queue"); if (queue == null) queue = new JSONArray();
        String message = state.optString("queueMessage");
        empty.setText(message); empty.setVisibility(message.isEmpty() ? View.GONE : View.VISIBLE);
        String signature = state.optString("queueToken") + state.optBoolean("canSkip") + queue.toString();
        if (signature.equals(queueSignature)) return;
        queueSignature = signature;
        rows.removeAllViews();
        final String token = state.optString("queueToken");
        for (int i = 0; i < queue.length(); i++) {
            JSONObject item = queue.optJSONObject(i); if (item == null) continue;
            LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.VERTICAL);
            row.setPadding(dp(12), dp(12), dp(12), dp(12));
            if (item.optBoolean("current")) row.setBackgroundResource(R.drawable.cat_bubble);
            TextView name = text(14, item.optBoolean("current") ? 0xffc76057 : 0xff3d3435);
            name.setText(item.optString("title")); name.setMaxLines(2); row.addView(name);
            TextView artist = text(11, 0xff8a7d7b); artist.setText(item.optString("artist")); row.addView(artist);
            row.setContentDescription(item.optString("title") + (item.optBoolean("current") ? "，当前歌曲" : ""));
            if (state.optBoolean("canSkip")) {
                row.setOnClickListener(view -> command("queue", item.optString("id"), token));
                row.setFocusable(true); row.setMinimumHeight(dp(52));
            }
            rows.addView(row, new LinearLayout.LayoutParams(-1, -2));
        }
    }
    private void clamp() {
        int width = getResources().getDisplayMetrics().widthPixels, height = getResources().getDisplayMetrics().heightPixels;
        params.x = Math.max(0, Math.min(params.x, width - params.width)); params.y = Math.max(0, Math.min(params.y, height - params.height));
    }
    private static final class DragTitle extends TextView {
        DragTitle(Context context) { super(context); }
        @Override public boolean performClick() { return super.performClick(); }
    }
    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (panel == null) return;
        params.width = Math.min(dp(400), getResources().getDisplayMetrics().widthPixels - dp(24));
        params.height = Math.min(dp(600), Math.round(getResources().getDisplayMetrics().heightPixels * .8f));
        clamp(); manager.updateViewLayout(panel, params);
    }
    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (panel != null) {
            try { manager.removeView(panel); } catch (IllegalArgumentException alreadyRemoved) { }
            panel = null;
        }
        stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
