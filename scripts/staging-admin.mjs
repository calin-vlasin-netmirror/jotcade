import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { checkAccount } from './staging-account.mjs'

// Only for initial setup. Never replace the encryption key of an enrolled owner.
const file = '.dev.vars.admin-invite.txt'
const retry = process.argv[2] === '--retry'
if (process.argv.length > (retry ? 3 : 2)) throw Error('Only --retry is supported.')
const env = await checkAccount()
function run(args, input) {
  const profile = env.JOTCADE_PROFILE ? ['--profile', env.JOTCADE_PROFILE] : []
  const result = spawnSync(process.execPath,
    ['node_modules/wrangler/bin/wrangler.js', 'secret', ...args, '--config', 'wrangler.staging.jsonc', ...profile],
    { input, env, stdio: ['pipe','pipe','pipe'], windowsHide: true, encoding: 'utf8' })
  if (result.status !== 0) throw Error('Cloudflare secret operation failed. Check the staging Worker and OAuth profile.')
  return result.stdout
}
function bindings() {
  let keys
  try { keys = JSON.parse(run(['list', '--format', 'json'])) } catch { throw Error('Could not verify the staging secrets.') }
  if (!Array.isArray(keys) || !keys.every(k => typeof k?.name === 'string')) throw Error('Unexpected secret list.')
  return new Set(keys.map(k => k.name))
}
const before = bindings()
if (!before.has('STAGING_LOGIN')) throw Error('Verify that temporary staging access is set up first.')
if (before.has('ADMIN_BOOTSTRAP')) throw Error('A staging invitation is already configured. No changes made.')
if (!retry) {
  if (existsSync(file)) throw Error('Invitation already saved. Use --retry only after an interrupted upload.')
  const expires = new Date(Date.now() + 7 * 86400000).toISOString()
  writeFileSync(file, JSON.stringify({ code:randomBytes(24).toString('base64url'), expires }, null, 2) + '\n',
    { mode:0o600, flag:'wx' })
}
let invite
try { invite = JSON.parse(readFileSync(file,'utf8')) } catch { throw Error('Missing or invalid invitation file.') }
const expiresAt = Date.parse(invite.expires)
if (typeof invite.code !== 'string' || !/^[\w-]{32}$/.test(invite.code) || !(expiresAt > Date.now() && expiresAt <= Date.now()+7*86400000)) {
  throw Error('Invalid or expired invitation.')
}
const digest = createHash('sha256').update(invite.code).digest('hex')
const secrets = { ADMIN_BOOTSTRAP:JSON.stringify({digest, expiresAt}) }
if (!before.has('ADMIN_MFA_KEY')) secrets.ADMIN_MFA_KEY = randomBytes(32).toString('hex')
run(['bulk'], JSON.stringify(secrets))
const after = bindings()
if (![...before, 'ADMIN_MFA_KEY', 'ADMIN_BOOTSTRAP'].every(k=>after.has(k))) throw Error('Check staging secret bindings.')
console.log('Owner invitation saved privately in '+file+'. Expires '+new Date(expiresAt).toISOString())
