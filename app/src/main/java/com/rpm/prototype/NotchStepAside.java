package com.rpm.prototype;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.provider.Settings;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * UPI and bank apps block payments while an accessibility service installed from a file is on.
 * The notch turns its service off when one of them opens and back on once another app is in front.
 */
final class NotchStepAside {
    static final Set<String> PAYMENT_APPS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "com.google.android.apps.nbu.paisa.user",
            "net.one97.paytm",
            "com.phonepe.app",
            "in.org.npci.upiapp",
            "com.dreamplug.androidapp",
            "in.amazon.mShop.android.shopping",
            "com.mobikwik_new",
            "com.freecharge.android",
            "com.sbi.lotusintouch",
            "com.sbi.upi",
            "com.snapwork.hdfc",
            "com.csam.icici.bank.imobile",
            "com.axis.mobile",
            "com.msf.kbank.mobile",
            "com.bankofbaroda.mconnect",
            "com.fss.pnbpsp",
            "com.idfcfirstbank.optimus",
            "com.YesBank",
            "com.infrasofttech.indianbank",
            "com.canarabank.mobility",
            "com.unionbank.ecommerce.mobile.android",
            "com.fampay.in",
            "money.jupiter",
            "com.naviapp",
            "com.whatsapp.w4b.payments")));

    static final String PREFS = "notch";
    static final String PAUSED_FOR = "step_aside_for";
    static final String PAUSED_AT = "step_aside_at";

    /** The phone-lock prompt that GPay and Paytm open over themselves (measured on the S24 FE, 2026-11-20). */
    static final String UNLOCK_PROMPT = "com.android.settings.password.ConfirmDeviceCredentialActivity";

    /** A pause never lasts longer than this, even if the notch misses the payment app leaving. */
    static final long MAX_PAUSE_MS = 15 * 60_000L;

    private NotchStepAside() {}

    static boolean isPaymentApp(String pkg) {
        return pkg != null && PAYMENT_APPS.contains(pkg);
    }

    /** Come back once a screen other than a payment app, its unlock prompt, system chrome or RPM itself comes to the front. */
    static boolean shouldReturn(String pkg, String cls, String self) {
        if (pkg == null || pkg.isEmpty()) return false;
        if (isPaymentApp(pkg) || pkg.equals(self)) return false;
        return !isChrome(pkg, cls);
    }

    /** Whether the pause began longer ago than the limit allows. */
    static boolean overTime(long pausedAt, long now) {
        return pausedAt > 0 && now - pausedAt > MAX_PAUSE_MS;
    }

    /** Where the next usage query starts: an overlap with the last one, because Android stamps an event before it can be read. */
    static long queryFrom(long pausedAt, long lastQuery, long overlapMs) {
        return lastQuery == 0 ? pausedAt : Math.max(pausedAt, lastQuery - overlapMs);
    }

    /** Whether this service is in the enabled-services string. */
    static boolean contains(String enabled, String self) {
        if (enabled == null) return false;
        for (String s : enabled.split(":")) if (s.equalsIgnoreCase(self)) return true;
        return false;
    }

    /** System UI and the phone-lock prompt a payment app opens over itself never count as the app in front. */
    static boolean isChrome(String pkg, String cls) {
        if (pkg == null) return true;
        return pkg.equals("com.android.systemui") || pkg.equals("android") || (pkg.equals("com.android.settings") && UNLOCK_PROMPT.equals(cls));
    }

    /** The package and time of the last screen that came to the front in the past 15 minutes, ignoring system chrome and the unlock prompt. */
    static String[] front(Context c, long now) {
        UsageEvents events = c.getSystemService(UsageStatsManager.class).queryEvents(now - MAX_PAUSE_MS, now);
        UsageEvents.Event e = new UsageEvents.Event();
        String[] last = null;
        while (events.getNextEvent(e)) {
            if (e.getEventType() != UsageEvents.Event.ACTIVITY_RESUMED) continue;
            String pkg = e.getPackageName();
            if (isChrome(pkg, e.getClassName())) continue;
            last = new String[] {pkg, Long.toString(e.getTimeStamp())};
        }
        return last;
    }

    /** The enabled-services string with this service added once, keeping every other service. */
    static String withService(String enabled, String self) {
        if (enabled == null || enabled.isEmpty() || enabled.equals("null")) return self;
        return contains(enabled, self) ? enabled : enabled + ":" + self;
    }

    static String pausedFor(Context c) {
        return prefs(c).getString(PAUSED_FOR, null);
    }

    static long pausedAt(Context c) {
        return prefs(c).getLong(PAUSED_AT, 0);
    }

    static void markPaused(Context c, String pkg, long at) {
        prefs(c).edit().putString(PAUSED_FOR, pkg).putLong(PAUSED_AT, at).commit();
    }

    static void clear(Context c) {
        prefs(c).edit().remove(PAUSED_FOR).remove(PAUSED_AT).commit();
    }

    static String self(Context c) {
        return new ComponentName(c, NotchAccessibilityService.class).flattenToString();
    }

    static boolean isEnabled(Context c) {
        return contains(Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES), self(c));
    }

    static boolean canReturnByItself(Context c) {
        return c.checkSelfPermission(android.Manifest.permission.WRITE_SECURE_SETTINGS) == PackageManager.PERMISSION_GRANTED;
    }

    /** Turns RPM Notch back on in Android. Returns false when RPM may not write that setting. */
    static boolean turnServiceBackOn(Context c) {
        if (!canReturnByItself(c)) return false;
        String self = self(c);
        String enabled = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        try {
            Settings.Secure.putString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, withService(enabled, self));
            Settings.Secure.putInt(c.getContentResolver(), Settings.Secure.ACCESSIBILITY_ENABLED, 1);
            return true;
        } catch (SecurityException e) {
            return false;
        }
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
