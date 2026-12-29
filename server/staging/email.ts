import art from './mail-art.json'

import { canonicalOrigin as siteOrigin, productionBuild } from '../deploymentTarget'
export {siteOrigin}
export const actionMinutes = { signup: 30, verify: 30, reset: 20 } as const
export type Mail = { to: string } & (
  | { kind: keyof typeof actionMinutes; token: string }
  | { kind: 'changed'; token?: never }
  // The words of a creator or an administrator. Always escaped below.
  | { kind: 'approved'; token?: never; title: string; path: string }
  | { kind: 'declined'; token?: never; title: string; project: string; version: number; reason: string; listing: boolean }
  | { kind: 'alert'; token?: never; lines: string[] }
)

const copy = {
  signup: {
    subject: 'Complete your Jotcade sign-up',
    preview: 'Verify your email to choose your username and start playing.',
    title: 'Welcome to Jotcade!',
    body: 'Confirm your email, then choose a username and password to finish creating your account.',
    button: 'Finish sign-up',
    note: 'If you didn’t sign up for Jotcade, you can ignore this email.',
    image: 'envelope',
  },
  verify: {
    subject: 'Verify your Jotcade email',
    preview: 'Confirm this address to sign in and recover your account.',
    title: 'Verify your email',
    body: 'Confirm this address while signed in to Jotcade. You can then use it to log in or reset your password.',
    button: 'Verify email',
    note: 'If you didn’t add this address to Jotcade, you can ignore this email.',
    image: 'envelope',
  },
  reset: {
    subject: 'Reset your Jotcade password',
    preview: 'Choose a new password for your Jotcade account.',
    title: 'Set a new password',
    body: 'Use the button below to choose a new password. You’ll then need to sign in again on your devices.',
    button: 'Choose new password',
    note: 'If you didn’t request this, ignore this email. Your password won’t change.',
    image: 'key',
  },
  changed: {
    subject: 'Your Jotcade password was changed',
    preview: 'You’ve been signed out on all devices.',
    title: 'Password changed',
    body: 'Your new password is ready. We’ve signed you out on all devices. Sign in again to get back to your games.',
    button: 'Sign in to Jotcade',
    note: 'Didn’t change your password? Open Jotcade and select “Forgot password?” to reset it right away.',
    image: 'shield',
  },
  approved: {
    subject: 'Your game is now in Explore',
    preview: 'A person played it and approved it.',
    title: 'Your game is in Explore',
    body: 'We played your game and approved it. Everyone can find it now, and the link you shared before still works.',
    button: 'Open the game',
    note: 'You get this email because you asked for the game to be public.',
    image: 'shield',
  },
  declined: {
    subject: 'Your game needs a change',
    preview: 'Read the reason, change the game and publish it again.',
    title: 'Your game needs a change',
    body: 'We looked at your game and did not approve this version.',
    button: 'Change it in Studio',
    note: 'If you think this is a mistake, reply through the contact address in the terms of use. A person looks at it again.',
    image: 'shield',
  },
  alert: {
    subject: 'Jotcade needs your attention',
    preview: 'The hourly check found something.',
    title: 'Something needs you',
    body: 'The hourly check found this:',
    button: 'Open Super Admin',
    note: 'Each problem is mailed once a day until it ends. Change the address in Super Admin, under Overview.',
    image: 'shield',
  },
} as const
const escape = (text: string) => text.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
/** Paragraphs under the fixed text. */
function details(mail: Mail) {
  if (mail.kind === 'approved') return [mail.title]
  if (mail.kind === 'declined') return [mail.title + ', version ' + mail.version, 'Reason: ' + mail.reason,
    ...(mail.listing ? ['The link you shared still works. Only the place in Explore needs the change.'] : [])]
  return mail.kind === 'alert' ? mail.lines : []
}
const target = (mail: Mail) => mail.kind === 'approved' && /^\/play\/[a-z0-9/-]{1,80}$/.test(mail.path) ? mail.path :
  mail.kind === 'declined' && /^[a-f0-9-]{36}$/.test(mail.project) ? '/studio/' + mail.project :
  mail.kind === 'alert' ? '/admin' : '/dashboard'

// A small table suggests the helmet even when images are blocked.
const mark = [
  '...#......', '....#.....', '...#####..', '#########.', '..##.....#',
  '####.#.#.#', '..##.#.#.#', '####.....#', '..#######.', '.....####.',
].map(row => '<tr>' + row.match(/#+|\.+/g)!.map(run =>
  `<td colspan="${run.length}" width="${run.length*3}" height="3"${run[0]==='#'?' bgcolor="#c1fb55"':''} style="height:3px;font-size:0;line-height:0"></td>`
).join('')+'</tr>').join('\n')

const font = 'Arial,Helvetica,sans-serif'
const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0"'
const contentId = 'jotcade-scene'

