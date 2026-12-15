import { SwapReceipt, SwipeApproval } from '../flow/shared-swap'
import { registerPushAfterWatch } from '../flow/notifications'
import { RiskAck } from '../scan/verdict-content'
import {
  createRecentSignatureConfirmationPromiseFactory,
  getTimeoutPromise,
  waitForRecentTransactionConfirmationUntilTimeout,
} from '@solana/transaction-confirmation'
import { buildFlagMemo, getFlagTokenInstructions } from '@project/anchor'
import {
  FLAG_REASON_LABELS,
  FLAG_REASONS,
  SOL_MINT,
  decodeSwapTransaction,
  toBaseUnits,
  ShareScanApiError,
  type RiskLevel,
  type TokenSummary,
  type FlagReason,
  type ShillerProfile,
} from '@sharescan/sdk'
import {
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionMessageWithSingleSendingSigner,
  createTransactionMessage,
  getBase58Decoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  signature as transactionSignature,
} from '@solana/kit'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native'
import { Art } from '../flow/art'
import { formatError } from '../../utils/format-error'
import { withDeviceClient } from '../api/device-client'
import { getPreference } from './preferences'
import { Button, colors, Copy, regular } from './ui'

function Choice({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string
  selected: boolean
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.choice, selected && { borderColor: colors.green }]}
    >
      <Copy color={selected ? colors.green : colors.white}>{label}</Copy>
    </Pressable>
  )
}

export function FlagAction({
  profile,
  token,
  sourceHandle,
  onSigning,
}: {
  profile?: ShillerProfile
  token?: TokenSummary
  sourceHandle?: string
  onSigning: (signing: boolean) => void
}) {
  const { account, client, getTransactionSigner } = useMobileWallet()
  const queryClient = useQueryClient()
  const tokens = token
    ? [token]
    : [...new Map((profile?.shares ?? []).map((share) => [share.mint, share.token])).values()]
  const handle = sourceHandle ?? profile?.handle
  const [mint, setMint] = useState(tokens[0]?.mint)
  const [reason, setReason] = useState<FlagReason | null>(null)
  const mutation = useMutation({
    onMutate: () => onSigning(true),
    onSettled: () => onSigning(false),
    mutationFn: async () => {
      if (!account || !mint || !reason) throw new Error('Connect a wallet and choose a token and reason.')
      const { context, value } = await client.rpc.getLatestBlockhash().send()
      const signer = getTransactionSigner(account.address, context.slot)
      const program = process.env.EXPO_PUBLIC_SHARESCAN_FLAGS_PROGRAM_ID
      const instructions = await getFlagTokenInstructions({
        flagger: signer,
        mint: address(mint),
        reason,
        sourceHandle: handle,
        programAddress: program ? address(program) : undefined,
      })
      const message = pipe(
        createTransactionMessage({ version: 0 }),
        (message) => setTransactionMessageFeePayerSigner(signer, message),
        (message) => setTransactionMessageLifetimeUsingBlockhash(value, message),
        (message) => appendTransactionMessageInstructions(instructions, message),
      )
      assertIsTransactionMessageWithSingleSendingSigner(message)
      await signAndSendTransactionMessageWithSigners(message)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['shiller', handle] })
    },
  })

  return (
    <>
      <Copy strong size={22}>
        {token ? 'Flag ' + token.name : 'Flag a shared token'}
      </Copy>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View>
          <Art name="flag-tile" width={44} height={44} />
          <Art name="flag" width={11.9167} height={17.4167} style={{ position: 'absolute', top: 13, left: 15 }} />
        </View>
        <Copy size={12} color={colors.muted}>
          Saved on Solana, visible to ShareScan users
        </Copy>
      </View>
      {mutation.isSuccess ? (
        <Copy color={colors.green}>Flag submitted to Solana.</Copy>
      ) : (
        <>
          {!account && <Copy color={colors.copy}>Connect a wallet from the Wallet tab to flag a token.</Copy>}
          {!tokens.length && <Copy color={colors.copy}>This account has no shared tokens to flag.</Copy>}
          {!token &&
            tokens.map((token) => (
              <Choice
                key={token.mint}
                label={token.name}
                selected={mint === token.mint}
                disabled={mutation.isPending}
                onPress={() => setMint(token.mint)}
              />
            ))}
          {mint && (
            <>
              <Copy size={11} color={colors.muted}>
                WHAT HAPPENED?
              </Copy>
              {FLAG_REASONS.map((value) => (
                <Choice
                  key={value}
                  label={FLAG_REASON_LABELS[value]}
                  selected={reason === value}
                  disabled={mutation.isPending}
                  onPress={() => setReason(value)}
                />
              ))}
              {handle && <Copy color={colors.copy}>This flag counts toward @{handle}’s Shiller Score.</Copy>}
              {reason && (
                <View style={styles.choice}>
                  <Copy size={11} color={colors.muted}>
                    MEMO YOU’LL SIGN
                  </Copy>
                  <Copy>{buildFlagMemo(reason, mint)}</Copy>
                </View>
              )}
              <Copy size={12} color={colors.muted}>
                Your wallet will show the network fee and any account deposit before you approve.
              </Copy>
              <Button
                label={mutation.isPending ? 'Waiting for wallet…' : 'Sign and flag'}
                disabled={!account || !reason || mutation.isPending}
                onPress={() => mutation.mutate()}
              />
            </>
          )}
        </>
      )}
      {mutation.error && (
        <Copy accessibilityRole="alert" color={colors.pink}>
          {formatError(mutation.error)}
        </Copy>
      )}
    </>
  )
}

