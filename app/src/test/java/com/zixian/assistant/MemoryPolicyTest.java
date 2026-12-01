package com.zixian.assistant;

import org.junit.Test;
import java.util.Collections;
import static org.junit.Assert.*;

public class MemoryPolicyTest {
    @Test public void android10AndOldSupportedVersionsCanRequestCleanup() {
        assertTrue(MemoryPolicy.supportsOtherApps(26));
        assertTrue(MemoryPolicy.supportsOtherApps(29));
        assertTrue(MemoryPolicy.supportsOtherApps(33));
        assertFalse(MemoryPolicy.supportsOtherApps(25));
    }
    @Test public void android14AndNewerCannotTargetOtherPackages() {
        for (int sdk : new int[]{34,35,36,37}) assertFalse(MemoryPolicy.supportsOtherApps(sdk));
    }
    @Test public void excludesSelfSharedUidAndSystemApplications() {
        assertFalse(MemoryPolicy.selectable("self", 10001, 10001, false));
        assertFalse(MemoryPolicy.selectable("system", 10002, 10001, true));
        assertFalse(MemoryPolicy.selectable(null, 10002, 10001, false));
        assertTrue(MemoryPolicy.selectable("org.example.game", 10002, 10001, false));
    }
    @Test public void sharedUidCannotBypassAProtectedPackage() {
        assertTrue(MemoryPolicy.sharesProtection(new String[]{"org.example.game", "org.example.keyboard"}, Collections.singleton("org.example.keyboard")));
        assertFalse(MemoryPolicy.sharesProtection(new String[]{"org.example.game"}, Collections.singleton("org.example.keyboard")));
        assertFalse(MemoryPolicy.sharesProtection(null, Collections.emptySet()));
    }
    @Test public void reportsNegativeAndPositiveSnapshotChangesWithoutInventingFreedMemory() {
        assertEquals(-200L, MemoryPolicy.availableChange(1000, 800));
        assertEquals(200L, MemoryPolicy.availableChange(800, 1000));
        assertEquals(0L, MemoryPolicy.availableChange(800, 800));
    }
}
