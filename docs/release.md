# Releases

Every push to `main` — in practice, every merged pull request — runs the gates, builds a signed
Android APK and publishes it to the repository's **Releases** page. Pull requests run the same gates
and publish nothing, so a failure shows up before merge instead of on the release page. The whole
flow is `.github/workflows/release.yml`; it can also be started by hand from the Actions tab
(`workflow_dispatch`).

Merging is what publishes, so merge with a merge or squash commit (any push to `main` triggers it);
there is no separate tagging step.

## One-time setup

The workflow needs the **same keystore** local UAT builds used (`~/.varagh-uat/varagh-uat.jks`,
alias `varagh-uat`), so a release installs over an existing UAT install instead of being rejected as
a different app. Add four repository secrets (`gh` reads stdin for the values):

```bash
base64 -w0 ~/.varagh-uat/varagh-uat.jks | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEYSTORE_PASSWORD < ~/.varagh-uat/keystore-password.txt
gh secret set ANDROID_KEY_ALIAS --body varagh-uat
gh secret set ANDROID_KEY_PASSWORD < ~/.varagh-uat/keystore-password.txt
```

`GITHUB_TOKEN` is provided by Actions; no other secret is needed.

## What a release contains

A tag `v<version>-build.<run>`, where `<version>` comes from `src-tauri/tauri.conf.json`, and one
asset `varagh-<version>-arm64.apk` (Android 7+, arm64 — every phone from the last several years).
The tag is created on the merged commit. The release notes carry the commit, the version and the
APK's SHA-256.

The job refuses to publish an APK that declares `INTERNET`: the shipped app is offline by design.

## Installing on the phone

Open the Releases page **on the phone**, download the `.apk`, and allow "Install unknown apps" for
the browser when Android asks. Later releases install over the old one without uninstalling —
provided they are signed with the same key. If Android says "App not installed", the installed copy
was signed with another key: uninstall it once, then install from the release.

## Opening it on an emulator

The published APK is arm64-only. An x86_64 emulator runs it through `libndk_translation`: the
process starts, the Rust library loads, but the WebView stays blank. That is the translation layer,
not the release — it says nothing about the phone. Build the emulator's own ABI instead:

```bash
export ANDROID_HOME=~/Android/Sdk NDK_HOME=~/Android/Sdk/ndk/27.2.12479018
pnpm tauri android build --apk --target x86_64
# zipalign + apksigner with the UAT keystore, as the gate does, then:
adb install -r varagh-0.1.0-emulator-x86_64.apk
```

AVD `varagh` (Pixel 6, API 36):

```bash
emulator -avd varagh -no-snapshot -no-boot-anim -no-audio -gpu swiftshader_indirect
```

`-gpu swiftshader_indirect` is required on this machine: there is no DRM render node, so
`-gpu auto` logs `MESA: Failed to open rendernode` and paints nothing.

## What the gate runs

`verify`: `pnpm lint`, `pnpm build`, `pnpm test`, `cargo test --workspace`,
`cargo clippy --workspace --all-targets -- -D warnings`, `cargo fmt --all --check`. The Rust half
builds `src-tauri`, so the job installs Tauri's Linux system libraries first (glib, webkit2gtk,
gtk3 and friends) — without them `cargo test` fails on `glib-2.0` before running a test.

`apk`: installs JDK 21, Android SDK 37, build-tools 37.0.0 and NDK 27.2.12479018, builds with
`pnpm tauri android build --apk --target aarch64`, then zipaligns and signs with `apksigner` — the
gradle template has no signing config, and this is the exact chain that produced the first UAT APK.

**Not in the gate:** `pnpm e2e`. It needs a dev server with a live engine and its timing assertions
(hold length, bot pacing) are calibrated for a quiet machine, so it stays a local gate. Run it
before merging:

```bash
pnpm e2e
```

## Rolling back

Releases are just artifacts. To withdraw a build, run `gh release delete <tag>` and install the
previous tag; the app keeps no server state, so there is nothing else to undo.
