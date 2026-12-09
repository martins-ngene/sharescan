#!/usr/bin/env node
// Builds a program's IDL with plain cargo, the same way `anchor build` does it,
// for machines that have Rust but not the Anchor/Solana CLIs.
//
//   node anchor/scripts/build-idl.mjs sharescan_flags
//
// Writes anchor/target/idl/<program>.json. `anchor build` overwrites it with an
// equivalent file, so either path works with `npm run codama:flags`.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const program = process.argv[2]
if (!program) {
  console.error('usage: build-idl.mjs <program_name>')
  process.exit(1)
}

const anchorDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const output = execFileSync(
  'cargo',
  [
    'test',
    '-p',
    program,
    '--features',
    'idl-build',
    '__anchor_private_print_idl',
    '--',
    '--show-output',
    '--quiet',
    '--test-threads=1',
  ],
  {
    cwd: anchorDir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      ...process.env,
      ANCHOR_IDL_BUILD_RESOLUTION: 'TRUE',
      ANCHOR_IDL_BUILD_SKIP_LINT: 'TRUE',
      ANCHOR_IDL_BUILD_PROGRAM_PATH: join(anchorDir, 'programs', program),
    },
  },
)

// Anchor 1.1 prints the address block as JSON ("\"6ZWR…\""), 1.2 as a bare string.
const parseBlock = (kind, text) => {
  if (kind !== 'address') return JSON.parse(text)
  const trimmed = text.trim()
  return trimmed.startsWith('"') ? JSON.parse(trimmed) : trimmed
}
const blocks = [...output.matchAll(/--- IDL begin (\w+) ---\n([\s\S]*?)\n--- IDL end \1 ---/g)].map((m) => ({
  kind: m[1],
  json: parseBlock(m[1], m[2]),
}))

const idl = blocks.find((b) => b.kind === 'program')?.json
if (!idl) throw new Error('No program IDL in cargo output')
idl.address = blocks.find((b) => b.kind === 'address')?.json ?? ''
idl.constants = blocks.filter((b) => b.kind === 'const').map((b) => b.json)
idl.errors = blocks.find((b) => b.kind === 'errors')?.json ?? []
idl.events = []
idl.types ??= []
for (const { json } of blocks.filter((b) => b.kind === 'event')) {
  idl.events.push(json.event)
  idl.types.push(...json.types)
}

// Strip module paths ("sharescan_flags::state::Flag" -> "Flag") like the CLI.
const shortName = (name) => name.split('::').pop()
const rename = (node) => {
  if (Array.isArray(node)) return node.forEach(rename)
  if (!node || typeof node !== 'object') return
  for (const [key, value] of Object.entries(node)) {
    if (key === 'name' && typeof value === 'string') node[key] = shortName(value)
    else rename(value)
  }
}
rename(idl)

// Dedupe types and sort like `anchor build` so diffs stay stable.
const byName = (a, b) => a.name.localeCompare(b.name)
idl.types = [...new Map(idl.types.map((t) => [t.name, t])).values()].sort(byName)
idl.instructions.sort(byName)
idl.accounts?.sort(byName)
idl.events.sort(byName)
idl.constants.sort(byName)
if (!idl.events.length) delete idl.events
if (!idl.constants.length) delete idl.constants

const ordered = Object.fromEntries(
  ['address', 'metadata', 'docs', 'instructions', 'accounts', 'events', 'errors', 'types', 'constants']
    .filter((key) => idl[key] !== undefined)
    .map((key) => [key, idl[key]]),
)

const outFile = join(anchorDir, 'target', 'idl', `${program}.json`)
mkdirSync(dirname(outFile), { recursive: true })
writeFileSync(outFile, JSON.stringify(ordered, null, 2) + '\n')
console.log(`Wrote ${outFile}`)
