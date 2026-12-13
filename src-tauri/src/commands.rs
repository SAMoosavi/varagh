use std::sync::Mutex;

use hokm_engine::api::{Engine, EngineError, Request, Response};
use tauri::State;

#[derive(Default)]
pub struct EngineState(Mutex<Engine>);

/// The one IPC entry point (plan D2): a thin wrapper over `Engine::handle`.
#[tauri::command]
pub fn engine_request(
    state: State<'_, EngineState>,
    req: Request,
) -> Result<Response, EngineError> {
    // A poisoned lock means another thread panicked mid-request: recover it by taking the inner
    // engine so one panic does not fail every later request. That is safe only while `handle`
    // leaves no partial state behind (today it swaps one whole `Option` value).
    let mut engine = state
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    engine.handle(req)
}
