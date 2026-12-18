// Lets the Play Store bundle be signed with the upload key, and nothing else. `./gradlew :app:bundleRelease -PkaizenUpload`
// reads ~/.kaizen/upload.properties (storeFile, storePassword, keyAlias, keyPassword), which lives outside the repo.
// Without the flag a release build still uses the debug key, so the APKs on GitHub keep the signature phones already trust
// and update in place. Play re-signs what it distributes with its own key; this one only proves the upload is yours.
const { withAppBuildGradle } = require('@expo/config-plugins');

const MARK = '// kaizen upload signing';

module.exports = function withUploadSigning(config) {
  return withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (g.includes(MARK)) return c;

    const load = `${MARK}
def kaizenUpload = project.hasProperty('kaizenUpload')
def uploadProps = new Properties()
if (kaizenUpload) {
    def f = new File(System.getProperty('user.home'), '.kaizen/upload.properties')
    if (!f.exists()) throw new GradleException("-PkaizenUpload needs " + f + " (storeFile, storePassword, keyAlias, keyPassword)")
    f.withInputStream { uploadProps.load(it) }
}

`;
    if (!g.includes('\nandroid {')) throw new Error('withUploadSigning: no android { block in app/build.gradle');
    g = g.replace('\nandroid {', `\n${load}android {`);

    g = g.replace(/(signingConfigs \{\s*debug \{[^}]*\})/, `$1
        if (kaizenUpload) {
            upload {
                storeFile file(uploadProps['storeFile'])
                storePassword uploadProps['storePassword']
                keyAlias uploadProps['keyAlias']
                keyPassword uploadProps['keyPassword']
            }
        }`);

    // only the release build type's line, not the debug one
    g = g.replace(/(release \{[^}]*?)signingConfig signingConfigs\.debug/, '$1signingConfig kaizenUpload ? signingConfigs.upload : signingConfigs.debug');
    if (!g.includes('signingConfigs.upload : ')) throw new Error('withUploadSigning: could not find the release signing line');

    c.modResults.contents = g;
    return c;
  });
};
