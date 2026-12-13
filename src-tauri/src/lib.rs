mod commands;

use commands::EngineState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .manage(EngineState::default())
        .invoke_handler(tauri::generate_handler![commands::engine_request])
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("error while running the Varagh window: {error}");
    }
}
