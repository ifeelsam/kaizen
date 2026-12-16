package expo.modules.workoutnotification

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The "workout running" notification. Thin on purpose: TypeScript (apps/mobile/src/workout/notification.ts) decides what it
 * says; this only shows it. The clock is the notification's own chronometer, so it keeps ticking, up for the workout or down
 * for a rest, while the app is in the background and JavaScript is not running.
 */
class WorkoutNotificationModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val manager: NotificationManager
    get() = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  override fun definition() = ModuleDefinition {
    Name("WorkoutNotification")

    Function("canPost") {
      manager.areNotificationsEnabled()
    }

    // Asks once on Android 13+; the answer is read later with canPost, so nothing waits on it.
    Function("requestPermission") {
      val activity = appContext.currentActivity
      if (Build.VERSION.SDK_INT >= 33 && activity != null &&
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
      ) {
        activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_CODE)
      }
    }

    // atMs < 0 means no clock.
    Function("show") { title: String, text: String, atMs: Double, countDown: Boolean ->
      if (!manager.areNotificationsEnabled()) return@Function false
      val channel = NotificationChannel(CHANNEL, "Workout in progress", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shows your running workout and rest timer."
        setShowBadge(false)
      }
      manager.createNotificationChannel(channel)

      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      val open = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      val builder = Notification.Builder(context, CHANNEL)
        .setSmallIcon(R.drawable.ic_workout)
        .setContentTitle(title)
        .setContentText(text)
        .setContentIntent(open)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setCategory(Notification.CATEGORY_WORKOUT)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setColor(0xFFFF5C8A.toInt())
      if (atMs >= 0) {
        builder.setShowWhen(true).setWhen(atMs.toLong()).setUsesChronometer(true).setChronometerCountDown(countDown)
      } else {
        builder.setShowWhen(false)
      }
      manager.notify(ID, builder.build())
      true
    }

    Function("hide") {
      manager.cancel(ID)
    }
  }

  companion object {
    private const val CHANNEL = "workout"
    private const val ID = 4711
    private const val REQUEST_CODE = 4712
  }
}
