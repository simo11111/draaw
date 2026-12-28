# MIMO DRAW mobile setup

This branch adds Capacitor 8 configuration to the existing React + Vite app.
The website deployment and Cloudflare Worker are not changed.

## App identity

- Display name: MIMO DRAW
- Android application ID / iOS bundle ID: `com.mimo.draw`
- Web build directory: `dist`

## Windows: Android development

Requirements:
- Node.js 22 or newer
- Git
- Android Studio with an Android SDK installed

From the repository root:

```powershell
cd app
npm install
npx cap add android
npm run cap:sync
npx cap open android
```

In Android Studio, allow Gradle sync to finish, select a device or emulator, then press Run.
To create a debug APK, use Build > Build Bundle(s) / APK(s) > Build APK(s).

After each web-code change:

```powershell
npm run cap:sync
```

## iOS

The iOS platform package is included, but generating, compiling, signing, running, and submitting
the iOS app requires macOS with Xcode. On Windows, continue developing the shared React app and
Android app. Later, use a Mac or a macOS cloud CI runner to create/build/sign the iOS project.

Do not put Apple signing certificates, provisioning profiles, Supabase service-role keys,
or Cloudflare secrets in this repository.

## Important project-specific checks before release

- Verify Supabase Auth redirect URLs for the native app.
- Verify the Cloudflare WebSocket URL uses secure `wss://` in production.
- Test drawing canvas touch/stylus input, reconnects, room invitations, audio playback,
  keyboard resize, back navigation, and login on physical Android and iOS devices.
- Test OAuth providers separately; native OAuth may need a browser/deep-link callback flow.
- Keep the existing web build and Cloudflare deployment working independently.
