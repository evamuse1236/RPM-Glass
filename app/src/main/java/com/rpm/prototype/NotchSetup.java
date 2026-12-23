package com.rpm.prototype;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.content.SharedPreferences;
import android.service.notification.StatusBarNotification;

/** Starts the notch, or says so in the shade when it is on in RPM but Android does not let RPM appear on top. */
final class NotchSetup {
    static final String CHANNEL = "rpm_notch_setup";
    static final int ID = 0x4e0c;
    static final long AGAIN_AFTER_MS = 6 * 60 * 60 * 1000L;
    static final String TITLE = "The notch is off in Android";
    static final String TEXT = "Tap, then let RPM appear on top.";
    static final String DETAIL = "Tap, then let RPM appear on top. "
            + "Greyed out? Open App info, the menu, Allow restricted settings.";
    static final String APP_INFO = "App info";
    private static final String LAST_POSTED = "setup_posted_at";

    private NotchSetup() {}

    /** Post when the notch is wanted but Android does not allow it, unless it is showing or was posted in the last 6 hours. */
    static boolean shouldPost(boolean notchOn, boolean allowed, boolean showing, long lastPosted, long now) {
        return notchOn && !allowed && !showing && now - lastPosted >= AGAIN_AFTER_MS;
    }

    static void check(Context c) {
        try {
            NotchService.sync(c);
            NotificationManager n = c.getSystemService(NotificationManager.class);
            boolean notchOn = NotchController.enabled(c);
            SharedPreferences p = c.getSharedPreferences("notch", Context.MODE_PRIVATE);
            if (!notchOn || NotchService.allowed(c)) {
                n.cancel(ID);
                p.edit().remove(LAST_POSTED).apply();
                return;
            }
            long now = System.currentTimeMillis();
            if (!shouldPost(true, false, showing(n), p.getLong(LAST_POSTED, 0), now)) return;
            if (n.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "Notch setup", NotificationManager.IMPORTANCE_DEFAULT);
                ch.setDescription("Tells you when Android does not let the notch show.");
                n.createNotificationChannel(ch);
            }
            PendingIntent open = PendingIntent.getActivity(c, ID, NotchService.permissionIntent(c),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            n.notify(ID, new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_notification)
                    .setContentTitle(TITLE).setContentText(TEXT)
                    .setStyle(new Notification.BigTextStyle().bigText(DETAIL))
                    .setContentIntent(open)
                    .addAction(new Notification.Action.Builder(null, APP_INFO, PendingIntent.getActivity(c, ID + 1, appInfoIntent(c),
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build())
                    .setOnlyAlertOnce(true).setAutoCancel(true).build());
            p.edit().putLong(LAST_POSTED, now).apply();
        } catch (RuntimeException e) {
            NotchActions.log(c, "notch.setup", "failed", null);
        }
    }

    /** RPM's App info, where Android hides "Allow restricted settings" for apps installed from a file. */
    static Intent appInfoIntent(Context c) {
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", c.getPackageName(), null))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private static boolean showing(NotificationManager n) {
        for (StatusBarNotification s : n.getActiveNotifications()) if (s.getId() == ID) return true;
        return false;
    }
}
