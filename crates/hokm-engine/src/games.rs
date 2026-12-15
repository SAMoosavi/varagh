//! The game registry: the one file that dispatches on which game is running (plan I1, T1).

use crate::api::{bot_turn, Action, BotTurn, Difficulty, EngineError, Game, MatchView, Seat};
use crate::bidel;
use crate::hokm::GameState;
use crate::shelem;

/// The games the engine can hold (plan D1, D2). Each state machine lives in its own module; this
/// enum is the one dispatch point, so the command surface, the view and the fixture stay one.
#[derive(Debug)]
pub enum AnyGame {
    Hokm(GameState),
    Shelem(shelem::GameState),
    Bidel(bidel::GameState),
}

impl AnyGame {
    pub fn new(game: Game, seed: Option<u64>, difficulty: Difficulty) -> Self {
        match game {
            Game::Hokm => Self::Hokm(GameState::new_match(seed, difficulty)),
            Game::Shelem => Self::Shelem(shelem::GameState::new_match(seed, difficulty)),
            Game::Bidel => Self::Bidel(bidel::GameState::new_match(seed, difficulty)),
        }
    }

    pub fn game(&self) -> Game {
        match self {
            Self::Hokm(_) => Game::Hokm,
            Self::Shelem(_) => Game::Shelem,
            Self::Bidel(_) => Game::Bidel,
        }
    }

    pub fn view(&self, seat: Seat) -> MatchView {
        match self {
            Self::Hokm(state) => state.view(seat),
            Self::Shelem(state) => state.view(seat),
            Self::Bidel(state) => state.view(seat),
        }
    }

    pub fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        match self {
            Self::Hokm(state) => state.act(seq, action),
            Self::Shelem(state) => state.act(seq, action),
            Self::Bidel(state) => state.act(seq, action),
        }
    }

    /// One bot decision for the seat on turn. Hokm answers from the Hokm state; Shelem answers a
    /// bid or a pass, a discard and a card from its own state (T10); Bidel answers its pass and its
    /// card through its own levels (T7). Polling stays the same pure, idempotent read in every game.
    pub fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        match self {
            Self::Hokm(state) => bot_turn(state, seat, level),
            Self::Shelem(state) => state.bot_turn(seat, level),
            Self::Bidel(state) => state.bot_turn(seat, level),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_game_starts_at_seq_zero_in_its_own_view() {
        let games = [Game::Hokm, Game::Shelem, Game::Bidel];
        for game in games {
            let state = AnyGame::new(game, Some(7), Difficulty::Normal);
            assert_eq!(state.game(), game);
            let view = state.view(Seat::South);
            assert_eq!(view.game, game);
            assert_eq!(view.seq, 0);
        }
        assert_eq!(games.len(), 3);
    }
}
