import { randomBytes, createHash } from 'node:crypto'
import { checkAccount, wrangler } from './staging-account.mjs'
import { writeFileSync, existsSync, readFileSync } from 'node:fs'

const env = await checkAccount()
const file = '.dev.vars.staging-login.txt'
const args = process.argv.slice(2)
if (args.length > 1 || (args[0] && !['--rotate', '--retry'].includes(args[0]))) {
  throw Error('Expected no option, --rotate or --retry.')
}
if (args[0] !== '--retry') {
  if (existsSync(file) && args[0] !== '--rotate') throw Error('Login exists. Use --rotate to replace it or --retry to sync it.')
  const login = {
    username: 'jotcade',
    password: randomBytes(24).toString('base64url'),
    expires: new Date(Date.now() + 7 * 86400000).toISOString(),
  }
  // Outside dist and blocked by the dev server. Never print a credential or use it as a CLI argument.
  writeFileSync(file, JSON.stringify(login, null, 2) + '\n', { mode: 0o600, flag: args[0] === '--rotate' ? 'w' : 'wx' })
}

const { username, password, expires } = JSON.parse(readFileSync(file, 'utf8'))
const expiresAt = Date.parse(expires)
if (username !== 'jotcade' || !/^[\w-]{32}$/.test(password) || !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now() || expiresAt > Date.now() + 7 * 86400000) throw Error('Invalid or expired temporary login.')
const digest = createHash('sha256').update(username + ':' + password).digest('hex')
wrangler(['secret', 'put', 'STAGING_LOGIN', '--config', 'wrangler.staging.jsonc'],
  env, JSON.stringify({ digest, expiresAt }))
console.log('Temporary staging login saved in ' + file + '. Expires ' + expires)