export function renderEmail(mail: Mail) {
  const action = 'signup' === mail.kind || 'verify' === mail.kind || 'reset' === mail.kind
  if (action && (typeof mail.token !== 'string' || !/^[\w-]{43}$/.test(mail.token))) {
    throw new Error('Invalid email action')
  }
  // Only the fixed origin, an allowlisted route and a base64url token enter the HTML.
  // Recipient address and username stay outside it. Titles and reasons are escaped.
  const m = copy[mail.kind]
  const link = !action ? siteOrigin + target(mail) :
    siteOrigin + (mail.kind === 'reset' ? '/reset-password#' : '/verify-email#') + mail.token
  const minutes = action ? actionMinutes[mail.kind as keyof typeof actionMinutes] : 0
  const lines = details(mail)
  const expiry = minutes ? `This link expires in ${minutes} minutes. Don’t share it.` : ''
  const text = [m.title, m.body, ...lines, m.button, link, expiry, m.note, productionBuild ? 'Jotcade' : 'Jotcade · Staging'].filter(Boolean).join('\n\n')
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<meta name="x-apple-disable-message-reformatting">
<title>${m.subject}</title>
<style>
  body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
  table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}
  @media screen and (max-width:480px){
    .outer{padding:22px 12px!important}
    .body{padding:22px 18px 24px!important}
    .title{font-size:26px!important;line-height:32px!important}
    .support{padding:20px 18px!important}
    .brand{padding-bottom:20px!important}
  }
</style></head>
<body bgcolor="#0d0e13" style="margin:0;padding:0;background-color:#0d0e13;font-family:${font}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${m.preview}</div>
<table ${table} width="100%" bgcolor="#0d0e13"><tr><td class="outer" align="center" style="padding:36px 16px">
<!--[if mso]><table ${table} width="560"><tr><td><![endif]-->
<table ${table} width="100%" style="width:100%;max-width:560px;table-layout:fixed">
<tr><td class="brand" align="center" style="padding-bottom:26px">
  <table ${table}><tr>
  <td width="30"><table ${table} aria-hidden="true" width="30" style="border-collapse:collapse">${mark}</table></td>
  <td style="padding-left:8px;font:900 28px/34px ${font};color:#ffffff;letter-spacing:-1.1px">Jotcade</td>
  </tr></table>
</td></tr>
<tr><td bgcolor="#171920" style="border-radius:20px 20px 0 0;font-size:0;line-height:0">
  <img alt="" src="cid:${contentId}" width="560" style="display:block;border:0;width:100%;max-width:560px;height:auto;border-radius:20px 20px 0 0">
</td></tr>
<tr><td class="body" align="center" bgcolor="#171920" style="padding:24px 48px 30px;color:#f9f9ff;font-family:${font};${minutes?'':'border-radius:0 0 20px 20px;'}">
  <h1 class="title" style="margin:0;font:bold 32px/39px ${font};letter-spacing:-1px;color:#ffffff">${m.title}</h1>
  <p style="margin:12px 0 0;font:16px/25px ${font};color:#d1d2e5">${m.body}</p>
${lines.map(line => `  <p style="margin:12px 0 0;font:bold 16px/25px ${font};color:#ffffff;word-break:break-word">${escape(line)}</p>`).join('\n')}
  <table ${table} align="center" style="margin:0 auto"><tr><td height="24" style="height:24px;font-size:0;line-height:0"></td></tr>
  <tr><td align="center" bgcolor="#c1fb55" style="border-radius:11px;box-shadow:0 4px 0 #86b62c">
    <a href="${link}" style="display:inline-block;background-color:#c1fb55;border:solid #c1fb55;border-width:15px 24px;border-radius:11px;font:bold 16px/20px ${font};color:#0d0e13;text-decoration:none">${m.button}&nbsp; &#8594;</a>
  </td></tr></table>
  ${minutes?`<p style="margin:22px 0 0;color:#b8bbd5;font:14px/21px ${font}">This link expires in <strong style="color:#f1f1ff">${minutes} minutes</strong>. Don’t share it.</p>`:''}
</td></tr>
${minutes?`<tr><td class="support" align="center" bgcolor="#171920" style="border-top:1px solid #343651;padding:22px 38px 26px;border-radius:0 0 20px 20px">
  <p style="margin:0 0 8px;font:14px/21px ${font};color:#d1d2e5">Button not working? Copy this link into your browser.</p>
  <a href="${link}" style="display:inline-block;max-width:360px;font:13px/20px ${font};color:#b9b1ff;text-decoration:underline;word-break:break-word;overflow-wrap:anywhere">${link.replace('#','#<wbr>')}</a>
</td></tr>`:''}
<tr><td align="center" style="padding:24px 12px 0">
  <p style="margin:0 auto;max-width:440px;font:14px/21px ${font};color:#adb0ca">${m.note}</p>
  <p style="margin:18px 0 0;font:bold 11px/18px ${font};letter-spacing:1.6px;color:#9095b2">JOTCADE${productionBuild?'':' &nbsp;·&nbsp; STAGING'}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`
  return {
    subject: m.subject, text, html,
    image: { filename: 'jotcade-' + m.image + '.png', contentId, content: art[m.image] },
  }
}
