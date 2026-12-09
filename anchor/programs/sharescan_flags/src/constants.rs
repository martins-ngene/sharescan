use anchor_lang::prelude::*;

#[constant]
pub const FLAG_SEED: &[u8] = b"flag";

#[constant]
pub const STATS_SEED: &[u8] = b"stats";

/// SPL Token program.
pub const TOKEN_PROGRAM_ID: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

/// SPL Token-2022 program.
pub const TOKEN_2022_PROGRAM_ID: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

/// Size of a base SPL mint account; Token-2022 mints with extensions are larger.
pub const MINT_BASE_LEN: usize = 82;
