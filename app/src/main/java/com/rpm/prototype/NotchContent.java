package com.rpm.prototype;

import android.content.Context;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;

import com.rpm.prototype.NotchOffer.Act;
import com.rpm.prototype.NotchOffer.Circle;
import com.rpm.prototype.NotchOffer.Control;
import com.rpm.prototype.NotchOffer.Hero;
import com.rpm.prototype.NotchOffer.Look;
import com.rpm.prototype.NotchOffer.Row;
import com.rpm.prototype.NotchOffer.Scene;
import com.rpm.prototype.NotchOffer.Trail;

import java.util.List;
import java.util.function.Consumer;

/**
 * The task island's face (playground/notch-view.mjs is its copy). The band's ring and value are drawn by IslandBand;
 * the face holds the title, the line in the accent, one primary control and up to three 44dp rows.
 */
final class NotchContent {
    /** What the alert islands, the alert controls and the receipt do: alerts are a mode, not a module. */
    interface Actions {
        void openAlert();

        void snoozeAlert();

        void stopAlert();

        /** A firing reminder's or a ringing alarm's Done: silences it and ticks its task in place, with Undo. */
        void doneAlert();

        /** In the alert controls: "off", "reminder" or "alarm", in place, with Undo. */
        void setAlert(String type);

        void doneManaged();

        void openManaged();

        /** Takes back the change the receipt shows. */
        void undo();
    }

    final NotchParts parts;
    private final Context context;

    NotchContent(Context context) {
        this.context = context;
        parts = new NotchParts(context);
    }

    /** The task island: title, line, the hero's one control, then {@code maxRows} rows. */
    View panel(Scene scene, Consumer<Act> act, int maxRows) {
        LinearLayout col = new LinearLayout(context);
        FrameLayout face = parts.face(col);
        Hero hero = scene.hero().value();
        int accent = hero.look().accent();
        parts.bandSpeaks(face, hero.spoken(), 0);
        col.addView(parts.words(hero.title(), hero.line(), accent, "Open " + hero.title() + " in the plan", () -> act.accept(hero.open())));

        Control primary = hero.primary();
        List<Row> visible = scene.visible(maxRows);
        if (primary != null) {
            View pill = parts.pill(primary.icon(), primary.label(), primary.spoken(), accent, true, () -> act.accept(primary.act()));
            col.addView(parts.controls(pill), parts.controlsAt(visible.isEmpty()));
        }
        if (!visible.isEmpty()) {
            LinearLayout list = parts.rows(primary != null);
            for (Row r : visible) list.addView(row(r, act));
            col.addView(list);
        }
        int more = scene.more(maxRows);
        if (more > 0) col.addView(parts.more(more));
        return face;
    }

    private View row(Row r, Consumer<Act> act) {
        int tint = Look.TASK.equals(r.look()) || Look.EVENT.equals(r.look()) ? NotchInk.WHITE_60 : r.look().accent();
        LinearLayout row = parts.row(r.look().icon(), tint, r.title(), r.spoken(), run(r.tap(), act));
        int gap = parts.dp(12);
        for (Trail t : r.trail()) {
            View part = trail(t);
            if (part != null) NotchParts.trail(row, part, gap);
        }
        Circle c = r.circle();
        if (c != null) parts.trailCircle(row, parts.rowCircle(c.icon(), c.tint(), c.spoken(), run(c.act(), act)));
        return row;
    }

    /** One trailing part; null when it does not fit (water's dots at a large text size). */
    private View trail(Trail t) {
        if (t instanceof Trail.Value v) return parts.text(v.text(), 14, v.color(), 500);
        if (t instanceof Trail.Dots d) return parts.largeText() ? null : new NotchParts.Dots(context, d.count(), d.goal(), parts.dp(7), parts.dp(4));
        if (t instanceof Trail.AlertChip a) return parts.alertChip(a.alert(), a.at());
        throw new IllegalArgumentException("No view for " + t);
    }

    private static Runnable run(Act a, Consumer<Act> act) {
        return a == null ? null : () -> act.accept(a);
    }
}
