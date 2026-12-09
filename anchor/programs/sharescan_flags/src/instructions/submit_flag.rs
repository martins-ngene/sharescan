use anchor_lang::prelude::*;

use crate::{constants::*, error::FlagError, state::*};

#[derive(Accounts)]
pub struct SubmitFlag<'info> {
    #[account(mut)]
    pub flagger: Signer<'info>,

    /// CHECK: only read to prove it is a token mint; validated in the handler.
    pub mint: UncheckedAccount<'info>,

    #[account(
        init,
        payer = flagger,
        space = 8 + Flag::INIT_SPACE,
        seeds = [FLAG_SEED, mint.key().as_ref(), flagger.key().as_ref()],
        bump
    )]
    pub flag: Account<'info, Flag>,

    #[account(
        init_if_needed,
        payer = flagger,
        space = 8 + TokenFlagStats::INIT_SPACE,
        seeds = [STATS_SEED, mint.key().as_ref()],
        bump
    )]
    pub stats: Account<'info, TokenFlagStats>,

    pub system_program: Program<'info, System>,
}

pub fn handle_submit_flag(ctx: Context<SubmitFlag>, reason: FlagReason, source_handle: [u8; 32]) -> Result<()> {
    let mint = &ctx.accounts.mint;
    let owner = *mint.owner;
    require!(
        (owner == TOKEN_PROGRAM_ID || owner == TOKEN_2022_PROGRAM_ID) && mint.data_len() >= MINT_BASE_LEN,
        FlagError::InvalidMint
    );
    require!(is_valid_handle(&source_handle), FlagError::InvalidHandle);

    let now = Clock::get()?.unix_timestamp;

    let flag = &mut ctx.accounts.flag;
    flag.flagger = ctx.accounts.flagger.key();
    flag.mint = mint.key();
    flag.reason = reason;
    flag.source_handle = source_handle;
    flag.created_at = now;
    flag.bump = ctx.bumps.flag;

    let stats = &mut ctx.accounts.stats;
    if stats.total == 0 && stats.mint == Pubkey::default() {
        stats.mint = mint.key();
        stats.bump = ctx.bumps.stats;
    }
    stats.total = stats.total.checked_add(1).ok_or(FlagError::CounterOverflow)?;
    let slot = &mut stats.by_reason[reason.index()];
    *slot = slot.checked_add(1).ok_or(FlagError::CounterOverflow)?;

    emit!(FlagSubmitted {
        flagger: flag.flagger,
        mint: flag.mint,
        reason,
        source_handle,
        created_at: now,
    });
    Ok(())
}

/// Lowercase a-z, 0-9 and '_', then only zero bytes. All zeros means "no handle".
pub fn is_valid_handle(handle: &[u8; 32]) -> bool {
    let len = handle.iter().position(|b| *b == 0).unwrap_or(32);
    handle[..len]
        .iter()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'_')
        && handle[len..].iter().all(|b| *b == 0)
}

#[cfg(test)]
mod tests {
    use super::is_valid_handle;

    fn pad(s: &str) -> [u8; 32] {
        let mut out = [0u8; 32];
        out[..s.len()].copy_from_slice(s.as_bytes());
        out
    }

    #[test]
    fn accepts_normalised_handles() {
        assert!(is_valid_handle(&pad("cryptoalpha_")));
        assert!(is_valid_handle(&[0u8; 32]));
    }

    #[test]
    fn rejects_bad_handles() {
        assert!(!is_valid_handle(&pad("CryptoAlpha")));
        assert!(!is_valid_handle(&pad("@alpha")));
        let mut gap = pad("ab");
        gap[5] = b'c';
        assert!(!is_valid_handle(&gap));
    }
}
