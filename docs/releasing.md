# Releasing

Each release is a version tag on GitHub with the APK attached and the changelog entry as its notes.

1. **Changelog.** Move what is new into a dated `## [x.y.z]` section of `CHANGELOG.md` (Added, Changed, Fixed). Write it for the person using the app, not for developers.
2. **Version.** In `apps/mobile/app.json` set `expo.version` to `x.y.z` and raise `expo.android.versionCode` by one. Android only installs an APK over an older one if its version code is higher.
3. **Check.** `pnpm test && pnpm typecheck`, and `cd apps/mobile && npx expo-doctor`.
4. **Build the APK** (64-bit ARM, which is almost every phone made in the last several years):
   ```
   cd apps/mobile
   npx expo prebuild --platform android --no-install
   cd android && ORG_GRADLE_PROJECT_reactNativeArchitectures=arm64-v8a ./gradlew :app:assembleRelease
   ```
   The file is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`. Check it with the Android build tools: `apksigner verify` and `aapt2 dump badging` (package `app.kaizen.fitness`, the right version and version code).
5. **Commit and tag.** `git commit -am "update: version x.y.z"`, then `git tag -a vx.y.z -m "Kaizen x.y.z"` and `git push && git push --tags`.
6. **Publish.** Copy the APK to `kaizen-x.y.z.apk`, then
   ```
   gh release create vx.y.z kaizen-x.y.z.apk --title "Kaizen x.y.z" --notes-file <the changelog section>
   ```
   Put the APK's SHA-256 (`shasum -a 256 kaizen-x.y.z.apk`) at the end of the notes.

## About the signing key

The APK is signed with the debug key that Expo generates, which is fine for installing it yourself. It means every future APK has to come from a project that has the **same** key, or Android will refuse to install it over the old one (you would have to uninstall first, which erases the app's data unless a server holds a copy). The key lives in `apps/mobile/android/app/debug.keystore`, which is not in the repo. **Back it up** (copy it somewhere safe). The Play Store bundle uses a different key, below.

## Play Store bundle

The bundle is signed with a separate upload key that lives outside the repo, in `~/.kaizen/` (`upload-keystore.jks` and `upload.properties`). **Back both files up** somewhere safe, such as a password manager: without them, a later upload needs a Play support request to reset the key. Without `-PkaizenUpload` a release build still uses the debug key, so APKs keep the signature phones already trust.

```
cd apps/mobile && npx expo prebuild --platform android --no-install
cd android && ./gradlew :app:bundleRelease -PkaizenUpload
# android/app/build/outputs/bundle/release/app-release.aab
```

Raise `versionCode` in `app.json` for every upload. Google re-signs what it gives users with its own key, so a copy installed from Play cannot be updated by a GitHub APK, or the other way round.

## Docker image

Pushed by hand to Docker Hub, for both architectures (log in first with `docker login`). Tag it with the commit so a bad push can be rolled back:

```
V=$(git rev-parse --short HEAD)
docker buildx build --platform linux/amd64,linux/arm64 -f server/Dockerfile --build-arg VERSION=$V --provenance=false -t ifeelsam/kaizen:latest -t ifeelsam/kaizen:$V --load .
docker push ifeelsam/kaizen:latest && docker push ifeelsam/kaizen:$V
```

The text for the Docker Hub overview page is in `docs/docker-hub.md`.
