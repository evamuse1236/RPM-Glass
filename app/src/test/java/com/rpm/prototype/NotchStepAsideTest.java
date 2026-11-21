package com.rpm.prototype;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.junit.Test;

public class NotchStepAsideTest {
    private static final String SELF = "com.rpm.prototype";
    private static final String SERVICE = "com.rpm.prototype/com.rpm.prototype.NotchAccessibilityService";

    private static String source(String path) throws Exception {
        return new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8);
    }

    @Test
    public void gpayAndPaytmMakeTheNotchStepAside() {
        assertTrue(NotchStepAside.isPaymentApp("com.google.android.apps.nbu.paisa.user"));
        assertTrue(NotchStepAside.isPaymentApp("net.one97.paytm"));
        assertTrue(NotchStepAside.isPaymentApp("com.phonepe.app"));
        assertFalse(NotchStepAside.isPaymentApp("com.whatsapp"));
        assertFalse(NotchStepAside.isPaymentApp(null));
    }

    @Test
    public void theNotchComesBackOnlyWhenAnotherAppIsInFront() {
        assertFalse("still paying", NotchStepAside.shouldReturn("net.one97.paytm", "net.one97.paytm.oauth.activity.AppLockIntermediateActivity", SELF));
        assertFalse("the phone-lock prompt GPay and Paytm open", NotchStepAside.shouldReturn("com.android.settings", NotchStepAside.UNLOCK_PROMPT, SELF));
        assertFalse("System UI", NotchStepAside.shouldReturn("com.android.systemui", "x", SELF));
        assertFalse("nothing known yet", NotchStepAside.shouldReturn(null, null, SELF));
        assertFalse("RPM itself", NotchStepAside.shouldReturn(SELF, "x", SELF));
        assertTrue("home screen", NotchStepAside.shouldReturn("com.sec.android.app.launcher", "com.android.launcher3.uioverlay.UioverlayActivity", SELF));
        assertTrue("the rest of Settings", NotchStepAside.shouldReturn("com.android.settings", "com.android.settings.Settings$AccessibilitySettingsActivity", SELF));
        assertTrue("another app", NotchStepAside.shouldReturn("com.whatsapp", "x", SELF));
    }

    @Test
    public void theUnlockPromptNeverHidesThePaymentAppBehindIt() {
        assertTrue("Paytm's and GPay's phone-lock prompt (2026-11-21 14:57:56)", NotchStepAside.isChrome("com.android.settings", NotchStepAside.UNLOCK_PROMPT));
        assertTrue(NotchStepAside.isChrome("com.android.systemui", "x"));
        assertFalse(NotchStepAside.isChrome("com.android.settings", "com.android.settings.SubSettings"));
        assertFalse(NotchStepAside.isChrome("net.one97.paytm", "x"));
    }

    @Test
    public void eachPollReReadsAnOverlapSoALateEventIsNotMissed() {
        assertEquals("first poll reads from the pause", 1_000L, NotchStepAside.queryFrom(1_000L, 0, 3_000));
        assertEquals("never before the pause", 1_000L, NotchStepAside.queryFrom(1_000L, 2_000L, 3_000));
        assertEquals("three seconds of overlap", 7_000L, NotchStepAside.queryFrom(1_000L, 10_000L, 3_000));
    }

    @Test
    public void aPauseEndsAfterFifteenMinutesEvenIfTheReturnIsMissed() {
        long start = 1_000_000L;
        assertFalse(NotchStepAside.overTime(start, start + 14 * 60_000L));
        assertTrue(NotchStepAside.overTime(start, start + 15 * 60_000L + 1));
        assertFalse("no pause time", NotchStepAside.overTime(0, start));
    }

    @Test
    public void theReturnWatcherDoesNotTrackStoppedScreens() throws Exception {
        String watcher = source("src/main/java/com/rpm/prototype/NotchReturnService.java");
        assertFalse("one missed STOPPED event kept the notch off for good (2026-11-20)", watcher.contains("ACTIVITY_STOPPED"));
        assertTrue(watcher.contains("NotchStepAside.queryFrom("));
        assertTrue(watcher.contains("\"time limit\""));
        assertTrue("Guard may drop the notch when both write the setting at once", watcher.contains("confirmOn(CONFIRM_TRIES)"));
    }

    @Test
    public void turningBackOnKeepsEveryOtherAccessibilityService() {
        assertEquals(SERVICE, NotchStepAside.withService(null, SERVICE));
        assertEquals(SERVICE, NotchStepAside.withService("", SERVICE));
        assertEquals("com.vishw.guard/com.vishw.guard.GuardService:" + SERVICE,
                NotchStepAside.withService("com.vishw.guard/com.vishw.guard.GuardService", SERVICE));
        assertEquals("a:" + SERVICE, NotchStepAside.withService("a:" + SERVICE, SERVICE));
        assertEquals(SERVICE, NotchStepAside.withService("null", SERVICE));
        assertTrue(NotchStepAside.contains("a:" + SERVICE, SERVICE));
        assertFalse(NotchStepAside.contains("com.vishw.guard/com.vishw.guard.GuardService", SERVICE));
        assertFalse(NotchStepAside.contains(null, SERVICE));
    }

    @Test
    public void theServiceStepsAsideBeforeDrawingForAPaymentApp() throws Exception {
        String service = source("src/main/java/com/rpm/prototype/NotchAccessibilityService.java");
        assertTrue(service.indexOf("isPaymentApp") < service.indexOf("notch::onWindowEvent"));
        assertTrue(service.contains("disableSelf()"));
        assertTrue("a late payment-app event after Home must not pause again", service.contains("!front[0].equals(pkg)"));
        assertTrue("the usage log can lag; look for 3 s", service.contains("FRONT_TRIES = 12") && service.contains("FRONT_RETRY_MS = 250"));
        assertTrue("a skipped step-aside says why", service.contains("\"skipped\""));
        assertTrue("events arrive at once, before the payment app's check", source("src/main/res/xml/notch_accessibility.xml").contains("notificationTimeout=\"0\""));
        assertTrue("a paused notch is not reported as broken", source("src/main/java/com/rpm/prototype/NotchSetup.java").contains("NotchStepAside.pausedFor(c) != null"));
    }
}
