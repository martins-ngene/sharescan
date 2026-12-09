//! ShareScan community flags.
//!
//! A wallet flags a token mint for one reason ("I couldn't sell", "liquidity
//! was pulled", ...), optionally naming the account that shilled it. Each
//! (mint, flagger) pair gets one Flag account, so a wallet can flag a token
//! once and spam costs rent. A per-mint TokenFlagStats account keeps running
//! counts so the app can show "12 on-chain flags" with a single read.
//!
//! Seeker Genesis badges are verified off-chain by the ShareScan indexer
//! (it checks the flagger's wallet for the SGT), not by this program.

pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("6ZWRPxEsosgpJMrNECEbmWfcR89Tic94zs7qohbLQgDG");

#[program]
pub mod sharescan_flags {
    use super::*;

    /// Flag `mint` for `reason`. `source_handle` is the normalised X/Telegram
    /// handle that shared the token (lowercase, no "@", zero padded), or all zeros.
    pub fn submit_flag(ctx: Context<SubmitFlag>, reason: FlagReason, source_handle: [u8; 32]) -> Result<()> {
        crate::instructions::submit_flag::handle_submit_flag(ctx, reason, source_handle)
    }

    /// Withdraw your flag. Closes the Flag account and refunds its rent to you.
    pub fn retract_flag(ctx: Context<RetractFlag>) -> Result<()> {
        crate::instructions::retract_flag::handle_retract_flag(ctx)
    }
}
