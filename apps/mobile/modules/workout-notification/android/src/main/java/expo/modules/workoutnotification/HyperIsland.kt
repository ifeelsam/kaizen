package expo.modules.workoutnotification

import android.annotation.SuppressLint
import android.app.Notification
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * Xiaomi's island (HyperOS 3), through the "focus notification" extras. Xiaomi publishes no Android API for it: the keys are the ones
 * documented by the open-source HyperIsland ToolKit (Apache-2.0, github.com/D4vidDf/HyperIsland-ToolKit). Phones that do not know
 * them ignore them, and Xiaomi only honours them for apps it has approved, so the normal notification is always there underneath.
 */
internal object HyperIsland {
  private const val PIC = "miui.focus.pic_"
  private var checkedAt = 0L
  private var allowed = false

  /** Asked again every minute: the person can switch focus notifications on while the app is running. */
  fun supported(context: Context): Boolean {
    if (!Build.MANUFACTURER.equals("Xiaomi", ignoreCase = true)) return false
    val now = SystemClock.elapsedRealtime()
    if (checkedAt == 0L || now - checkedAt > 60_000) {
      checkedAt = now
      allowed = hasIsland() && runCatching {
        context.contentResolver.call(Uri.parse("content://miui.statusbar.notification.public"), "canShowFocus", null, Bundle().apply { putString("package", context.packageName) })
          ?.getBoolean("canShowFocus", false)
      }.getOrNull() == true
    }
    return allowed
  }

  @SuppressLint("PrivateApi")
  private fun hasIsland() = runCatching {
    Class.forName("android.os.SystemProperties").getDeclaredMethod("getBoolean", String::class.java, Boolean::class.java).invoke(null, "persist.sys.feature.island", false) as Boolean
  }.getOrDefault(false)

  fun decorate(context: Context, b: Notification.Builder, live: Live) {
    if (!supported(context)) return
    val card = card(context, live)
    b.addExtras(Bundle().apply {
      putString("miui.focus.param.custom", param(live).toString())
      putString("miui.focus.ticker", live.title)
      putBundle("miui.focus.pics", Bundle().apply { putParcelable(PIC + "ring", Icon.createWithBitmap(ring(live, 66))) })
      for (key in listOf("miui.focus.rv", "miui.focus.rvNight", "miui.focus.rv.island.expand")) putParcelable(key, card)
    })
  }

  private fun param(live: Live): JSONObject {
    val now = System.currentTimeMillis()
    val ring = JSONObject().put("type", 1).put("pic", PIC + "ring")
    val left = JSONObject().put("type", 1).put("picInfo", ring)
    if (live.phase == Phase.READY) left.put("textInfo", text("Set ${live.setNumber}", false))
    val big = JSONObject().put("imageTextInfoLeft", left)
    if (live.phase == Phase.RESTING) {
      // timerType -1 counts down to timerWhen, drawn by the system.
      val timer = JSONObject().put("timerType", -1).put("timerWhen", live.restEndsAt).put("timerTotal", now).put("timerSystemCurrent", now)
      big.put("sameWidthDigitInfo", JSONObject().put("timerInfo", timer).put("showHighlightColor", false))
    } else {
      val right = if (live.phase == Phase.READY) "Go" else if (live.phase == Phase.LIFTING) live.compact else "${live.minutes} min"
      big.put("textInfo", text(right, live.phase == Phase.READY))
    }
    val out = JSONObject()
      .put("ticker", live.title)
      .put("enableFloat", false) // never drop down by itself in the middle of a set
      .put("islandFirstFloat", false)
      .put("updatable", true)
      .put("isShowNotification", true)
      .put("reopen", true)
      .put("aodTitle", if (live.phase == Phase.RESTING) live.detail else live.compact)
    // Inside the app its own island is on screen (src/ui/LiveIsland.tsx).
    if (!LiveSurface.inFront()) {
      out.put("param_island", JSONObject()
        .put("islandProperty", 1).put("islandPriority", 2).put("highlightColor", "#D7FF3F")
        .put("bigIslandArea", big)
        .put("smallIslandArea", JSONObject().put("picInfo", ring)))
    }
    return out
  }

  private fun text(title: String, highlight: Boolean) = JSONObject().put("title", title).put("showHighlightColor", highlight)

