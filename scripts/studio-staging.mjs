import { readFileSync } from 'node:fs'
import { runStudio } from './studio-smoke.mjs'
const { username, password } = JSON.parse(readFileSync('.dev.vars.staging-login.txt', 'utf8'))
await runStudio({ username, password })
