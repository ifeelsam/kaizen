// Declares what Android needs before Health Connect will talk to the app: the permissions we ask for, the screen
// Health Connect opens to explain them (our main screen), and visibility of the Health Connect app on Android 13 and older.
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

    // Android 13 and older: Health Connect opens this to show why we want the data.
    main['intent-filter'] = main['intent-filter'] ?? [];
    const rationale = 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE';
    if (!main['intent-filter'].some((f) => (f.action ?? []).some((a) => a.$['android:name'] === rationale))) main['intent-filter'].push({ action: [{ $: { 'android:name': rationale } }] });

    // Android 14 and newer: the same, as a "view permission usage" alias of the main screen.
    app['activity-alias'] = app['activity-alias'] ?? [];
    if (!app['activity-alias'].some((a) => a.$['android:name'] === 'ViewPermissionUsageActivity')) {
      app['activity-alias'].push({
        $: { 'android:name': 'ViewPermissionUsageActivity', 'android:exported': 'true', 'android:targetActivity': '.MainActivity', 'android:permission': 'android.permission.START_VIEW_PERMISSION_USAGE' },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.intent.action.VIEW_PERMISSION_USAGE' } }], category: [{ $: { 'android:name': 'android.intent.category.HEALTH_PERMISSIONS' } }] }],
      });
    }
    return c;
  });
};
