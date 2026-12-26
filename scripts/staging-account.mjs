import { spawnSync } from 'node:child_process'

// Ask Wrangler for the active profile. Keep the token in memory and out of command arguments.
const cli = 'node_modules/wrangler/bin/wrangler.js'
const profile = process.env.JOTCADE_PROFILE ? ['--profile', process.env.JOTCADE_PROFILE] : []

export async function checkAccount() {
  const result = spawnSync(process.execPath, [cli, 'auth', 'token', '--json', ...profile], {
    stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true,
  })
  if (result.status !== 0 || !result.stdout.trim()) throw Error('Sign in to the Cloudflare account that manages jotcade.com.')
  let token
  try { token = JSON.parse(result.stdout).token } catch { /* Never log credential output. */ }
  if (!token) throw Error('Use Wrangler OAuth or a scoped Cloudflare API token.')
  const response = await fetch('https://api.cloudflare.com/client/v4/zones?name=jotcade.com', {
    headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error('Cloudflare could not verify domain access. Status ' + response.status)
  const zones = await response.json()
  const matches = zones.result?.filter(zone => zone.name === 'jotcade.com' && zone.status === 'active')
  if (!zones.success || matches?.length !== 1 || !matches[0].account?.id) {
    throw Error('No unique active jotcade.com zone is visible. Check the selected profile and zone permissions.')
  }
  const account = matches[0].account.id
  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_ACCOUNT_ID !== account) {
    throw Error('The selected account does not match the domain. Stopped before upload.')
  }
  console.log('Verified an active jotcade.com zone. Target account matches its owner.')
  return { ...process.env, CLOUDFLARE_ACCOUNT_ID: account }
}

export function wrangler(args, env, input) {
  if (args.includes('wrangler.staging.jsonc') && args[0] === 'deploy' && (!process.stdout.isTTY || !process.stdin.isTTY)) {
    throw Error('Run site deployment interactively to review any conflicting DNS records.')
  }
  const run = spawnSync(process.execPath, [cli, ...args, ...profile], {
    env, input, stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'], windowsHide: true,
  })
  if (run.status !== 0) throw Error('Wrangler action failed. Check the message above.')
}
