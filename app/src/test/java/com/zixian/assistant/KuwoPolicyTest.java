package com.zixian.assistant;

import android.media.session.PlaybackState;
import org.junit.Test;
import static org.junit.Assert.*;

public final class KuwoPolicyTest {
    @Test public void onlyTheOfficialKuwoPackageCanBeControlled() {
        assertTrue(KuwoPolicy.owns("cn.kuwo.player"));
        assertFalse(KuwoPolicy.owns("com.tencent.qqmusic"));
        assertFalse(KuwoPolicy.owns("cn.kuwo.player.fake"));
        assertFalse(KuwoPolicy.owns(null));
    }
    @Test public void togglePausesPlayingAndBufferingSessionsAndResumesPausedOnes() {
        assertEquals("pause", KuwoPolicy.resolve("toggle", PlaybackState.STATE_PLAYING));
        assertEquals("pause", KuwoPolicy.resolve("toggle", PlaybackState.STATE_BUFFERING));
        assertEquals("pause", KuwoPolicy.resolve("toggle", PlaybackState.STATE_CONNECTING));
        assertEquals("play", KuwoPolicy.resolve("toggle", PlaybackState.STATE_PAUSED));
        assertEquals("play", KuwoPolicy.resolve("toggle", PlaybackState.STATE_STOPPED));
        assertEquals("next", KuwoPolicy.resolve("next", PlaybackState.STATE_PLAYING));
    }
    @Test public void playingKuwoSessionTakesPriorityOverItsPausedSession() {
        assertTrue(KuwoPolicy.priority(PlaybackState.STATE_PLAYING) > KuwoPolicy.priority(PlaybackState.STATE_PAUSED));
        assertTrue(KuwoPolicy.priority(PlaybackState.STATE_BUFFERING) > KuwoPolicy.priority(PlaybackState.STATE_PAUSED));
        assertTrue(KuwoPolicy.priority(PlaybackState.STATE_PAUSED) > KuwoPolicy.priority(PlaybackState.STATE_STOPPED));
    }
    @Test public void advertisedTransportActionsAreRespected() {
        assertEquals(PlaybackState.ACTION_SKIP_TO_QUEUE_ITEM, KuwoPolicy.flag("queue"));
        assertTrue(KuwoPolicy.supports(PlaybackState.ACTION_PLAY, "play"));
        assertFalse(KuwoPolicy.supports(PlaybackState.ACTION_PLAY, "pause"));
        assertTrue(KuwoPolicy.supports(PlaybackState.ACTION_PLAY_PAUSE, "play"));
        assertTrue(KuwoPolicy.supports(PlaybackState.ACTION_PLAY_PAUSE, "pause"));
        assertTrue(KuwoPolicy.supports(PlaybackState.ACTION_SKIP_TO_NEXT, "next"));
        assertFalse(KuwoPolicy.supports(PlaybackState.ACTION_SKIP_TO_NEXT, "previous"));
        assertTrue(KuwoPolicy.supports(PlaybackState.ACTION_SKIP_TO_PREVIOUS, "previous"));
        assertFalse(KuwoPolicy.supports(0, "queue"));
        assertTrue(KuwoPolicy.supports(PlaybackState.ACTION_SKIP_TO_QUEUE_ITEM, "queue"));
        assertFalse(KuwoPolicy.supports(Long.MAX_VALUE, "launch"));
    }
    @Test public void rejectsCommandsThatCouldLaunchOrControlAnotherApp() {
        for (String action : new String[]{"play", "pause", "toggle", "previous", "next", "queue"})
            assertTrue(KuwoPolicy.validAction(action));
        for (String action : new String[]{"open", "launch", "delete", "", "cn.other.player"})
            assertFalse(KuwoPolicy.validAction(action));
        assertFalse(KuwoPolicy.validAction(null));
    }
}
