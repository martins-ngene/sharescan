use anchor_lang::prelude::*;

/// Why a wallet flagged a token. Order is part of the contract: the app and
/// backend map these indexes to labels (`FLAG_REASONS` in @sharescan/sdk).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum FlagReason {
    CantSell,
    LiquidityPulled,
    PaidShill,
    Copycat,
    Other,
}

impl FlagReason {
    pub const COUNT: usize = 5;

    pub fn index(self) -> usize {
        self as usize
    }
}

/// One flag. PDA seeds: ["flag", mint, flagger].
///
/// Field order is fixed so the indexer can filter with memcmp:
/// discriminator 0..8, flagger 8..40, mint 40..72, reason 72,
/// source_handle 73..105, created_at 105..113, bump 113.
#[account]
#[derive(InitSpace)]
pub struct Flag {
    pub flagger: Pubkey,
    pub mint: Pubkey,
    pub reason: FlagReason,
    pub source_handle: [u8; 32],
    pub created_at: i64,
    pub bump: u8,
}

/// Running counts for one mint. PDA seeds: ["stats", mint].
#[account]
#[derive(InitSpace)]
pub struct TokenFlagStats {
    pub mint: Pubkey,
    pub total: u32,
    /// Indexed by FlagReason.
    pub by_reason: [u32; 5],
    pub bump: u8,
}

#[event]
pub struct FlagSubmitted {
    pub flagger: Pubkey,
    pub mint: Pubkey,
    pub reason: FlagReason,
    pub source_handle: [u8; 32],
    pub created_at: i64,
}

#[event]
pub struct FlagRetracted {
    pub flagger: Pubkey,
    pub mint: Pubkey,
    pub reason: FlagReason,
}
