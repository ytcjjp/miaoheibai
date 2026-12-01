package com.zixian.assistant;

import java.util.Set;

final class MemoryPolicy {
    private MemoryPolicy() { }
    static boolean supportsOtherApps(int sdk) { return sdk >= 26 && sdk < 34; }
    static boolean selectable(String name, int uid, int ownUid, boolean systemApp) {
        return name != null && !name.isEmpty() && uid != ownUid && !systemApp;
    }
    static boolean sharesProtection(String[] packages, Set<String> protectedPackages) {
        if (packages != null) for (String name : packages) if (protectedPackages.contains(name)) return true;
        return false;
    }
    static long availableChange(long before, long after) { return after - before; }
}
