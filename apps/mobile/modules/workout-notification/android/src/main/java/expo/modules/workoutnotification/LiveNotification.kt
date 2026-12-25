package expo.modules.workoutnotification

import android.app.Notification
import android.app.Notification.Metric
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import androidx.annotation.RequiresApi
import java.time.Instant

internal const val PINK = 0xFFFF5C8A.toInt()
internal const val LIME = 0xFFD7FF3F.toInt()
internal const val WHITE = 0xFFF5F5F7.toInt()
internal const val TRACK = 0xFF3A3A40.toInt()

/**
 * One notification, in the best form the phone has: metrics on Android 17, a segment per set on 16 (both as Live Updates, in the
 * status bar and on top of the lock screen), an ordinary ongoing one before that, and Xiaomi's island on top of any of them.
 */
internal object LiveNotification {
  const val ID = 4711
  private const val CHANNEL = "live-workout"
  private const val PROMOTE = "android.requestPromotedOngoing" // Notification.EXTRA_REQUEST_PROMOTED_ONGOING

  fun build(context: Context, live: Live): Notification {
    channel(context)
    val resting = live.phase == Phase.RESTING
    val done = live.phase == Phase.FINISHED
    val photo = photo(context, live.exerciseId, 192)
    val b = Notification.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_workout)
      .setLargeIcon(photo)
      .setContentIntent(open(context, live))
      .setDeleteIntent(WorkoutReceiver.dismissed(context, live.sessionId))
      .setOngoing(!done)
      .setAutoCancel(done)
      .setOnlyAlertOnce(true)
      .setCategory(CATEGORY_WORKOUT)
      .setVisibility(Notification.VISIBILITY_PUBLIC) // the point is to log a set without unlocking
      .setColor(if (resting) PINK else if (live.lime || done) LIME else WHITE)
      .setShowWhen(false)
    if (done) b.setTimeoutAfter(maxOf(1, live.until - System.currentTimeMillis()))
    // Android 17 draws the countdown as a metric; a second one in the header would only repeat it.
    if (resting && Build.VERSION.SDK_INT < 37) b.setShowWhen(true).setWhen(live.restEndsAt).setUsesChronometer(true).setChronometerCountDown(true)
    words(b, live)
    actions(context, live).forEach(b::addAction)

