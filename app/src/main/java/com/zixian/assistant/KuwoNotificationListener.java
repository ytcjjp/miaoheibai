package com.zixian.assistant;

import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.ArrayList;
import java.util.List;

public final class KuwoNotificationListener extends NotificationListenerService {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<MediaController> watched = new ArrayList<>();
    private final Runnable refresh = () -> CatWidget.updateAll(this);
    private final MediaSessionManager.OnActiveSessionsChangedListener sessions = ignored -> watch();
    private final MediaController.Callback callback = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState state) { changed(); }
        @Override public void onMetadataChanged(MediaMetadata metadata) { changed(); }
        @Override public void onQueueChanged(List<MediaSession.QueueItem> queue) { changed(); }
        @Override public void onSessionDestroyed() { handler.post(KuwoNotificationListener.this::watch); }
    };
    @Override public void onListenerConnected() {
        try { getSystemService(MediaSessionManager.class).addOnActiveSessionsChangedListener(sessions, KuwoMusic.listener(this), handler); }
        catch (SecurityException ignored) { }
        watch();
    }
    private void watch() {
        for (MediaController controller : watched) controller.unregisterCallback(callback);
        watched.clear();
        try {
            for (MediaController controller : getSystemService(MediaSessionManager.class).getActiveSessions(KuwoMusic.listener(this))) {
                if (!KuwoPolicy.owns(controller.getPackageName())) continue;
                watched.add(controller);
                controller.registerCallback(callback, handler);
            }
        } catch (SecurityException ignored) { }
        changed();
    }
    private void changed() {
        handler.removeCallbacks(refresh);
        handler.postDelayed(refresh, 150);
    }
    @Override public void onNotificationPosted(StatusBarNotification notification) {
        if (KuwoPolicy.owns(notification.getPackageName())) handler.post(this::watch);
    }
    @Override public void onNotificationRemoved(StatusBarNotification notification) {
        if (KuwoPolicy.owns(notification.getPackageName())) changed();
    }
    @Override public void onListenerDisconnected() { cleanup(); CatWidget.updateAll(this); }
    private void cleanup() {
        handler.removeCallbacksAndMessages(null);
        getSystemService(MediaSessionManager.class).removeOnActiveSessionsChangedListener(sessions);
        for (MediaController controller : watched) controller.unregisterCallback(callback);
        watched.clear();
    }
    @Override public void onDestroy() { cleanup(); super.onDestroy(); }
}
