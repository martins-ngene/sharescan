use anchor_lang::prelude::*;

use crate::{constants::*, state::*};

#[derive(Accounts)]
pub struct RetractFlag<'info> {
    #[account(mut)]
    pub flagger: Signer<'info>,

    #[account(
        mut,
        close = flagger,
        has_one = flagger,
        seeds = [FLAG_SEED, flag.mint.as_ref(), flagger.key().as_ref()],
        bump = flag.bump
    )]
    pub flag: Account<'info, Flag>,

    #[account(
        mut,
        seeds = [STATS_SEED, flag.mint.as_ref()],
        bump = stats.bump
    )]
    pub stats: Account<'info, TokenFlagStats>,
}

pub fn handle_retract_flag(ctx: Context<RetractFlag>) -> Result<()> {
    let reason = ctx.accounts.flag.reason;
    let stats = &mut ctx.accounts.stats;
    stats.total = stats.total.saturating_sub(1);
    let slot = &mut stats.by_reason[reason.index()];
    *slot = slot.saturating_sub(1);

    emit!(FlagRetracted {
        flagger: ctx.accounts.flagger.key(),
        mint: ctx.accounts.flag.mint,
        reason,
    });
    Ok(())
}