export function SellAction({
  mint,
  buy = false,
  risk,
  shared,
  onConfirmed,
  onSigning,
}: {
  mint: string
  buy?: boolean
  risk?: RiskLevel
  shared?: boolean
  onConfirmed?: () => void
  onSigning: (signing: boolean) => void
}) {
  const { account, chain, client, signAndSendTransactions } = useMobileWallet()
  const canSell = !!account && chain === 'solana:mainnet'
  const sameMint = mint === SOL_MINT
  const canQuote = !sameMint && (canSell || (!!shared && buy))
  const metadata = useQuery({
    queryKey: ['token', mint],
    queryFn: () => withDeviceClient((api) => api.getToken(mint)),
    enabled: !!mint,
    retry: false,
  })
  const defaults = useQuery({ queryKey: ['preference', 'amount'], queryFn: () => getPreference('amount') })
  const lock = useQuery({ queryKey: ['preference', 'riskLock'], queryFn: () => getPreference('riskLock') })
  const [amount, setAmount] = useState<string | null>(null)
  const input = amount ?? (buy ? (defaults.data ?? '0.5') : '')
  const [readyAt, setReadyAt] = useState(0)
  const [acknowledged, setAcknowledged] = useState(false)
  const watchRoute = useMutation({
    mutationFn: () => withDeviceClient((api) => api.watch(mint, { notifyOnRoute: true })),
    onSuccess: () => {
      registerPushAfterWatch()
      return queryClient.invalidateQueries({ queryKey: ['watchlist'] })
    },
  })
  const queryClient = useQueryClient()
  const [sent, setSent] = useState(false)
  const [receipt, setReceipt] = useState<{ signature: string; seconds: number }>()
  const [custom, setCustom] = useState(false)
  const quote = useMutation({
    onSuccess: () => {
      setAcknowledged(false)
      setReadyAt(Date.now() + 3000)
    },
    mutationFn: async (uiAmount: string) => {
      const decimals = buy ? 9 : metadata.data?.token.decimals
      if (decimals == null) throw new Error('Token decimals are unavailable.')
      const baseUnits = toBaseUnits(uiAmount.trim(), decimals)
      if (BigInt(baseUnits) <= 0n) throw new Error('Enter a positive token amount.')
      const slippageBps = Number((await getPreference('slippage')) ?? 50)
      return withDeviceClient((api) =>
        api.getSwapQuote({
          inputMint: buy ? SOL_MINT : mint,
          outputMint: buy ? mint : SOL_MINT,
          amount: baseUnits,
          slippageBps,
        }),
      )
    },
  })
  const initialQuote = useRef(false)
  const requestQuote = quote.mutate
  useEffect(() => {
    if (!canQuote || !shared || !buy || risk !== 'LOW' || !metadata.data || defaults.isPending || initialQuote.current)
      return
    initialQuote.current = true
    requestQuote(input)
  }, [canQuote, shared, buy, risk, metadata.data, defaults.isPending, input, requestQuote])
  const quoted = quote.data
  const submit = useMutation({
    onMutate: () => onSigning(true),
    onSettled: () => onSigning(false),
    mutationFn: async () => {
      if (!canSell || !account || !quoted || sent) throw new Error('A current quote and mainnet wallet are required.')
      if (buy && !risk) throw new Error('A token risk assessment is required before approving this swap.')
      if (buy && (lock.isPending || lock.isError)) throw new Error('Wait for swap preferences to finish loading.')
      if (buy && risk === 'HIGH' && lock.data !== 'false' && (!acknowledged || Date.now() < readyAt))
        throw new Error('Review the risks and wait three seconds after the quote before approving.')
      if (Date.parse(quoted.expiresAt) <= Date.now()) throw new Error('Quote expired. Get a fresh quote.')
      const { transaction } = await withDeviceClient((api) =>
        api.buildSwapTransaction({
          quoteId: quoted.quoteId,
          userPublicKey: account.address,
        }),
      )
      const { context } = await client.rpc.getLatestBlockhash().send()
      const signatures = await signAndSendTransactions([decodeSwapTransaction(transaction)], context.slot)
      const signed = signatures[0]
      if (!signed) throw new Error('The wallet did not return a signature.')
      setSent(true)
      const signature = getBase58Decoder().decode(signed)
      const submittedAt = Date.now()
      await waitForRecentTransactionConfirmationUntilTimeout({
        commitment: 'confirmed',
        getRecentSignatureConfirmationPromise: createRecentSignatureConfirmationPromiseFactory(client),
        getTimeoutPromise,
        signature: transactionSignature(signature),
      })
      setReceipt({ signature, seconds: (Date.now() - submittedAt) / 1000 })
      onConfirmed?.()
      await withDeviceClient((api) => api.confirmSwap({ quoteId: quoted.quoteId, signature }))
    },
  })

  const symbol = metadata.data?.token.symbol ?? 'token'
  const received = quoted
    ? (Number(quoted.outAmount) / 10 ** (buy ? (metadata.data?.token.decimals ?? 0) : 9)).toLocaleString(undefined, {
        maximumFractionDigits: 8,
      }) +
      ' ' +
      (buy ? symbol : 'SOL')
    : ''
  if (shared && receipt && quoted)
    return (
      <>
        <SwapReceipt
          mint={mint}
          symbol={symbol}
          signature={receipt.signature}
          paid={input + ' ' + (buy ? 'SOL' : symbol)}
          received={received}
          route={quoted.routeLabel}
          seconds={receipt.seconds}
        />
        {submit.error && <Copy color={colors.muted}>Swap confirmed. ShareScan could not save the receipt.</Copy>}
      </>
    )
  if (quote.error instanceof ShareScanApiError && quote.error.code === 'NO_ROUTE')
    return (
      <>
        <View
          style={{
            ...styles.choice,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 24,
          }}
        >
          {(
            [
              ['route-input', 54, 54, buy ? 'SOL' : symbol],
              ['route-link', 52, 3, ''],
              ['route-cross-ring', 38, 38, '×'],
              ['route-link-muted', 52, 3, ''],
              ['route-output', 54, 54, buy ? symbol : 'SOL'],
            ] as const
          ).map(([name, width, height, label]) => (
            <View key={name} style={{ alignItems: 'center', justifyContent: 'center' }}>
              <Art name={name} width={width} height={height} />
              {!!label &&
                (label === '×' ? (
                  <Art name="route-cross" width={17} height={17} style={{ position: 'absolute' }} />
                ) : (
                  <Copy strong size={10} style={{ position: 'absolute' }}>
                    {label}
                  </Copy>
                ))}
            </View>
          ))}
        </View>
        <Copy strong size={24}>
          No swap route yet
        </Copy>
        <Copy color={colors.copy}>
          Jupiter can’t find a pool deep enough to trade this amount. Nothing was sent and no fee was charged.
        </Copy>
        <Copy style={styles.choice}>Watch it and get a push when a route opens</Copy>
        <View style={[styles.choice, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <Art name="retry" width={16.6667} height={16.6667} />
          <Copy>Try a smaller amount</Copy>
        </View>
        <Button
          secondary
          label={buy ? 'Try 0.1 SOL' : 'Change amount'}
          onPress={() => {
            quote.reset()
            if (buy) {
              setAmount('0.1')
              quote.mutate('0.1')
            }
          }}
        />
        <Button
          label={watchRoute.isSuccess ? 'Watching' : watchRoute.isPending ? 'Saving…' : 'Watch token'}
          disabled={watchRoute.isPending || watchRoute.isSuccess}
          onPress={() => watchRoute.mutate()}
        />
        {watchRoute.error && <Copy color={colors.pink}>{formatError(watchRoute.error)}</Copy>}
      </>
    )
  if (submit.isPending)
    return (
      <>
        <Copy color={colors.green} size={12}>
          SWAP IN PROGRESS
        </Copy>
        <Copy strong size={26}>
          {sent ? 'Confirming on Solana' : 'Approve in your wallet'}
        </Copy>
        <Copy color={colors.copy}>Check the transaction amounts in your wallet before approving.</Copy>
        <View style={styles.choice}>
          <Copy size={11} color={colors.muted}>
            YOU PAY YOU GET ≈
          </Copy>
          <Copy strong size={20}>
            {input} {buy ? 'SOL' : symbol} → {received}
          </Copy>
        </View>
        {['Quote locked from Jupiter', 'Waiting for your approval', 'Sending to Solana', 'Confirmed'].map(
          (label, index) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 35 }}>
              {index === (sent ? 2 : 1) ? (
                <ActivityIndicator color={colors.green} />
              ) : (
                <Copy color={index === 0 ? colors.green : colors.muted}>{index === 0 ? '✓' : '○'}</Copy>
              )}
              <Copy strong={index === (sent ? 2 : 1)} color={index > (sent ? 2 : 1) ? colors.muted : colors.white}>
                {label}
              </Copy>
            </View>
          ),
        )}
        <Copy color={colors.copy}>Pending · review or cancel in your wallet</Copy>
      </>
    )
  return (
    <>
      <Copy size={22} strong>
        {buy ? 'Swap for' : 'Sell'} {symbol}
      </Copy>
      {sameMint && <Copy color={colors.copy}>This token is already SOL.</Copy>}
      {!sameMint && !canSell && (
        <Copy color={colors.copy}>
          {account
            ? 'Switch ShareScan to mainnet to approve the swap.'
            : 'Connect a mainnet wallet from the Wallet tab to swap.'}
        </Copy>
      )}
      {metadata.isError && (
        <Copy accessibilityRole="button" color={colors.pink} onPress={() => void metadata.refetch()}>
          Token information unavailable. Tap to retry.
        </Copy>
      )}
      {canQuote && !sent && (
        <>
          {shared && buy && (
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                gap: 8,
                padding: 10,
                backgroundColor: colors.card,
                borderRadius: 12,
              }}
            >
              <View>
                <Copy size={10} color={colors.muted}>
                  YOU PAY
                </Copy>
                <Copy strong size={20}>
                  {input} SOL
                </Copy>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Copy size={10} color={colors.muted}>
                  YOU GET ≈
                </Copy>
                <Copy strong size={20}>
                  {received || '—'}
                </Copy>
              </View>
            </View>
          )}
          {shared && buy && (
            <View style={{ flexDirection: 'row', gap: 5 }}>
              {['0.1', '0.5', '1', 'Custom'].map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: value === 'Custom' ? custom : !custom && input === value }}
                  style={[
                    styles.choice,
                    {
                      flex: 1,
                      padding: 8,
                      alignItems: 'center',
                      borderColor:
                        (!custom && input === value) || (custom && value === 'Custom') ? colors.green : colors.border,
                    },
                  ]}
                  onPress={() => {
                    quote.reset()
                    submit.reset()
                    setCustom(value === 'Custom')
                    if (value !== 'Custom') {
                      setAmount(value)
                      if (metadata.data) quote.mutate(value)
                    }
                  }}
                >
                  <Copy size={12}>{value}</Copy>
                </Pressable>
              ))}
            </View>
          )}
          {(!shared || !buy || custom) && (
            <TextInput
              accessibilityLabel={buy ? 'Amount in SOL' : 'Amount to sell'}
              value={input}
              onChangeText={(value) => {
                setAmount(value)
                quote.reset()
                submit.reset()
              }}
              editable={!submit.isPending && !quote.isPending}
              keyboardType="decimal-pad"
              style={styles.input}
              placeholder={buy ? 'Amount in SOL' : 'Amount to sell'}
              placeholderTextColor={colors.muted}
            />
          )}
          <Button
            label={quote.isPending ? 'Getting quote…' : quoted ? 'Refresh quote' : 'Get quote'}
            secondary
            disabled={!metadata.data || !input.trim() || quote.isPending || submit.isPending}
            onPress={() => {
              submit.reset()
              quote.mutate(input)
            }}
          />
          {quoted && (
            <>
              {(!shared || !buy) && <Copy strong>Estimated receive: {received}</Copy>}
              <Copy size={13} color={colors.copy}>
                {quoted.routeLabel} · Slippage {quoted.slippageBps / 100}%
              </Copy>
              {buy && risk === 'HIGH' && lock.data !== 'false' && (
                <RiskAck
                  key={quoted.quoteId}
                  label={acknowledged ? 'Risk acknowledged' : undefined}
                  onPress={() => setAcknowledged(true)}
                />
              )}
              {shared ? (
                <SwipeApproval
                  disabled={
                    !canSell ||
                    submit.isPending ||
                    quote.isPending ||
                    (buy && (!risk || lock.isPending || lock.isError))
                  }
                  onApprove={() => submit.mutate()}
                />
              ) : (
                <Button
                  label={submit.isPending ? 'Waiting for wallet…' : 'Approve in wallet'}
                  disabled={
                    !canSell ||
                    submit.isPending ||
                    quote.isPending ||
                    (buy && (!risk || lock.isPending || lock.isError))
                  }
                  onPress={() => submit.mutate()}
                />
              )}
            </>
          )}
        </>
      )}
      {sent && (
        <Copy color={colors.green}>
          {submit.isSuccess ? 'Swap confirmed on Solana.' : 'Transaction submitted by your wallet.'}
        </Copy>
      )}
      {(quote.error || submit.error) && (
        <Copy accessibilityRole="alert" color={colors.pink}>
          {formatError(quote.error ?? submit.error)}
        </Copy>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  choice: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  input: {
    borderRadius: 12,
    padding: 12,
    color: colors.white,
    fontFamily: regular,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
})
