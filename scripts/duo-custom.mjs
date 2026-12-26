// Default to local Workers. --staging always requires explicit selection.
process.argv.push('--custom')
await import('./studio-duo.mjs')
