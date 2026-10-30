package com.zixian.assistant;

final class KuwoPolicy {
    static final String PACKAGE = "cn.kuwo.player";
    private KuwoPolicy() { }

    static boolean owns(String packageName) { return PACKAGE.equals(packageName); }
    static boolean active(int state) { return state == 3 || state == 6 || state == 8; }
    static int priority(int state) { return state == 3 ? 3 : state == 6 || state == 8 ? 2 : state == 2 ? 1 : 0; }
    static boolean validAction(String action) {
        return "play".equals(action) || "pause".equals(action) || "toggle".equals(action)
                || "next".equals(action) || "previous".equals(action) || "queue".equals(action);
    }
    static String resolve(String action, int state) { return "toggle".equals(action) ? active(state) ? "pause" : "play" : action; }
    static long flag(String action) {
        switch (action) {
            case "play": return 4L;
            case "pause": return 2L;
            case "next": return 32L;
            case "previous": return 16L;
            case "queue": return 4096L;
            default: return 0L;
        }
    }
    static boolean supports(long actions, String action) {
        long mask = flag(action);
        if ("play".equals(action) || "pause".equals(action)) mask |= 512L;
        return mask != 0 && (actions & mask) != 0;
    }
}
