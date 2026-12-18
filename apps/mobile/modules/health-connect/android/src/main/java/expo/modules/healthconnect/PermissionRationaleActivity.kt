package expo.modules.healthconnect

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle

/**
 * What Health Connect opens when it asks "why does this app want my data?" (the rationale action on Android 13 and older,
 * the view-permission-usage alias on 14 and newer). It shows the privacy policy: the address is the `app.kaizen.PRIVACY_POLICY_URL`
 * meta-data, which the config plugin takes from `extra.privacyPolicyUrl` in app.json. With none set it opens the app instead.
 */
class PermissionRationaleActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val url = packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA).metaData?.getString("app.kaizen.PRIVACY_POLICY_URL")
    val intent = if (url.isNullOrBlank()) packageManager.getLaunchIntentForPackage(packageName) else Intent(Intent.ACTION_VIEW, Uri.parse(url))
    try {
      intent?.let { startActivity(it) }
    } catch (_: ActivityNotFoundException) {
      // no browser: nothing to show
    }
    finish()
  }
}
