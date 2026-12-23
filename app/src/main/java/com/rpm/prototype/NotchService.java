package com.rpm.prototype;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.IBinder;
import android.provider.Settings;

/**
 * Keeps the notch over other apps while it is on in RPM. It draws ordinary app overlays: an accessibility service at the
 * camera makes Paytm refuse to pay.
 */
public final class NotchService extends Service {
    private static final String CHANNEL = "rpm_notch";
    private static final int ID = 0x4e0e;

    private NotchController notch;

    /** Whether Android lets RPM appear on top of other apps. */
    static boolean allowed(Context c) {
        return Settings.canDrawOverlays(c);
    }

    static Intent permissionIntent(Context c) {
        return new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.fromParts("package", c.getPackageName(), null));
    }

    /** Runs the service exactly while the notch is on in RPM and allowed in Android. */
    static void sync(Context c) {
        Intent service = new Intent(c, NotchService.class);
        if (NotchController.enabled(c) && allowed(c)) c.startForegroundService(service);
        else c.stopService(service);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "Notch", NotificationManager.IMPORTANCE_LOW));
        startForeground(ID, new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("The notch is on").setContentIntent(CompanionAlerts.open(this, 0)).setOngoing(true).build());
        if (!NotchController.enabled(this) || !allowed(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (notch == null) {
            notch = new NotchController(this);
            NotchController.safely("service started", notch::attach);
        }
        return START_STICKY;
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (notch != null) NotchController.safely("configuration changed", notch::refreshEnvironment);
    }

    @Override
    public void onDestroy() {
        if (notch != null) NotchController.safely("service stopped", notch::detach);
        notch = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
