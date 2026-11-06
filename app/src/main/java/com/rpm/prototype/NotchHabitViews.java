package com.rpm.prototype;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.rpm.prototype.NotchOffer.Act;
import com.rpm.prototype.NotchOffer.Art;
import com.rpm.prototype.NotchOffer.Control;
import com.rpm.prototype.NotchOffer.Nudge;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

final class NotchHabitViews {
    private final NotchParts parts;
    private final NotchChangeViews changes;

    NotchHabitViews(NotchContent content, NotchChangeViews changes) {
        this.parts = content.parts;
        this.changes = changes;
    }

    /** The habit island: any module's nudge, drawn from its meter, line and controls. */
    View habit(Nudge n, int pillHeight, Consumer<Act> act) {
        LinearLayout col = new LinearLayout(parts.context);
        FrameLayout face = face(col, pillHeight);
        int accent = accent(n.meter());
        Meter meter = Meter.of(parts.context, n.meter());
        meter.setContentDescription(n.meter() instanceof NotchOffer.Meter.Water w ? "Water, " + w.count() + " of " + w.goal() + " glasses" : n.line());
        col.addView(meter, meterAt());
        col.addView(centred(parts.wrapping(n.line(), 15, Color.WHITE, 600, 2)), below(12));
        List<View> controls = new ArrayList<>();
        if (n.primary() != null) controls.add(control(n.primary(), accent, true, act));
        if (n.later() != null) controls.add(control(n.later(), accent, false, act));
        col.addView(parts.controls(controls.toArray(new View[0])), parts.controlsAt(true));
        return face;
    }

    private View control(Control c, int accent, boolean primary, Consumer<Act> act) {
        return parts.pill(c.icon(), c.label(), c.spoken(), accent, primary, () -> act.accept(c.act()));
    }

    /** A meter's colour: water blue, meal amber, or the ring's own accent. */
    static int accent(NotchOffer.Meter m) {
        if (m instanceof NotchOffer.Meter.Water) return NotchInk.WATER;
        if (m instanceof NotchOffer.Meter.Meals) return NotchInk.MEAL;
        if (m instanceof NotchOffer.Meter.Ring r) return r.accent();
        throw new IllegalArgumentException("No accent for " + m);
    }

    /** Draws any meter; water's glass moves from {@code from} to its count by {@code tip}. */
    static void draw(DropArt art, Canvas c, float cx, float cy, float size, NotchOffer.Meter m, int from, GlassTip tip) {
        if (m instanceof NotchOffer.Meter.Water w) {
            art.water(c, cx, cy, size, w.goal(), from, w.count(), tip);
        } else if (m instanceof NotchOffer.Meter.Meals meals) {
            art.meal(c, cx, cy, size, meals.slots().size(), meals.logged());
        } else if (m instanceof NotchOffer.Meter.Ring r) {
            art.countdown(c, cx, cy, size, r.permille() / 1000f, NotchInk.TRACK, r.accent());
        } else {
            throw new IllegalArgumentException("No art for " + m);
        }
    }

    /** The meter's count at rest: water's glasses, else 0. */
    static int count(NotchOffer.Meter m) {
        return m instanceof NotchOffer.Meter.Water w ? w.count() : 0;
    }

    View receipt(NotchReceipt r, int pillHeight, NotchContent.Actions actions) {
        LinearLayout col = new LinearLayout(parts.context);
        FrameLayout face = face(col, pillHeight);
        face.setContentDescription(r.spoken());
        col.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        col.addView(Meter.water(parts.context, r.goal, r.fromCount(), r.toCount(), r.startedAt), meterAt());
        col.addView(centred(parts.wrapping(r.title, 15, Color.WHITE, 600, 1)), below(12));
        TextView detail = centred(parts.wrapping(r.detail, 13, r.state == NotchReceipt.State.PROBLEM ? NotchInk.ALARM : NotchInk.WHITE_70, 400, 2));
        col.addView(detail, below(2));
        View undo = changes.undo(r, actions);
        if (!r.canUndo()) {
            undo.setVisibility(View.INVISIBLE);
            undo.setEnabled(false);
        }
        col.addView(undo, parts.controlsAt(true));
        return face;
    }

