package expo.modules.workoutnotification

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * A tap on the notification after Android closed the app but kept it in recents: the activity comes back with the intent it first
 * had, and the tap arrives right after, before any JavaScript is there to hear it. Making it the activity's intent means the app
 * finds it when it asks what it was opened with.
 */
class WorkoutPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context) = listOf(object : ReactActivityLifecycleListener {
    private var activity: Activity? = null

    override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
      this.activity = activity
    }

    override fun onNewIntent(intent: Intent): Boolean {
      activity?.intent = intent
      return false
    }

    override fun onDestroy(activity: Activity) {
      this.activity = null
    }
  })
}
