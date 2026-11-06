package com.rpm.prototype;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import java.time.Instant;
import java.time.ZoneId;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public class NotchPillGestureTest {
    private static final long NOW = Instant.parse("2026-10-18T15:00:00Z").toEpochMilli();
    private static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

    @Test
    public void upOnWaterWritesItsSnoozeAndHidesTheDropWithoutLogging() throws Exception {
        assertLater(IslandGesture.Result.UP, true);
    }

    @Test
    public void upOnAMealWritesOnlyItsSnoozeAndHidesTheDrop() throws Exception {
        assertLater(IslandGesture.Result.UP, false);
    }

    @Test
    public void leftAndRightMeanLaterForWaterAndMeals() throws Exception {
        for (IslandGesture.Result gesture : new IslandGesture.Result[]{IslandGesture.Result.LEFT, IslandGesture.Result.RIGHT}) {
            assertLater(gesture, true);
            assertLater(gesture, false);
        }
    }

    @Test
    public void tapAndDownStillOpenAndLongPressStillHolds() {
        assertEquals(IslandGesture.PillAction.OPEN, IslandGesture.pillAction(IslandGesture.Result.TAP));
        assertEquals(IslandGesture.PillAction.OPEN, IslandGesture.pillAction(IslandGesture.Result.DOWN));
        assertEquals(IslandGesture.PillAction.HOLD, IslandGesture.pillAction(IslandGesture.Result.LONG_PRESS));
        assertEquals(IslandGesture.PillAction.NONE, IslandGesture.pillAction(IslandGesture.Result.NONE));
    }

    private static void assertLater(IslandGesture.Result gesture, boolean water) throws Exception {
        JSONObject body = new JSONObject()
                .put("water", new JSONObject().put("settings", new JSONObject().put("reminders", water)))
                .put("mealPlan", new JSONObject().put("slots", new JSONArray().put(
                        new JSONObject().put("slot", "dinner").put("at", "20:00").put("on", !water))));
        NotchData data = NotchData.parse(new JSONObject().put("planner", new JSONObject().put("body", body)), null);
        NotchOffer.Scene due = scene(data, NOW, Map.of());
        assertTrue(new NotchFrame(NotchFrame.Mode.PILL, due, null, null).habitDrop());
        assertEquals(IslandGesture.PillAction.LATER, IslandGesture.pillAction(gesture));
        if (!(due.later() instanceof NotchOffer.Act.Local later)) throw new AssertionError("Later saves nothing to the plan: " + due.later());
        Map<String, Long> saved = NotchModules.toSnoozes(NotchModules.apply(later, NotchOffer.Inputs.of(data, NOW, ZONE, false), Map.of()));
        String key = water ? "water" : "meal:dinner";
        assertEquals(Long.valueOf(NOW + 15 * 60_000L), saved.get(key));
        assertEquals(1, saved.size());
        NotchOffer.Scene held = scene(data, NOW, saved);
        assertFalse(new NotchFrame(NotchFrame.Mode.PILL, held, null, null).showsPill());
        assertNotNull(scene(data, NOW + 15 * 60_000L, saved).nudge());
    }

    private static NotchOffer.Scene scene(NotchData data, long now, Map<String, Long> snoozes) {
        return NotchModules.scene(NotchOffer.Inputs.of(data, now, ZONE, false), NotchModules.fromSnoozes(snoozes));
    }
}