    if (Build.VERSION.SDK_INT >= 36) {
      if (!done) b.extras.putBoolean(PROMOTE, true)
      // While resting the chip is the countdown itself; a text would replace it.
      if (!resting) b.setShortCriticalText(if (live.phase == Phase.READY) "Go" else if (live.phase == Phase.LIFTING) live.chip else "${live.minutes} min")
      if (Build.VERSION.SDK_INT >= 37) metrics(b, live) else if (live.setId != null) segments(b, live)
    }
    HyperIsland.decorate(context, b, live)
    return b.build()
  }

  private fun words(b: Notification.Builder, live: Live) {
    val set = "set ${live.setNumber} of ${live.setCount}"
    val (title, text) = when {
      live.phase == Phase.FINISHED -> live.title to if (Build.VERSION.SDK_INT >= 37) "Saved to your history" else "${live.minutes} min, ${live.detail}"
      live.phase == Phase.WRAP -> live.title to live.detail
      // With metrics the numbers have their own place, and Android shows no text line: only the title and what is beside it.
      Build.VERSION.SDK_INT >= 37 -> {
        if (live.lime) b.setSubText(if (live.phase == Phase.READY) "Rest over" else "New best") // there is room for two words
        "${live.exercise}, $set" to live.detail
      }
      live.phase == Phase.RESTING -> "Rest, then ${live.load}" to "${live.exercise}, $set"
      live.phase == Phase.READY -> live.load to "Rest over. ${live.exercise}, $set"
      live.newBest -> live.load to "${live.detail}. ${live.exercise}, $set"
      else -> live.load to "${live.exercise}, ${live.detail.replaceFirstChar(Char::lowercase)}"
    }
    b.setContentTitle(title).setContentText(text)
  }

  private fun actions(context: Context, live: Live): List<Notification.Action> {
    fun button(b: Button, label: String) = Notification.Action.Builder(null, label, WorkoutReceiver.press(context, b, live)).build()
    return when (live.phase) {
      Phase.RESTING -> listOf(button(Button.LESS, "−15 s"), button(Button.MORE, "+15 s"), button(Button.GO, "Skip"))
      Phase.LIFTING, Phase.READY -> listOf(button(Button.LESS, "−1 rep"), button(Button.MORE, "+1 rep"), button(Button.GO, "Done"))
      Phase.WRAP -> listOf(button(Button.GO, "Finish"))
      Phase.FINISHED -> listOf(Notification.Action.Builder(null, "See summary", open(context, live)).build())
    }
  }

  @RequiresApi(37)
  private fun metrics(b: Notification.Builder, live: Live) {
    val style = Notification.MetricStyle()
    fun add(label: String, value: Metric.MetricValue) = style.addMetric(Metric(value, label))
    when (live.phase) {
      Phase.FINISHED, Phase.WRAP -> {
        add("Minutes", Metric.FixedInt(live.minutes))
        add("Sets", Metric.FixedInt(live.setsDone))
        if (live.phase == Phase.FINISHED) add("New bests", Metric.FixedInt(live.newBests))
      }
      else -> {
        if (live.phase == Phase.RESTING) add("Rest", Metric.TimeDifference.forTimer(Instant.ofEpochMilli(live.restEndsAt), Metric.TimeDifference.FORMAT_CHRONOMETER))
        else if (live.last != null) add("Last time", Metric.FixedInt(live.last.reps))
        if (!live.bodyweight) add("Weight", Metric.FixedText(live.weight, live.unit))
        add("Reps", Metric.FixedInt(live.reps))
      }
    }
    style.setCriticalMetric(if (live.phase == Phase.RESTING) 0 else Notification.MetricStyle.METRIC_INDEX_NONE)
    b.setStyle(style)
  }

  @RequiresApi(36)
  private fun segments(b: Notification.Builder, live: Live) {
    val style = Notification.ProgressStyle().setStyledByProgress(false).setProgress(live.setsDoneHere)
    for (i in 1..live.setCount) {
      style.addProgressSegment(Notification.ProgressStyle.Segment(1).setColor(if (i <= live.setsDoneHere) PINK else if (i == live.setsDoneHere + 1) WHITE else TRACK))
    }
    b.setStyle(style)
  }

  /** The running workout, or its summary, over the tabs. */
  fun open(context: Context, live: Live): PendingIntent {
    val page = if (live.phase == Phase.FINISHED) "done" else "workout"
    val uri = Uri.Builder().scheme("kaizen").authority(page).appendQueryParameter("sessionId", live.sessionId).build()
    val intent = Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun channel(context: Context) {
    val manager = context.getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL) != null) return
    manager.deleteNotificationChannel("workout") // until 0.15: silent, so some phones kept it off the lock screen
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL, "Workout in progress", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "Your running workout and rest timer, with buttons to log a set."
        setShowBadge(false)
        setSound(null, null)
        enableVibration(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      },
    )
  }

  /** The exercise's photo as a square: a picture inside the app (a drawable name) or one saved on the phone (a file). Null if neither. */
  fun photo(context: Context, exerciseId: String?, size: Int): Bitmap? = runCatching {
    val from = LiveSurface.photo(context, exerciseId) ?: return null
    val file = if (from.startsWith("file:")) Uri.parse(from).path else null
    val id = if (file == null) context.resources.getIdentifier(from, "drawable", context.packageName) else 0
    if (file == null && id == 0) return null
    fun decode(o: BitmapFactory.Options) = if (file != null) BitmapFactory.decodeFile(file, o) else BitmapFactory.decodeResource(context.resources, id, o)
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true; inScaled = false }
    decode(o)
    o.inSampleSize = maxOf(1, minOf(o.outWidth, o.outHeight) / size)
    o.inJustDecodeBounds = false
    val full = decode(o) ?: return null
    val side = minOf(full.width, full.height)
    val left = (full.width - side) / 2
    val top = (full.height - side) / 3 // people's faces and hands are above the middle
    Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also {
      Canvas(it).drawBitmap(full, Rect(left, top, left + side, top + side), Rect(0, 0, size, size), Paint(Paint.FILTER_BITMAP_FLAG))
    }
  }.getOrNull()

  private const val CATEGORY_WORKOUT = "workout" // Notification.CATEGORY_WORKOUT, Android 12
}
