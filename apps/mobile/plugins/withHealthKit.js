// What iOS needs before Apple Health will talk to the app: the HealthKit entitlement and the two sentences iOS shows in its
// permission sheet. Background delivery (steps arriving while the app is closed) is a later step and needs its own entitlement.
const { withEntitlementsPlist, withInfoPlist } = require('@expo/config-plugins');

module.exports = function withHealthKit(config) {
  config = withEntitlementsPlist(config, (c) => {
    c.modResults['com.apple.developer.healthkit'] = true;
    c.modResults['com.apple.developer.healthkit.access'] = [];
    return c;
  });
  return withInfoPlist(config, (c) => {
    c.modResults.NSHealthShareUsageDescription = 'Kaizen reads your steps, weight and workouts from Apple Health to fill your rings and trend. Nothing leaves your phone unless you connect your own server.';
    c.modResults.NSHealthUpdateUsageDescription = 'Kaizen saves your workouts, meals and weigh-ins to Apple Health, so they sit with the rest of your health data.';
    return c;
  });
};
