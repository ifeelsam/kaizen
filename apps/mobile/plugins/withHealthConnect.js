// Declares what Android needs before Health Connect will talk to the app: the permissions we ask for, the screen
// Health Connect opens to explain them (it opens the privacy policy), and visibility of the Health Connect app on Android 13 and older.
const { withAndroidManifest, AndroidConfig } = require('@expo/config-plugins');

const PERMISSIONS = [
  'android.permission.health.READ_STEPS',
  'android.permission.health.READ_WEIGHT',
  'android.permission.health.READ_EXERCISE',
  'android.permission.health.WRITE_WEIGHT',
  'android.permission.health.WRITE_EXERCISE',
  'android.permission.health.WRITE_NUTRITION',
  'android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND',
  'android.permission.health.READ_HEALTH_DATA_HISTORY',
];

module.exports = function withHealthConnect(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;

    manifest['uses-permission'] = manifest['uses-permission'] ?? [];
    for (const name of PERMISSIONS) {
      if (!manifest['uses-permission'].some((p) => p.$['android:name'] === name)) manifest['uses-permission'].push({ $: { 'android:name': name } });
    }

    manifest.queries = manifest.queries ?? [];
    const pkg = 'com.google.android.apps.healthdata';
    if (!manifest.queries.some((q) => (q.package ?? []).some((p) => p.$['android:name'] === pkg))) manifest.queries.push({ package: [{ $: { 'android:name': pkg } }] });

    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);

    // Health Connect asks "why does this app want my data?" by opening one of two entry points (Android 13 and older: the
    // rationale action; 14 and newer: the view-permission-usage alias). Both go to a small screen that opens the privacy policy.
    const RATIONALE = 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE';
    const SCREEN = 'expo.modules.healthconnect.PermissionRationaleActivity';
    // An earlier version sent the rationale to the main screen; take that out so a rebuild over an old android/ folder is right.
    main['intent-filter'] = (main['intent-filter'] ?? []).filter((f) => !(f.action ?? []).some((a) => a.$['android:name'] === RATIONALE));

    app.activity = app.activity ?? [];
    if (!app.activity.some((a) => a.$['android:name'] === SCREEN)) {
      app.activity.push({
        $: { 'android:name': SCREEN, 'android:exported': 'true', 'android:theme': '@android:style/Theme.NoDisplay', 'android:excludeFromRecents': 'true', 'android:noHistory': 'true' },
        'intent-filter': [{ action: [{ $: { 'android:name': RATIONALE } }] }],
      });
    }

    app['activity-alias'] = (app['activity-alias'] ?? []).filter((a) => a.$['android:name'] !== 'ViewPermissionUsageActivity');
    app['activity-alias'].push({
      $: { 'android:name': 'ViewPermissionUsageActivity', 'android:exported': 'true', 'android:targetActivity': SCREEN, 'android:permission': 'android.permission.START_VIEW_PERMISSION_USAGE' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.intent.action.VIEW_PERMISSION_USAGE' } }], category: [{ $: { 'android:name': 'android.intent.category.HEALTH_PERMISSIONS' } }] }],
    });

    // The policy address lives in one place, app.json `extra.privacyPolicyUrl`; the Settings link reads it from there too.
    const url = c.extra?.privacyPolicyUrl;
    app['meta-data'] = (app['meta-data'] ?? []).filter((m) => m.$['android:name'] !== 'app.kaizen.PRIVACY_POLICY_URL');
    if (url) app['meta-data'].push({ $: { 'android:name': 'app.kaizen.PRIVACY_POLICY_URL', 'android:value': url } });
    return c;
  });
};
