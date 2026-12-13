//! Local Tauri v2 plugin: one command that sets the Android window's keep-screen-on flag.
//!
//! `FLAG_KEEP_SCREEN_ON` is a window flag, not a permission, so this plugin adds no
//! `<uses-permission>` to the Android manifest and the app shows no system dialog (AC-6).

#[cfg(target_os = "android")]
use serde::Serialize;
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};

#[cfg(target_os = "android")]
use tauri::Manager;

/// The Kotlin class's package; `register_android_plugin` loads `<identifier>/<class>`.
#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "app.varagh.keepawake";

#[cfg(target_os = "android")]
struct AwakeHandle<R: Runtime>(tauri::plugin::PluginHandle<R>);

#[cfg(target_os = "android")]
#[derive(Serialize)]
struct KeepAwakePayload {
    awake: bool,
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("keep-awake")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            app.manage(AwakeHandle(
                api.register_android_plugin(PLUGIN_IDENTIFIER, "KeepAwakePlugin")?,
            ));
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![set_keep_awake])
        .build()
}

#[tauri::command]
fn set_keep_awake<R: Runtime>(app: AppHandle<R>, awake: bool) -> Result<(), String> {
    #[cfg(target_os = "android")]
    return app
        .state::<AwakeHandle<R>>()
        .0
        .run_mobile_plugin::<()>("setKeepAwake", KeepAwakePayload { awake })
        .map_err(|error| error.to_string());

    // Desktop is the dev shell, not a shipped target: the browser preview owns the Wake Lock.
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, awake);
        Ok(())
    }
}
