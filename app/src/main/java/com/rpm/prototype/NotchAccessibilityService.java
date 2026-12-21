package com.rpm.prototype;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.view.accessibility.AccessibilityEvent;

/** Exists only to own a TYPE_ACCESSIBILITY_OVERLAY window at the camera. Reads no screen content. */
public final class NotchAccessibilityService extends AccessibilityService {
    /** Whether the person has turned RPM Notch on in Android's accessibility settings. */
    static boolean isOn(Context c) {
        String enabled = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName self = new ComponentName(c, NotchAccessibilityService.class);
        TextUtils.SimpleStringSplitter split = new TextUtils.SimpleStringSplitter(':');
        split.setString(enabled);
        for (String s : split) if (self.equals(ComponentName.unflattenFromString(s))) return true;
        return false;
    }

    static Intent settingsIntent() {
        return new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
    }

    private final NotchController notch = new NotchController(this);
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean steppingAside;
    private static final int FRONT_TRIES = 12;
    private static final long FRONT_RETRY_MS = 250;

    @Override
    protected void onServiceConnected() {
        NotchController.safely("service connected", notch::attach);
        NotchSetup.check(this);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        CharSequence pkg = event == null ? null : event.getPackageName();
        if (pkg != null && NotchStepAside.isPaymentApp(pkg.toString())) {
            stepAside(pkg.toString());
            return;
        }
        NotchController.safely("accessibility event", notch::onWindowEvent);
    }

    /** Payment apps refuse to pay while this service is on, so it turns itself off until another app is in front. */
    private void stepAside(String pkg) {
        stepAside(pkg, FRONT_TRIES);
    }

    private void stepAside(String pkg, int tries) {
        if (steppingAside) return;
        long at = System.currentTimeMillis();
        if (NotchReturnService.hasUsageAccess(this)) {
            // A late window event from a payment app that was just left must not pause the notch again.
            // Android may not have stamped the payment app's start yet, so look again for 3 s before giving up.
            String[] front;
            try {
                front = NotchStepAside.front(this, at);
            } catch (RuntimeException e) {
                front = null;
            }
            if (front == null || !front[0].equals(pkg)) {
                handler.removeCallbacksAndMessages(null);
                if (tries > 1) handler.postDelayed(() -> stepAside(pkg, tries - 1), FRONT_RETRY_MS);
                else NotchActions.log(this, "notch.step_aside", "skipped", NotchActions.payload("for", pkg, "front", front == null ? "" : front[0]));
                return;
            }
            at = Long.parseLong(front[1]);
        }
        handler.removeCallbacksAndMessages(null);
        steppingAside = true;
        NotchStepAside.markPaused(this, pkg, at);
        NotchActions.log(this, "notch.step_aside", "paused", NotchActions.payload("for", pkg));
        NotchReturnService.start(this, pkg);
        NotchController.safely("step aside", notch::detach);
        disableSelf();
    }

    @Override
    public void onInterrupt() {}

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        NotchController.safely("configuration changed", notch::refreshEnvironment);
    }

    @Override
    public boolean onUnbind(Intent intent) {
        handler.removeCallbacksAndMessages(null);
        NotchController.safely("unbind", notch::detach);
        NotchSetup.check(this);
        return true;
    }

    @Override
    public void onRebind(Intent intent) {
        NotchController.safely("rebind", notch::attach);
    }
}
