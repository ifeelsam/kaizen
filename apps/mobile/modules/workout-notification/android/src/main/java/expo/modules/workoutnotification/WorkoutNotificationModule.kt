package expo.modules.workoutnotification

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** What the app's JavaScript can ask of the live workout. Everything it shows and does is in LiveWorkout and LiveSurface. */
class WorkoutNotificationModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private val manager: NotificationManager
    get() = context.getSystemService(NotificationManager::class.java)

  private val listener: (Live?) -> Unit = { sendEvent("change", mapOf("live" to it?.toMap())) }

  override fun definition() = ModuleDefinition {
    Name("WorkoutNotification")
    Events("change")

    OnCreate { LiveSurface.onChange = listener }
    OnDestroy { if (LiveSurface.onChange === listener) LiveSurface.onChange = null }

    // Asks once on Android 13+; nothing waits on the answer.
    Function("requestPermission") {
      val activity = appContext.currentActivity
      if (Build.VERSION.SDK_INT >= 33 && activity != null &&
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
      ) {
        activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_CODE)
      }
    }

    // The app changed the workout: redraw the notification from the database.
    AsyncFunction("refresh") { LiveSurface.refresh(context)?.toMap() }

    AsyncFunction("live") { LiveSurface.read(context)?.toMap() }

    AsyncFunction("press") { button: String, buttons: String, setId: String? ->
      LiveSurface.press(context, Button.valueOf(button), buttons, setId)?.toMap()
    }

    Function("setPhotos") { photos: Map<String, String> -> LiveSurface.setPhotos(context, photos) }

    // The camera hole, in dp from the top left of the window. Null when the phone has none at the top.
    Function("cutout") {
      val window = appContext.currentActivity?.window ?: return@Function null
      if (Build.VERSION.SDK_INT < 29) return@Function null
      val hole = window.decorView.rootWindowInsets?.displayCutout?.boundingRectTop ?: return@Function null
      if (hole.isEmpty) return@Function null
      val dp = context.resources.displayMetrics.density
      mapOf("x" to hole.exactCenterX() / dp, "y" to hole.exactCenterY() / dp, "width" to hole.width() / dp, "screen" to window.decorView.width / dp)
    }

    // What the phone still keeps switched off, and the settings page where it is switched on.
    Function("access") {
      mapOf(
        // The first Android 16 has the API but neither Live Updates nor a page to allow them: nothing to ask for there.
        "liveUpdates" to (Build.VERSION.SDK_INT < 36 || manager.canPostPromotedNotifications() || Intent(LIVE_UPDATES_PAGE).resolveActivity(context.packageManager) == null),
        "exactAlarms" to (Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()),
      )
    }

    Function("openAccess") { which: String ->
      val app = Uri.parse("package:${context.packageName}")
      val page = when {
        which == "liveUpdates" && Build.VERSION.SDK_INT >= 36 -> Intent(LIVE_UPDATES_PAGE)
        which == "exactAlarms" && Build.VERSION.SDK_INT >= 31 -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app)
        else -> return@Function
      }
      val open = { i: Intent -> context.startActivity(i.putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
      // Not every maker ships these pages.
      runCatching { open(page) }.onFailure { runCatching { open(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)) } }
      Unit
    }
  }

  private fun Live.toMap() = mapOf(
    "phase" to phase.name, "buttons" to buttons, "sessionId" to sessionId, "setId" to setId, "exerciseId" to exerciseId, "title" to title, "detail" to detail, "lime" to lime,
    "setNumber" to setNumber, "setCount" to setCount, "setsDoneHere" to setsDoneHere, "weight" to weight, "unit" to unit, "reps" to reps, "bodyweight" to bodyweight, "compact" to compact,
    "restEndsAt" to restEndsAt.toDouble(), "restTotalMs" to restTotalMs.toDouble(), "minutes" to minutes,
  )

  companion object {
    private const val REQUEST_CODE = 4712
  }
}

private const val LIVE_UPDATES_PAGE = "android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS" // Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS
