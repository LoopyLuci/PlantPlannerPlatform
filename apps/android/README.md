# Plant Survey (Android)

A standalone, offline survey app for a plot: measure points by distance and bearing, record heights,
see the plan, and export the survey as a `.sitescan` file. It needs no network to survey. Only the
updater uses the network.

Status: MVP for device testing. Not yet a public release. See [TODO.md](../../TODO.md) for what is next.

## What it does

- **Sites.** Create, open, and delete surveys. Stored as JSON on the phone (`files/sites/`).
- **Survey.** The first point is the origin. Each later point is measured as a distance and a bearing from
  the point before it, with an optional height. The app shows the plan (north up), area, perimeter, and
  the height range.
- **3D and AR.** A native 3D view of the site, and AR capture: tap the floor to place points, and place beds,
  pots and plants from the Assets panel. A plant tapped inside a pot or bed goes into it. Undo and redo cover every AR change, and the AR settings set the turn step and plant snapping. A saved site is lined
  up again by tapping its origin and second point. Placed objects are saved in the site file.
- **Export.** Save a `.sitescan` to `Downloads/Plant Survey`, or share it through the system share sheet.
  The archive holds `manifest.json` (with SHA-256 for each file), `site.json`, `points.csv` and `README.txt`.
- **Updates.** Shows the installed and the newest published version. Modes: Manual (default), Download only,
  Download and install. Downloads are saved to `Downloads/Plant Survey` and can be shared.

## Updater rules

- Manual is the default. Nothing is checked or downloaded until you tap a button.
- In the two automatic modes the app checks GitHub at launch, at most once a day. When a new version is
  found it asks first. Downloading and installing always needs your yes.
- The source is the repository's GitHub releases tagged `android-v<version>` with an `.apk` asset.
- The downloaded APK must be this app's package and must not be older than the release it came from.
- **Android decides whether an install is silent.** The app asks the system installer not to prompt.
  Android still shows its own confirmation unless this app is the device owner or the installing app
  owns the update. A fully silent install is not possible for a normally installed app.
- An update installs over the old one only if it is signed with the same key. Builds on the test
  phone use this machine's debug key, so they update each other.

## Build and test

Requirements: JDK 17, Android SDK (platform 35, build-tools 35), `apps/android/local.properties` with `sdk.dir`.

```bash
cd apps/android
./gradlew testDebugUnitTest assembleApi29Debug assembleApi28Debug
```

There are two APKs from the same code, one per minimum Android version:

| Flavor | Minimum Android | APK | Example device |
|---|---|---|---|
| `api29` | Android 10 (API 29) | `app/build/outputs/apk/api29/debug/app-api29-debug.apk` | Nokia 7.2 (Android 11) |
| `api28` | Android 9 (API 28) | `app/build/outputs/apk/api28/debug/app-api28-debug.apk` | OnePlus 3 / A3000 (Android 9) |

Android 9 has no MediaStore Downloads, so on that flavor exports go to the app's own folder instead:
`Android/data/org.plantplanner.survey/files/Download/Plant Survey`. Android 10 and later use `Downloads/Plant Survey`.

Test builds are run on a phone connected by USB with USB debugging on. Check that it is listed, then install
the APK for that phone's Android version over the old build:

```bash
adb devices -l
adb install -r app/build/outputs/apk/api28/debug/app-api28-debug.apk
```

Wireless debugging also works (`adb connect <phone-ip>:<port>`), but device tests here use USB.

## Release

Version numbers live in `gradle.properties` (`appVersionName`, `appVersionCode`). Bump both before a release.
Releases are created with `gh` from this machine, so they carry the same debug key as the phone:

```bash
./gradlew assembleApi28Debug
cp app/build/outputs/apk/api28/debug/app-api28-debug.apk "PlantSurvey-<version>.apk"
gh release create android-v<version> "PlantSurvey-<version>.apk" --title "Plant Survey <version>" --notes "<notes>"
```

Release the `api28` build only. It has the lowest minimum, so it installs on every supported phone, and the
self-updater takes the first `.apk` asset in a release. An `api29` APK would be refused on Android 9 phones.

Do not commit keystores. For a public release, create a separate release key outside the repository, and
note that builds signed with a different key cannot update an install signed with another key.
