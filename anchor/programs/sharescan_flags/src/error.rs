use anchor_lang::prelude::*;

#[error_code]
pub enum FlagError {
    #[msg("The account is not an SPL Token or Token-2022 mint")]
    InvalidMint,
    #[msg("Source handle must be lowercase a-z, 0-9 or _, zero padded")]
    InvalidHandle,
    #[msg("Flag counter overflowed")]
    CounterOverflow,
}