  /** The compact ring: a part per set while lifting, the rest running out, or a whole one in lime. */
  private fun ring(live: Live, px: Int): Bitmap {
    val out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val c = Canvas(out)
    val u = px / 22f
    val box = RectF(2.5f * u, 2.5f * u, 19.5f * u, 19.5f * u)
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 3 * u; strokeCap = Paint.Cap.ROUND }
    fun arc(from: Float, sweep: Float, color: Int) = c.drawArc(box, from - 90, sweep, false, p.apply { this.color = color })
    when (live.phase) {
      Phase.RESTING -> {
        arc(0f, 360f, 0xFF4A1C2B.toInt())
        arc(0f, 360f * left(live), PINK)
      }
      Phase.LIFTING -> if (live.setCount in 1..6) {
        val part = 360f / live.setCount
        val gap = if (live.setCount == 1) 0f else 46f // the round ends take up 20 degrees of it
        for (i in 0 until live.setCount) arc(i * part + gap / 2, part - gap, if (i < live.setsDoneHere) PINK else if (i == live.setsDoneHere) WHITE else TRACK)
      } else {
        arc(0f, 360f, TRACK)
        arc(0f, 360f * live.setsDoneHere / live.setCount, PINK)
      }
      else -> arc(0f, 360f, LIME)
    }
    return out
  }

  private fun left(live: Live) = ((live.restEndsAt - System.currentTimeMillis()).toFloat() / maxOf(1, live.restTotalMs)).coerceIn(0f, 1f)

  /** The opened island and the lock screen card, as designed: the photo fading into black, one big number, three buttons. */
  private fun card(context: Context, live: Live) = RemoteViews(context.packageName, R.layout.live_card).apply {
    val set = live.phase == Phase.LIFTING || live.phase == Phase.READY
    val resting = live.phase == Phase.RESTING
    val ready = live.phase == Phase.READY
    backdrop(context, live)?.let { setImageViewBitmap(R.id.live_photo, it) }
    setTextViewText(R.id.live_name, live.title)
    setTextViewText(R.id.live_detail, live.detail)
    setTextColor(R.id.live_detail, if (live.lime) LIME else 0xFFD2D2D8.toInt())
    setViewVisibility(R.id.live_clock, if (resting) View.VISIBLE else View.GONE)
    setViewVisibility(R.id.live_numbers, if (resting) View.GONE else View.VISIBLE)
    if (resting) {
      setChronometer(R.id.live_clock, SystemClock.elapsedRealtime() + live.restEndsAt - System.currentTimeMillis(), null, true)
      setChronometerCountDown(R.id.live_clock, true)
    }
    setTextViewText(R.id.live_big, if (!set) "${live.minutes}" else if (live.bodyweight) "${live.reps}" else live.weight)
    setTextViewText(R.id.live_unit, if (!set) "min" else if (live.bodyweight) "reps" else live.unit)
    setTextViewText(R.id.live_reps, if (set && !live.bodyweight) "× ${live.reps}" else "")

    val steps = if (set || resting) View.VISIBLE else View.GONE
    setViewVisibility(R.id.live_less, steps)
    setViewVisibility(R.id.live_more, steps)
    setTextViewText(R.id.live_less, if (resting) "−15 s" else "−1 rep")
    setTextViewText(R.id.live_more, if (resting) "+15 s" else "+1 rep")
    setTextViewText(R.id.live_go, if (resting) "Skip" else if (set) "Done" else if (live.phase == Phase.WRAP) "Finish" else "See summary")
    val filled = if (resting) 1 - left(live) else 0f
    setTextColor(R.id.live_go, if (resting && filled < 0.5f) WHITE else 0xFF000000.toInt())
    setInt(R.id.live_go, "setBackgroundResource", if (resting) 0 else if (ready) R.drawable.live_go_lime else R.drawable.live_go_white)
    setViewVisibility(R.id.live_fill, if (resting) View.VISIBLE else View.INVISIBLE)
    setProgressBar(R.id.live_fill, 1000, (filled * 1000).toInt(), false)
    setOnClickPendingIntent(R.id.live_less, WorkoutReceiver.press(context, Button.LESS, live))
    setOnClickPendingIntent(R.id.live_more, WorkoutReceiver.press(context, Button.MORE, live))
    setOnClickPendingIntent(R.id.live_go, if (live.phase == Phase.FINISHED) LiveNotification.open(context, live) else WorkoutReceiver.press(context, Button.GO, live))
  }

  /** RemoteViews cannot mask, so the fade is part of the picture. */
  private fun backdrop(context: Context, live: Live): Bitmap? {
    val photo = LiveNotification.photo(context, live.exerciseId, 360) ?: return null
    val out = Bitmap.createBitmap(photo.width, photo.height, Bitmap.Config.ARGB_8888)
    val c = Canvas(out)
    val w = out.width.toFloat()
    val h = out.height.toFloat()
    c.drawBitmap(photo, 0f, 0f, Paint().apply { alpha = if (live.phase == Phase.FINISHED) 90 else 255 })
    fun fade(shader: Shader) = c.drawRect(0f, 0f, w, h, Paint().apply { this.shader = shader; xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) })
    fade(LinearGradient(w * 0.02f, 0f, w * 0.62f, 0f, 0, -0x1000000, Shader.TileMode.CLAMP))
    fade(LinearGradient(0f, h * 0.38f, 0f, h * 0.82f, -0x1000000, 0, Shader.TileMode.CLAMP))
    return out
  }
}
