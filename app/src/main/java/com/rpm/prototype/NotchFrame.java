package com.rpm.prototype;

import com.rpm.prototype.NotchOffer.Act;
import com.rpm.prototype.NotchOffer.Art;
import com.rpm.prototype.NotchOffer.Hero;
import com.rpm.prototype.NotchOffer.Look;
import com.rpm.prototype.NotchOffer.Owned;
import com.rpm.prototype.NotchOffer.Scene;

/** What the island shows at one moment. Two frames with the same key draw the same pixels, so the second is skipped. */
final class NotchFrame {
    enum Mode { PILL, OPEN, HABIT, REMINDER, ALARM, MANAGE, RECEIPT }

    enum Side { TASK, HABIT }

    /** The alert controls' task occurrence: its title, alert ("alarm" or "reminder") and time on the clock. */
    record Managed(long taskId, long start, String title, String alert, String at) {
        static Managed of(Act.ManageAlert act) {
            return new Managed(act.taskId(), act.start(), act.title(), act.alert(), act.at());
        }

        static Managed of(NotchDay.Slot slot, String at) {
            return new Managed(slot.task.id, slot.start, slot.task.title, slot.task.alert, at);
        }

        /** "Reminder" or "Ringing alarm": the time is in the band. */
        String line() {
            return Look.alertName(alert);
        }

        /** "Reminder at 4:00 PM", for a screen reader. */
        String spoken() {
            return Look.alertName(alert) + " at " + at;
        }

        String key() {
            return taskId + "@" + start + ":" + title + ":" + alert + ":" + at;
        }
    }

    /** A short value the pill shows in place of its own for a moment: "+10m" after a snooze, a reminder's time. */
    static final class Note {
        final String text;
        final boolean chip;
        final String spoken;

        Note(String text, boolean chip, String spoken) {
            this.text = text;
            this.chip = chip;
            this.spoken = spoken;
        }
    }

    final Mode mode;
    final Scene scene;
    final NotchAlert alert;
    final Note note;
    final Managed managed;
    final NotchReceipt receipt;

    NotchFrame(Mode mode, Scene scene, NotchAlert alert, Note note) {
        this(mode, scene, alert, note, null, null);
    }

    NotchFrame(Mode mode, Scene scene, NotchAlert alert, Note note, Managed managed, NotchReceipt receipt) {
        this.managed = managed;
        this.receipt = receipt;
        this.mode = mode;
        this.scene = scene;
        this.alert = alert;
        this.note = note;
    }

    boolean taskDrop() {
        return scene.taskDrop() != null;
    }

    boolean habitDrop() {
        return note == null && scene.habitDrop() != null;
    }

    boolean showsPill() {
        return taskDrop() || habitDrop() || note != null;
    }

    Mode opens(Side side) {
        boolean habit = scene.habitDrop() != null;
        if (side == Side.HABIT && habit) return Mode.HABIT;
        if (taskDrop()) return Mode.OPEN;
        return habit ? Mode.HABIT : Mode.PILL;
    }

    String pillValue() {
        return note == null ? "" : note.text;
    }

    boolean chip() {
        return note != null && note.chip;
    }

    /** The task drop's module, start, tone and icon: never its ring or time left. */
    String taskKey() {
        if (!taskDrop()) return "-";
        Owned<Hero> hero = scene.hero();
        return hero.module() + "@" + hero.value().at() + ":" + dropTone(Tones.DARK) + ":" + dropIcon();
    }

    int dropTone(Tones tones) {
        if (!(scene.taskDrop() instanceof Art.Capsule c) || c.tone() == Art.NEUTRAL) return tones.neutral;
        return tones.task(c.tone());
    }

    int dropIcon() {
        return scene.taskDrop() instanceof Art.Capsule c ? c.icon() : scene.hero().value().look().icon();
    }

    /** Changes exactly when something on screen changes; {@code place} carries the geometry (anchor, width, text size). */
    String key(String place) {
        String face;
        switch (mode) {
            case OPEN:
                face = "open|" + scene.hero() + "|" + scene.rows() + "|" + scene.cut();
                break;
            case REMINDER:
            case ALARM:
                face = "alert|" + alert.key();
                break;
            case HABIT:
                face = "habit|" + scene.nudge();
                break;
            case MANAGE:
                face = "manage|" + managed.key();
                break;
            case RECEIPT:
                face = "receipt|" + receipt.key();
                break;
            default:
                face = "pill|" + taskKey() + "|" + (habitDrop() ? scene.nudge().value().meter() : "-") + "|" + pillValue() + "|" + chip();
        }
        return face + "|" + place;
    }

    String spoken(Side side) {
        if (side == Side.TASK) return taskDrop() ? scene.hero().value().spoken() + ". Opens the island." : "";
        if (note != null) return note.spoken;
        return scene.habitDrop() == null ? "" : scene.nudge().value().spoken();
    }
}
