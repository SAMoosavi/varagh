//! Dev-only line-JSON bridge for the browser preview: one `Request` per stdin line,
//! one `Response` per stdout line. Spawned by the Vite plugin in `vite.config.ts`.

use std::io::{self, BufRead, Write};

use hokm_engine::api::{Engine, Request};

fn reply(engine: &mut Engine, line: &str) -> String {
    let Ok(request) = serde_json::from_str::<Request>(line) else {
        return serde_json::json!({ "error": "malformed_request" }).to_string();
    };
    match engine.handle(request) {
        Ok(response) => serde_json::to_string(&response)
            .unwrap_or_else(|_| serde_json::json!({ "error": "serialize_failed" }).to_string()),
        Err(error) => serde_json::json!({ "error": error }).to_string(),
    }
}

fn main() -> io::Result<()> {
    let mut engine = Engine::default();
    let mut stdout = io::stdout();
    for line in io::stdin().lock().lines() {
        let line = line?;
        let text = reply(&mut engine, &line);
        if writeln!(stdout, "{text}")
            .and_then(|()| stdout.flush())
            .is_err()
        {
            break; // the dev server went away
        }
    }
    Ok(())
}
