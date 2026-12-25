package expo.modules.workoutnotification

import android.app.ActivityManager
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.media.AudioAttributes
import android.util.Log
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Puts the live workout on the phone's surfaces and keeps it there. Everything goes: change the database, then `refresh`, which
 * redraws the notification from the database and sets the alarm for the end of the rest. The countdown itself is drawn by the phone.
 */
internal object LiveSurface {
  private const val TAG = "KaizenLive"
  private const val PREFS = "workout-live"
  private const val LATE_MS = 120_000L
  private val buzz = longArrayOf(0, 90, 60, 90)

  private val worker = Executors.newSingleThreadExecutor()
  private val main = Handler(Looper.getMainLooper())

  /** The open app listens here, so its screens follow a button pressed on the lock screen at once. */
  @Volatile var onChange: ((Live?) -> Unit)? = null

  fun background(block: () -> Unit) = worker.execute { runCatching(block).onFailure { Log.e(TAG, "live workout", it) } }

  private fun <T> withDb(context: Context, block: (Sql) -> T): T? =
    if (AppDatabase.file(context).exists()) AppDatabase(context).use(block) else null

  fun read(context: Context): Live? = synchronized(this) { withDb(context) { LiveWorkout.read(it, System.currentTimeMillis()) } }

  fun press(context: Context, button: Button, buttons: String, setId: String?): Live? = synchronized(this) {
    withDb(context) { LiveWorkout.press(it, button, buttons, setId, System.currentTimeMillis()) }
    refresh(context).also { onChange?.invoke(it) }
  }

  fun refresh(context: Context): Live? = synchronized(this) {
    var hidden = false
    val live = withDb(context) { db ->
      LiveWorkout.read(db, System.currentTimeMillis()).also { hidden = it != null && LiveWorkout.state(db, "live_hidden")?.optString("sessionId") == it.sessionId }
    }
    schedule(context, live)
    val manager = context.getSystemService(NotificationManager::class.java)
    if (live == null || hidden || !manager.areNotificationsEnabled()) manager.cancel(LiveNotification.ID)
    else manager.notify(LiveNotification.ID, LiveNotification.build(context, live))
    live
  }

  /** Swiped away: leave it away for the rest of this workout. The rest still buzzes. */
  fun dismissed(context: Context, sessionId: String): Unit = synchronized(this) {
    withDb(context) { LiveWorkout.put(it, "live_hidden", JSONObject().put("sessionId", sessionId)) }
  }

  fun restOver(context: Context): Unit = synchronized(this) {
    val now = System.currentTimeMillis()
    val endAt = withDb(context) { db -> if (LiveWorkout.read(db, now)?.setId != null) LiveWorkout.state(db, "rest")?.optLong("endAt") else null } ?: 0
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    // Two alarms are set for each rest, so the second one finds it already done.
    if (endAt in (now - LATE_MS)..(now + 50) && prefs.getLong("buzzed", 0) != endAt) {
      prefs.edit().putLong("buzzed", endAt).commit()
      vibrate(context)
    }
    redraw(context)
  }

  /** Not `onChange?.invoke(refresh(context))`: with the app closed nobody listens, and Kotlin would then skip the refresh too. */
  private fun redraw(context: Context) {
    val live = refresh(context)
    onChange?.invoke(live)
  }

  private fun vibrate(context: Context) {
    val vibrator = context.getSystemService(Vibrator::class.java)
    val effect = VibrationEffect.createWaveform(buzz, -1)
    // A timer the person set themselves: alarm usage is the one that is felt with the screen off.
    if (Build.VERSION.SDK_INT >= 33) vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    else vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
  }

  private var listener: AlarmManager.OnAlarmListener? = null

  private fun schedule(context: Context, live: Live?) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    val fallback = WorkoutReceiver.restOver(context)
    listener?.let(alarms::cancel)
    listener = null
    alarms.cancel(fallback)
    main.removeCallbacksAndMessages(null)
    when (live?.phase) {
      Phase.RESTING -> {
        // On the second while this process lives, which needs no permission; and one the system keeps if the app is closed.
        // That second one is exact only where the person allowed "Alarms and reminders"; otherwise Android may run it late.
        val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
        if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, live.restEndsAt, fallback)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, live.restEndsAt, fallback)
        val l = AlarmManager.OnAlarmListener { background { restOver(context) } }
        runCatching { alarms.setExact(AlarmManager.RTC_WAKEUP, live.restEndsAt, "kaizen-rest", l, main) }.onSuccess { listener = l }
        // Only Xiaomi's island has a Skip button that fills; every 5 seconds is enough, and only while this process is alive.
        if (HyperIsland.supported(context)) main.postDelayed({ background { refresh(context) } }, 5_000)
      }
      Phase.READY -> main.postDelayed({ background { redraw(context) } }, maxOf(0, live.restEndsAt + LiveWorkout.READY_MS - System.currentTimeMillis()) + 50)
      else -> Unit
    }
  }

  /** Where each exercise's photo is, sent by the app when a workout starts and kept for when it is closed. */
  fun setPhotos(context: Context, photos: Map<String, String>) =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("photos", JSONObject(photos).toString()).apply()

  fun photo(context: Context, exerciseId: String?): String? {
    val all = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("photos", null) ?: return null
    return JSONObject(all).optString(exerciseId ?: return null).ifEmpty { null }
  }

  fun inFront(): Boolean = ActivityManager.RunningAppProcessInfo().also(ActivityManager::getMyMemoryState).importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
}
