type Pen = CanvasRenderingContext2D
export type PosterInput = {path: string; title?: string; visibility: 'public' | 'unlisted'}
export type PosterInfo = {url: string; title: string; unlisted: boolean}
export const skies = {
  Aurora: {sky: '#111833', haze: '#147778', light: '#a9f779', ridge: '#234766'},
  Ember: {sky: '#2b1435', haze: '#da4861', light: '#ffbd69', ridge: '#713254'},
  Nova: {sky: '#171034', haze: '#7350df', light: '#6ff3ff', ridge: '#483375'},
}
export type Sky = keyof typeof skies

export function posterInfo(origin: string, input: PosterInput): PosterInfo | undefined {
  const unlisted = input.visibility === 'unlisted'
  const valid = unlisted ? /^\/play\/u\/[a-f0-9]{32}$/ : /^\/play\/[a-z0-9-]{1,64}$/
  if (!valid.test(input.path)) return
  const title = input.title?.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()
  return {url: origin + input.path, title: title || 'Join the game', unlisted}
}

// Split long titles on a word boundary first, then on a whole grapheme.
export function wrapLines(text: string, fits: (line: string) => boolean) {
  const letters = typeof Intl.Segmenter === 'function' ?
    Array.from(new Intl.Segmenter(undefined, {granularity: 'grapheme'}).segment(text), part => part.segment) :
    Array.from(text)
  const lines: string[] = []
  let line = ''
  for (const letter of letters) {
    if (line && !fits(line + letter)) {
      const space = line.lastIndexOf(' ')
      const at = space > 0 && letter !== ' ' ? space : line.length
      lines.push(line.slice(0, at).trimEnd())
      line = line.slice(at).trimStart()
      if (line && !fits(line + letter)) {
        lines.push(line)
        line = ''
      }
    }
    if (letter !== ' ' || line) line += letter
  }
  if (line) lines.push(line)
  return lines
}

function heading(ctx: Pen, text: string) {
  for (let size = 98; size >= 12; size -= 2) {
    ctx.font = '700 '+size+'px "Space Grotesk Variable", sans-serif'
    const lines = wrapLines(text, line => ctx.measureText(line).width <= 944)
    if (lines.length > 3 || lines.length * size * 1.08 > 234) continue
    lines.forEach((line, i) => ctx.fillText(line, 540, 264 + (i - (lines.length - 1) / 2) * size * 1.08))
    return
  }
  throw Error('Text too long')
}

function address(ctx: Pen, url: string) {
  // A hand-typed fallback should never split a link token across two lines.
  const split = url.lastIndexOf('/') + 1
  const lines = [url.slice(0, split), url.slice(split)]
  for (let size = 40; size >= 12; size -= 2) {
    ctx.font = '500 '+size+'px "DM Sans Variable", sans-serif'
    if (lines.every(line => ctx.measureText(line).width <= 944)) break
  }
  lines.forEach((line, i) => ctx.fillText(line, 540, 1236 + (i - .5) * 48, 944))
}

