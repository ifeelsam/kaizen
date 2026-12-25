package expo.modules.workoutnotification

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri

/** The notification's buttons, its swipe-away, and the end of a rest. Runs with the app closed: no JavaScript is needed. */
class WorkoutReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val uri = intent.data ?: return
    val app = context.applicationContext
    val pending = goAsync()
    LiveSurface.background {
      try {
        when (intent.action) {
          PRESS -> LiveSurface.press(app, Button.valueOf(uri.getQueryParameter("button")!!), uri.getQueryParameter("on")!!, uri.getQueryParameter("set"))
          REST_OVER -> LiveSurface.restOver(app)
          DISMISSED -> LiveSurface.dismissed(app, uri.getQueryParameter("session")!!)
        }
      } finally {
        pending.finish()
      }
    }
  }

  companion object {
    private const val PRESS = "app.kaizen.live.PRESS"
    private const val REST_OVER = "app.kaizen.live.REST_OVER"
    private const val DISMISSED = "app.kaizen.live.DISMISSED"

    /** What was on screen is part of the address, so each state has its own intents and an old one can never be rewritten. */
    internal fun press(context: Context, button: Button, live: Live) = intent(context, PRESS, uri("press").appendQueryParameter("button", button.name).appendQueryParameter("on", live.buttons).apply { live.setId?.let { appendQueryParameter("set", it) } })

    fun restOver(context: Context) = intent(context, REST_OVER, uri("rest-over"))
    fun dismissed(context: Context, sessionId: String) = intent(context, DISMISSED, uri("dismissed").appendQueryParameter("session", sessionId))

    private fun uri(path: String) = Uri.Builder().scheme("kaizen-live").authority(path)

    private fun intent(context: Context, action: String, uri: Uri.Builder): PendingIntent =
      PendingIntent.getBroadcast(
        context, 0,
        // Foreground: a button press should not wait behind other apps' broadcasts.
        Intent(action, uri.build(), context, WorkoutReceiver::class.java).addFlags(Intent.FLAG_RECEIVER_FOREGROUND),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
      )
  }
}
