//! Deterministic RNG for deals and bot choices (plan D4, AC-28).
//!
//! SplitMix64 (Steele, Lea & Flood 2014): integer-only arithmetic, so the stream is identical on
//! every platform and every optimisation level. It is in-repo instead of a dependency because
//! `rand`/`fastrand` do not promise a stable stream across versions — "same seed ⇒ byte-identical
//! output" would silently break on `cargo update`. The test vectors below pin the stream.

const GAMMA: u64 = 0x9E37_79B9_7F4A_7C15;
const MIX_A: u64 = 0xBF58_476D_1CE4_E5B9;
const MIX_B: u64 = 0x94D0_49BB_1331_11EB;

/// Seeded SplitMix64 generator. Reproducible: `Rng::new(seed)` always yields the same sequence.
#[derive(Clone, Debug)]
pub struct Rng {
    state: u64,
}

impl Rng {
    pub const fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(GAMMA);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(MIX_A);
        z = (z ^ (z >> 27)).wrapping_mul(MIX_B);
        z ^ (z >> 31)
    }

    /// Uniform value in `0..n`, without modulo bias.
    ///
    /// `2^64` is not a multiple of `n`, so `x % n` would favour the low residues. Values at or
    /// above the largest multiple of `n` are rejected and redrawn; each draw still yields an
    /// unbiased value, and the loop terminates with probability 1 (`n > 1`).
    ///
    /// `below(0)` and `below(1)` return 0 so a caller with an empty range cannot panic.
    pub fn below(&mut self, n: u64) -> u64 {
        if n <= 1 {
            return 0;
        }
        let zone = u64::MAX - u64::MAX % n;
        loop {
            let x = self.next_u64();
            if x < zone {
                return x % n;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ac28_stream_is_pinned_to_the_splitmix64_reference_vectors() {
        let mut rng = Rng::new(0);
        assert_eq!(rng.next_u64(), 0xE220_A839_7B1D_CDAF);
        assert_eq!(rng.next_u64(), 0x6E78_9E6A_A1B9_65F4);
        assert_eq!(rng.next_u64(), 0x06C4_5D18_8009_454F);
        assert_eq!(rng.next_u64(), 0xF88B_B8A8_724C_81EC);

        let mut rng = Rng::new(42);
        assert_eq!(rng.next_u64(), 0xBDD7_3226_2FEB_6E95);
        assert_eq!(rng.next_u64(), 0x28EF_E333_B266_F103);
    }

    #[test]
    fn ac28_same_seed_reproduces_the_same_sequence() {
        let (mut a, mut b) = (Rng::new(7), Rng::new(7));
        for _ in 0..1_000 {
            assert_eq!(a.next_u64(), b.next_u64());
        }
        let (mut a, mut b) = (Rng::new(7), Rng::new(8));
        assert_ne!(a.next_u64(), b.next_u64());
    }

    #[test]
    fn below_stays_in_range_and_covers_every_residue() {
        let mut rng = Rng::new(2026);
        let mut seen = [0u32; 52];
        for _ in 0..10_000 {
            let value = rng.below(52);
            assert!(value < 52);
            seen[value as usize] += 1;
        }
        assert!(seen.iter().all(|&count| count > 0), "every residue appears");
        assert_eq!(rng.below(1), 0);
        assert_eq!(rng.below(0), 0);
        assert!(rng.below(2) <= 1);
        for _ in 0..100 {
            assert!(rng.below(u64::MAX) < u64::MAX);
            assert!(rng.below(u64::MAX / 3 + 1) <= u64::MAX / 3);
        }
    }
}
