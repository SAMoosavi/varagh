//! Wire contract between the Rust engine and the frontend (plan D2).
//! One request in, one response out; every enum is a string on the wire.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Seat {
    South,
    East,
    North,
    West,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Difficulty {
    Easy,
    Normal,
    Hard,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    TrumpCall,
    Playing,
    HandComplete,
    MatchComplete,
}

/// The only game state the frontend ever receives.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct MatchView {
    pub seq: u32,
    pub phase: Phase,
    pub you: Seat,
    pub difficulty: Difficulty,
    pub target: u8,
    pub scores: [u8; 2],
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Response {
    pub view: MatchView,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Request {
    StartMatch {
        seed: Option<u64>,
        difficulty: Difficulty,
    },
    View,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineError {
    NoMatch,
}

/// Owns the match; `handle` is the only mutation path.
#[derive(Debug, Default)]
pub struct Engine {
    view: Option<MatchView>,
}

impl Engine {
    /// Applies one request. `Err` leaves the engine untouched.
    pub fn handle(&mut self, request: Request) -> Result<Response, EngineError> {
        match request {
            Request::StartMatch { difficulty, .. } => {
                self.view = Some(MatchView {
                    seq: 0,
                    phase: Phase::TrumpCall,
                    you: Seat::South,
                    difficulty,
                    target: crate::MATCH_TARGET,
                    scores: [0, 0],
                });
            }
            Request::View => {}
        }
        self.view
            .clone()
            .map(|view| Response { view })
            .ok_or(EngineError::NoMatch)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn view_of(response: Result<Response, EngineError>) -> MatchView {
        let Ok(Response { view }) = response else {
            panic!("expected a response, got {response:?}");
        };
        view
    }

    #[test]
    fn start_match_then_view_echoes_the_seat_view() {
        let mut engine = Engine::default();
        assert_eq!(engine.handle(Request::View), Err(EngineError::NoMatch));

        let started = view_of(engine.handle(Request::StartMatch {
            seed: Some(42),
            difficulty: Difficulty::Hard,
        }));
        assert_eq!(started.target, crate::MATCH_TARGET);
        assert_eq!(started.scores, [0, 0]);
        assert_eq!(started.seq, 0);
        assert_eq!(started.you, Seat::South);
        assert_eq!(started.phase, Phase::TrumpCall);
        assert_eq!(started.difficulty, Difficulty::Hard);
        assert_eq!(view_of(engine.handle(Request::View)), started);
    }

    #[test]
    fn wire_shape_matches_the_typescript_mirror() {
        fn json<T: serde::Serialize + std::fmt::Debug>(value: &T) -> String {
            match serde_json::to_string(value) {
                Ok(text) => text,
                Err(error) => panic!("serialising {value:?} failed: {error}"),
            }
        }

        assert_eq!(
            json(&Request::StartMatch {
                seed: None,
                difficulty: Difficulty::Normal,
            }),
            r#"{"type":"start_match","seed":null,"difficulty":"normal"}"#
        );
        assert_eq!(json(&Request::View), r#"{"type":"view"}"#);

        let view = MatchView {
            seq: 3,
            phase: Phase::Playing,
            you: Seat::South,
            difficulty: Difficulty::Easy,
            target: 7,
            scores: [2, 1],
        };
        assert_eq!(
            json(&Response { view }),
            r#"{"view":{"seq":3,"phase":"playing","you":"south","difficulty":"easy","target":7,"scores":[2,1]}}"#
        );
    }
}
