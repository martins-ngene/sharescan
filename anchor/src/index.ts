// Typed clients for the Anchor programs in this workspace. Import from
// '@project/anchor' anywhere in the app.
import HelloWorldIDL from '../target/idl/hello_world.json'
import SharescanFlagsIDL from '../target/idl/sharescan_flags.json'

export { HelloWorldIDL, SharescanFlagsIDL }

// Template demo program (counter). Used by src/features/counter to smoke-test MWA signing.
export * from './client/js'

// ShareScan community flags program.
export * from './client/flags'