    private FrameLayout face(LinearLayout col, int pillHeight) {
        FrameLayout face = parts.face(col);
        int pad = parts.dp(NotchGeometry.PAD_DP);
        col.setPadding(pad, NotchGeometry.habitFaceTop(pillHeight, parts.context.getResources().getDisplayMetrics().density), pad, pad);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        return face;
    }

    private LinearLayout.LayoutParams meterAt() {
        int size = parts.dp(NotchGeometry.METER_DP);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(size, size);
        lp.gravity = Gravity.CENTER_HORIZONTAL;
        return lp;
    }

    private LinearLayout.LayoutParams below(int dp) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = parts.dp(dp);
        return lp;
    }

    private static TextView centred(TextView t) {
        t.setGravity(Gravity.CENTER_HORIZONTAL);
        return t;
    }

    static final class Meter extends View {
        private final DropArt art = new DropArt(Tones.DARK);
        private final NotchOffer.Meter meter;
        private final int from;
        private final long startedAt;

        private Meter(Context c, NotchOffer.Meter meter, int from, long startedAt) {
            super(c);
            this.meter = meter;
            this.from = from;
            this.startedAt = startedAt;
        }

        static Meter of(Context c, NotchOffer.Meter meter) {
            return new Meter(c, meter, count(meter), 0L);
        }

        static Meter water(Context c, int goal, int from, int to, long startedAt) {
            return new Meter(c, new NotchOffer.Meter.Water(goal, to), from, startedAt);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            float size = Math.min(getWidth(), getHeight());
            boolean moving = startedAt > 0 && from != count(meter) && ValueAnimator.areAnimatorsEnabled();
            long elapsed = moving ? Math.round((SystemClock.uptimeMillis() - startedAt) / Math.max(0.01f, ValueAnimator.getDurationScale())) : GlassTip.MS;
            NotchHabitViews.draw(art, canvas, getWidth() / 2f, getHeight() / 2f, size, meter, from, GlassTip.at(elapsed));
            if (elapsed < GlassTip.MS) postInvalidateOnAnimation();
        }
    }

    static final class Drops extends View {
        private final DropArt art = new DropArt(Tones.DARK);
        private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint chip = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final NotchFrame frame;
        private final RectF task;
        private final RectF habit;
        private final Drawable icon;
        private final float density;

        Drops(Context c, NotchFrame frame, RectF task, RectF habit, float valuePx) {
            super(c);
            this.frame = frame;
            this.task = task;
            this.habit = habit;
            density = c.getResources().getDisplayMetrics().density;
            icon = frame.taskDrop() ? c.getDrawable(frame.dropIcon()).mutate() : null;
            text.setTypeface(NotchParts.typeface(600));
            text.setFontFeatureSettings("tnum");
            text.setTextSize(valuePx);
            text.setColor(NotchInk.WHITE);
            chip.setColor(NotchInk.TRACK);
            setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            if (task != null && icon != null) {
                art.capsule(canvas, task, frame.dropTone(Tones.DARK), icon, Tones.DARK.onTone, task.height() * 14f / 22f);
            }
            if (habit == null) return;
            Art.Gauge gauge = frame.scene.habitDrop() instanceof Art.Gauge g ? g : null;
            if (frame.note != null) {
                note(canvas);
            } else if (gauge != null) {
                NotchHabitViews.draw(art, canvas, habit.centerX(), habit.centerY(), habit.height(), gauge.meter(), count(gauge.meter()), GlassTip.still());
            }
        }

        private void note(Canvas canvas) {
            Paint.FontMetrics fm = text.getFontMetrics();
            float baseline = habit.centerY() - (fm.ascent + fm.descent) / 2f;
            float right = habit.right;
            if (frame.chip()) {
                float pad = 8 * density, r = habit.height() / 2f;
                canvas.drawRoundRect(habit.left, habit.top, habit.right, habit.bottom, r, r, chip);
                right -= pad;
            }
            String value = frame.pillValue();
            canvas.drawText(value, right - text.measureText(value), baseline, text);
        }
    }
}