function landscape(ctx: Pen, sky: Sky) {
  const colors = skies[sky]
  const dusk = ctx.createLinearGradient(0, 0, 0, 1320)
  dusk.addColorStop(0, '#090c19')
  dusk.addColorStop(.32, colors.sky)
  dusk.addColorStop(.62, colors.haze)
  dusk.addColorStop(.76, colors.light)
  dusk.addColorStop(1, '#080c19')
  ctx.fillStyle = dusk
  ctx.fillRect(0, 0, 1080, 1350)
  // Stable on every export, independent of link tokens and private project data.
  let seed = 4213
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
  function stars(count: number, top: number, span: number) {
    for (let i = 0; i < count; i++) {
      const x = random() * 1080, y = top + random() * span, r = random() * 2 + .6
      ctx.fillStyle = i % 4 ? '#fff' : colors.light
      ctx.globalAlpha = random() * .7 + .16
      ctx.fillRect(x, y, r, r)
      if (i % 15 === 0) {
        ctx.fillRect(x - 4, y, 10, 2)
        ctx.fillRect(x, y - 5, 2, 12)
      }
    }
    ctx.globalAlpha = 1
  }
  stars(270, 0, 950)
  // Rising sun and a stack of fine orbital arcs behind the white scan area.
  const glow = ctx.createRadialGradient(540, 944, 250, 540, 944, 650)
  glow.addColorStop(0, colors.light)
  glow.addColorStop(1, colors.light + '00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 1080, 1350)
  for (const radius of [438, 454, 520]) {
    ctx.beginPath()
    ctx.arc(540, 944, radius, Math.PI, Math.PI * 2)
    ctx.strokeStyle = colors.light + '69'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.save()
  ctx.beginPath()
  ctx.arc(540, 944, 412, 0, 2 * Math.PI)
  ctx.clip()
  ctx.fillStyle = colors.light
  for (let y = 532; y < 960; y += 22) ctx.fillRect(0, y, 1080, 22 - (y - 532) / 25)
  ctx.restore()
  const layers = [colors.ridge, colors.sky, '#0d1226', '#080c19']
  layers.forEach((color, layer) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, 1350)
    let y = 0
    for (let x = 0; x <= 1120; x += 40) {
      const slope = Math.abs(x - 540) / 540
      y = 912 + 44 * layer - slope * (230 - 24 * layer) + 50 * Math.sin(x / 100 + 3 * layer) - random() * 56
      ctx.lineTo(x, y)
    }
    ctx.lineTo(1080, 1350)
    ctx.fill()
  })
  for (let i = 0; i < 78; i++) {
    const edge = random() * 307
    const x = i % 2 ? edge : 1080 - edge
    const foot = 976 + edge * .25, height = (1 - edge / 390) * (90 + random() * 304)
    ctx.fillStyle = '#080c19'
    for (let row = 0; row < 5; row++) {
      const y = foot - height + height * row * .17, spread = height * (.056 + row * .024)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + spread, y + height * .33)
      ctx.lineTo(x - spread, y + height * .33)
      ctx.fill()
    }
  }
  stars(40, 873, 294)
}

function paintCode(ctx: Pen, svg: SVGSVGElement) {
  const cells = svg.viewBox.baseVal.width
  const paths = svg.querySelectorAll('path')
  if (!cells || cells > 256 || paths.length < 2) throw Error('Missing QR code')
  // Preserve the four-module quiet zone. Integer scaling keeps each square
  // aligned to whole pixels, even on devices with a fractional pixel ratio.
  const scale = Math.floor(538 / cells)
  const offset = Math.floor(cells * scale / 2)
  ctx.save()
  ctx.shadowBlur = 38
  ctx.shadowColor = '#0b0e1666'
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(264, 435, 552, 552, 38)
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.translate(540 - offset, 711 - offset)
  ctx.scale(scale, scale)
  for (const path of paths) {
    ctx.fillStyle = path.getAttribute('fill')!
    ctx.fill(new Path2D(path.getAttribute('d')!))
  }
  ctx.restore()
}

export async function renderPoster(info: PosterInfo, sky: Sky, svg: SVGSVGElement) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d', {alpha: false})
  if (!ctx) throw Error('Canvas unavailable')
  landscape(ctx, sky)
  paintCode(ctx, svg)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#fff'
  ctx.font = '840 54px "Outfit Variable", sans-serif'
  const logo = document.querySelector<HTMLImageElement>('.studio-nav .brand img')
  if (logo?.naturalWidth && logo.src === location.origin + '/jotcade.svg') {
    ctx.drawImage(logo, 65, 50, 68, 68)
    ctx.fillText('Jotcade', 143, 85)
  } else ctx.fillText('Jotcade', 65, 85)
  ctx.fillStyle = skies[sky].light
  ctx.font = '700 27px "DM Sans Variable", sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(info.unlisted ? 'UNLISTED GAME' : 'BROWSER GAME', 1014, 85)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  heading(ctx, info.title)
  ctx.fillStyle = skies[sky].light
  ctx.font = '700 80px "Space Grotesk Variable", sans-serif'
  ctx.fillText('Scan to play', 540, 1096)
  ctx.fillStyle = '#dae3fa'
  address(ctx, info.url)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('PNG unavailable')), 'image/png'))
}
