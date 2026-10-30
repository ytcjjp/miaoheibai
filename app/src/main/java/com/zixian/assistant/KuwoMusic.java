package com.zixian.assistant;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.media.AudioManager;
import android.media.MediaDescription;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.TextUtils;
import android.view.KeyEvent;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

final class KuwoMusic {
    private KuwoMusic() { }
    static ComponentName listener(Context context) { return new ComponentName(context, KuwoNotificationListener.class); }
    static boolean access(Context context) {
        if (Build.VERSION.SDK_INT >= 27)
            return context.getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(listener(context));
        String enabled = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
        if (enabled != null) for (String value : enabled.split(":"))
            if (listener(context).equals(ComponentName.unflattenFromString(value))) return true;
        return false;
    }
    static boolean installed(Context context) {
        try { return context.getPackageManager().getApplicationInfo(KuwoPolicy.PACKAGE, 0).enabled; }
        catch (PackageManager.NameNotFoundException error) { return false; }
    }
    static MediaController controller(Context context) {
        if (!access(context)) return null;
        try {
            List<MediaController> sessions = context.getSystemService(MediaSessionManager.class).getActiveSessions(listener(context));
            MediaController best = null;
            int priority = -1;
            for (MediaController candidate : sessions) {
                if (!KuwoPolicy.owns(candidate.getPackageName())) continue;
                PlaybackState state = candidate.getPlaybackState();
                int score = KuwoPolicy.priority(state == null ? 0 : state.getState());
                if (score > priority) { best = candidate; priority = score; }
            }
            return best;
        } catch (SecurityException unavailable) { return null; }
    }
    // Session identity stays stable when Android returns a fresh controller wrapper.
    static String token(MediaController controller) { return Integer.toHexString(controller.getSessionToken().hashCode()); }
    static String text(CharSequence value, String fallback) {
        String result = value == null ? "" : value.toString().trim();
        return result.isEmpty() ? fallback : result.substring(0, Math.min(200, result.length()));
    }
    static JSONObject snapshot(Context context) {
        JSONObject result = new JSONObject();
        try {
            boolean installed = installed(context), access = access(context);
            AudioManager audio = context.getSystemService(AudioManager.class);
            int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            result.put("installed", installed).put("access", access).put("overlay", Settings.canDrawOverlays(context))
                    .put("title", "酷我音乐").put("artist", "").put("queue", new JSONArray())
                    .put("queueToken", "").put("canSkip", false).put("canPlay", installed && access)
                    .put("canPause", false).put("canNext", false).put("canPrevious", false)
                    .put("volume", max == 0 ? 0 : Math.round(100f * audio.getStreamVolume(AudioManager.STREAM_MUSIC) / max));
            MediaController controller = installed && access ? controller(context) : null;
            if (controller == null) {
                return result.put("status", !installed ? "not_installed" : !access ? "need_access" : "disconnected")
                        .put("message", !installed ? "请先安装或启用酷我音乐" : !access ? "请开启通知使用权以连接酷我"
                                : "酷我尚未连接，可点击播放尝试后台恢复")
                        .put("queueMessage", "连接酷我后显示当前播放列表");
            }
            PlaybackState state = controller.getPlaybackState();
            int status = state == null ? 0 : state.getState();
            long actions = state == null ? 0 : state.getActions();
            MediaMetadata metadata = controller.getMetadata();
            if (metadata != null) {
                MediaDescription description = metadata.getDescription();
                result.put("title", text(description.getTitle(), "酷我音乐"))
                        .put("artist", text(description.getSubtitle(), ""));
            }
            result.put("status", status == PlaybackState.STATE_PLAYING ? "playing"
                    : status == PlaybackState.STATE_BUFFERING || status == PlaybackState.STATE_CONNECTING ? "loading"
                    : status == PlaybackState.STATE_PAUSED ? "paused" : "stopped");
            result.put("message", status == PlaybackState.STATE_ERROR ? text(state.getErrorMessage(), "酷我播放失败，请重试") : "")
                    .put("queueToken", token(controller)).put("canPlay", KuwoPolicy.supports(actions, "play"))
                    .put("canPause", KuwoPolicy.supports(actions, "pause"))
                    .put("canNext", KuwoPolicy.supports(actions, "next"))
                    .put("canPrevious", KuwoPolicy.supports(actions, "previous"))
                    .put("canSkip", KuwoPolicy.supports(actions, "queue"));
            List<MediaSession.QueueItem> queue = controller.getQueue();
            JSONArray items = new JSONArray();
            if (queue != null) for (MediaSession.QueueItem item : queue) {
                if (item == null || item.getQueueId() == MediaSession.QueueItem.UNKNOWN_ID) continue;
                MediaDescription description = item.getDescription();
                items.put(new JSONObject().put("id", Long.toString(item.getQueueId()))
                        .put("title", text(description.getTitle(), "未命名歌曲"))
                        .put("artist", text(description.getSubtitle(), ""))
                        .put("current", state != null && state.getActiveQueueItemId() == item.getQueueId()));
                if (items.length() == 200) break;
            }
            String queueMessage = items.length() == 0 ? "酷我未向系统提供播放列表，仍可使用播放和切歌按钮"
                    : !result.getBoolean("canSkip") ? "酷我未开放列表点歌，可使用上下曲切换" : "";
            if (queue != null && queue.size() > 200) queueMessage += (queueMessage.isEmpty() ? "" : " · ") + "仅显示前 200 首";
            result.put("queue", items).put("queueMessage", queueMessage);
        } catch (Exception error) {
            try { result.put("status", "disconnected").put("message", "酷我连接已失效，请刷新后重试"); }
            catch (Exception ignored) { }
        }
        return result;
    }
    static String command(Context context, String action, String queueId, String queueToken) {
        if (!KuwoPolicy.validAction(action)) return "不支持这个音乐操作";
        if (!installed(context)) return "请先安装或启用酷我音乐";
        if (!access(context)) return "请在连接设置中开启喵黑白的通知使用权";
        context.stopService(new Intent(context, BgmService.class));
        try {
            MediaController controller = controller(context);
            if (controller == null) {
                if (("play".equals(action) || "toggle".equals(action)) && resumeWithMediaButton(context))
                    return "已向酷我发送播放请求，等待后台连接";
                return "酷我尚未建立播放会话，请先在酷我播放一首歌；强制停止后无法直接恢复";
            }
            PlaybackState state = controller.getPlaybackState();
            String resolved = KuwoPolicy.resolve(action, state == null ? 0 : state.getState());
            if (state == null || !KuwoPolicy.supports(state.getActions(), resolved)) return "酷我当前未开放这个控制操作";
            MediaController.TransportControls controls = controller.getTransportControls();
            switch (resolved) {
                case "play": controls.play(); break;
                case "pause": controls.pause(); break;
                case "next": controls.skipToNext(); break;
                case "previous": controls.skipToPrevious(); break;
                case "queue":
                    if (!token(controller).equals(queueToken)) return "播放列表已变化，请刷新后重试";
                    long id = Long.parseLong(queueId);
                    boolean found = false;
                    List<MediaSession.QueueItem> queue = controller.getQueue();
                    if (queue != null) for (MediaSession.QueueItem item : queue)
                        if (item != null && item.getQueueId() == id) { found = true; break; }
                    if (!found || id == MediaSession.QueueItem.UNKNOWN_ID) return "这首歌已不在当前播放列表";
                    controls.skipToQueueItem(id);
                    break;
                default: return "不支持这个音乐操作";
            }
            return "";
        } catch (Exception error) { return "酷我控制未完成，请刷新连接后重试"; }
    }
    private static boolean resumeWithMediaButton(Context context) {
        Intent intent = new Intent(Intent.ACTION_MEDIA_BUTTON).setPackage(KuwoPolicy.PACKAGE);
        for (ResolveInfo info : context.getPackageManager().queryBroadcastReceivers(intent, 0)) {
            ActivityInfo receiver = info.activityInfo;
            if (receiver == null || !KuwoPolicy.owns(receiver.packageName) || !receiver.enabled || !receiver.exported) continue;
            if (!TextUtils.isEmpty(receiver.permission)
                    && context.checkSelfPermission(receiver.permission) != PackageManager.PERMISSION_GRANTED) continue;
            intent.setComponent(new ComponentName(receiver.packageName, receiver.name));
            long now = SystemClock.uptimeMillis();
            intent.putExtra(Intent.EXTRA_KEY_EVENT, new KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY, 0));
            context.sendBroadcast(intent);
            intent.putExtra(Intent.EXTRA_KEY_EVENT, new KeyEvent(now, now + 1, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PLAY, 0));
            context.sendBroadcast(intent);
            return true;
        }
        return false;
    }
    static JSONObject volume(Context context, int percent) {
        AudioManager audio = context.getSystemService(AudioManager.class);
        int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(max * Math.max(0, Math.min(100, percent)) / 100f), 0);
        return snapshot(context);
    }
}
