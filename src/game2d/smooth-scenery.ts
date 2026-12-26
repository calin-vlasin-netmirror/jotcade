import type { Theme } from './rules'

// The five views share an 800 × 480 drawing space. Their silhouettes are fixed,
// and their small details are seeded so a cover and a live game match exactly.
type Ink = string | CanvasGradient
const tau = Math.PI * 2

function brushes(ctx: CanvasRenderingContext2D) {
  let seed = 83174
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const stops = (gradient: CanvasGradient, colors: string[]) => {
    colors.forEach((color, n) => gradient.addColorStop(n / (colors.length - 1), color))
    return gradient
  }
  const wash = (y: number, bottom: number, ...colors: string[]) =>
    stops(ctx.createLinearGradient(0, y, 0, bottom), colors)
  function fill(ink: Ink, x = 0, y = 0, w = 800, h = 480) {
    ctx.fillStyle = ink
    ctx.fillRect(x, y, w, h)
  }
  function shape(ink: Ink, d: string) {
    ctx.fillStyle = ink
    ctx.fill(new Path2D(d))
  }
  function line(ink: Ink, weight: number, d: string) {
    ctx.strokeStyle = ink
    ctx.lineWidth = weight
    ctx.stroke(new Path2D(d))
  }
  function oval(ink: Ink, x: number, y: number, rx: number, ry = rx, angle = 0) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, angle, 0, tau)
    ctx.fillStyle = ink
    ctx.fill()
  }
  function haze(hex: string, x: number, y: number, rx: number, ry = rx, alpha = 1) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(rx, ry)
    ctx.globalAlpha *= alpha
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    glow.addColorStop(0, hex)
    glow.addColorStop(.43, hex + '77')
    glow.addColorStop(1, hex + '00')
    fill(glow, -1, -1, 2, 2)
    ctx.restore()
  }
  function stars(count: number, height: number) {
    for (let i = 0; i < count; i++) {
      const x = rand() * 800, y = rand() * height
      oval(i % 4 ? '#cfedff68' : '#ffefdcbc', x, y, .25 + rand() * .73)
      if (i % 18 === 0) {
        haze('#a5f6ff', x, y, 7, 7, .28)
        ctx.save()
        ctx.translate(x, y)
        shape('#eefffee6', 'M0-3.6Q.35-.2 2.8 0Q.3.25 0 3.6Q-.3.25-2.8 0Q-.35-.2 0-3.6')
        ctx.restore()
      }
    }
  }
  // Tapered foliage with one convex edge and one slightly folded edge.
  function leaf(ink: Ink, x: number, y: number, length: number, angle: number, breadth = .28) {
    const dx = Math.cos(angle) * length, dy = Math.sin(angle) * length
    const u = -dy * breadth, v = dx * breadth
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.bezierCurveTo(x + dx * .19 + u, y + dy * .19 + v, x + dx * .7 + u, y + dy * .7 + v, x + dx, y + dy)
    ctx.quadraticCurveTo(x + dx * .46 - u, y + dy * .46 - v, x, y)
    ctx.fillStyle = ink
    ctx.fill()
  }
  return { ctx, rand, stops, wash, fill, shape, line, oval, haze, stars, leaf }
}

type Brushes = ReturnType<typeof brushes>

function moon(b: Brushes) {
  const { ctx, rand, stops, haze, oval, shape, line } = b
  ctx.save()
  ctx.translate(313, 69)
  haze('#48ddff', 0, 0, 206, 172, .40)
  haze('#a4faff', 0, 0, 111, 111, .65)
  haze('#f6ffef', 0, 0, 66, 66, .85)
  oval(stops(ctx.createRadialGradient(-14, -19, 8, 0, 0, 46), ['#fffdf0', '#e8fff1', '#b1f6fc']), 0, 0, 46)
  ctx.clip()
  // Cool lunar maria, a few small impact basins and a bright thin limb.
  shape('#73c9e131', 'M-36-10Q-42-28-23-31C-10-39-8-28-12-25Q-18-20-9-17Q-4-10-13-6C-27-9-26 8-37 4Q-41-6-36-10M1 15C4 4 11 16 15 2Q23-4 27 2Q37-1 41 15Q27 30 18 28C12 24-4 27 1 15M12-30Q23-34 30-23L25-14Q19-15 18-22Z')
  for (let i = 0; i < 43; i++) {
    const t = rand() * tau, r = 20 + rand() * 25
    oval(i % 3 ? '#77cae325' : '#fcfffdb5', Math.sin(t) * r, Math.cos(t) * r, 1 + rand() * 4, .8 + rand() * 2.4, -t)
  }
  line('#fffeeecc', 1.7, 'M-40 21A45 45 0 0 1 31-33')
  ctx.restore()
}

function bridge(b: Brushes) {
  const { ctx, rand, wash, shape, line, fill, oval, leaf } = b
  ctx.save()
  ctx.translate(0, 237)
  ctx.rotate(-.036)
  // An old aqueduct. The piers disappear into the haze above the water.
  const stone = wash(-3, 92, '#376790', '#305d81', '#4279a0')
  for (let i = 0; i < 6; i++) {
    ctx.save()
    ctx.translate(34 + i * 125, 0)
    shape(stone, 'M0 0H125V94H115V71C115-2 10-2 10 71V94H0Z')
    line('#76b5c467', 2, 'M8 72C8-7 117-7 117 72')
    line('#19366352', 3, 'M12 69C12-1 115-1 113 69')
    fill('#24497489', -14, 51, 28, 5)
    fill('#649ab58c', -15, 50, 30, 2)
    fill('#24497489', -10, -14, 20, 19)
    fill('#83cac593', -11, -15, 22, 2)
    for (let j = 0; j < 6; j++) {
      fill('#3e7191', j * 20 + 12, -7, 2.5, 7)
      fill('#6b9fb099', rand() * 120, 2 + rand() * 11, rand() * 7 + 2, 1)
    }
    ctx.restore()
  }
  line('#427995', 2, 'M0-7H800')
  line('#38658b', 6, 'M0 1H800')
  line('#8bd0ceab', 1.5, 'M0-2H800')
  for (let i = 0; i < 110; i++) {
    const x = rand() * 800, y = rand() * 6
    oval('#225979', x, y, 1 + 6 * rand(), 3 * rand())
    if (i % 5) continue
    const len = 8 + rand() * 23
    line('#275678', 1.2, 'M' + x + ' 2q-4 8 0 ' + len)
    for (let j = 4; j < len; j += 3) leaf('#275678', x - 1, j, 4, j % 2 ? 1 : 2.3)
  }
  ctx.restore()
}

function foliage(b: Brushes) {
  const { ctx, rand, wash, shape, line, oval, haze, leaf } = b
  // Each canopy is a mass of shade first. Only its outer sprays catch light.
  function canopy(x: number, y: number, radius: number, lit: boolean) {
    const shades = lit ? ['#12364e','#104c5c','#15646c','#25847f','#60b294'] :
      ['#101735','#102342','#103650','#145869','#307e83']
    const base = wash(y - radius, y + radius, shades[0], shades[1], shades[2])
    oval(base, x, y, radius * 1.24, radius * .83)
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4, r = radius * (.45 + rand() * .53)
      const cx = x + r * Math.cos(a) * 1.14, cy = y + r * Math.sin(a) * .78
      const size = radius * (.17 + .26 * rand())
      const hue = Math.sin(a) > .4 ? 2 : Math.sin(a) > -.4 ? 1 : 0
      oval(shades[hue], cx, cy, size * 1.16, size * .76, a * .37)
      for (let j = 0; j < 9; j++) {
        const t = rand() * tau, distance = size * (.31 + rand() * .73)
        const nx = cx + distance * Math.cos(t), ny = cy + distance * Math.sin(t) * .68
        const length = size * (.25 + rand() * .62)
        const light = Math.sin(t) > 0 ? 1 : 0
        leaf(shades[hue + light], nx, ny, length, t * .75 + .5)
        if (j % 3 === 0) leaf(shades[hue + light + 1], nx + 1, ny, length * .6, t + .8, .21)
      }
    }
  }
  function tendril(x: number, y: number, len: number, sway: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    for (let n = 1; n <= len; n++) ctx.lineTo(Math.sin(n / 17) * sway + n * .07, n)
    ctx.strokeStyle = '#12374b'
    ctx.lineWidth = 1.3
    ctx.stroke()
    for (let n = 3; n < len; n += 4 + rand() * 5) {
      const pos = Math.sin(n / 17) * sway + n * .07
      const size = (7 + rand() * 11) * (1 - n / (len * 1.5))
      leaf(rand() < .46 ? '#0c344a' : '#156370', pos, n, size, rand() < .5 ? 2.36 : .83)
      if (rand() < .16) oval('#70cdad', pos - 2, n + 2, 1.2, 2.1, .5)
    }
    ctx.restore()
  }
  function spray(x: number, y: number, angle: number, scale: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(scale, scale)
    line('#238886', 1.3, 'M0 0Q28-14 71 4')
    for (let i = 0; i < 10; i++) {
      const u = i / 11, x = 56 * u + 15 * u * u, y = -28 * u + 32 * u * u
      const a = i % 2 ? -.79 + u * .92 : .76 + u * .47, r = 24 - u * 10
      leaf(i % 2 ? '#1b7872' : '#0c505c', x, y, r, a, .31)
      leaf(i % 2 ? '#55af8f' : '#20958b', x, y, r, a - .075, .14)
    }
    ctx.restore()
  }
  // Trunks curve out of the playfield. The two trees have different crowns,
  // forks, bark channels and wandering roots.
  function tree(right: boolean) {
    ctx.save()
    if (right) { ctx.translate(800, 0); ctx.scale(-1, 1) }
    canopy(54, 46, 76, true)
    canopy(149, 12, 50, true)
    tendril(158, 16, right ? 106 : 78, 5)
    tendril(183, 8, right ? 77 : 48, -3)
    const bark = wash(0, 474, '#0b1d3a', '#122846', '#111932')
    if (right) {
      shape(bark, 'M-8 0H94C19 85 43 179 58 237C87 348 10 353 49 419Q64 443 144 464L-8 481Z')
      shape('#091932', 'M9 12C-9 141 66 246 23 344Q13 368 19 388C20 358 98 347 39 166Q25 101 67 0Z')
      shape('#244366', 'M89 5C32 62 37 135 57 207Q69 238 66 274C61 199-23 99 89 5')
      line('#307382', 2, 'M65 267C68 195-10 92 107-15M4 455Q43 406 92 450')
      shape('#0a1c35', 'M44 152Q48 102 101 90C153 77 154 45 205 44Q168 41 148 58C109 86 61 67 31 116Z')
      line('#205269', 2.3, 'M41 133C81 59 103 110 168 55')
      line('#0e2840', 3.3, 'M106 86Q164 70 164 100C164 117 142 108 150 98')
      canopy(208, 11, 51, false)
      canopy(137, 74, 28, true)
      tendril(96, 89, 53, -4)
    } else {
      shape(bark, 'M-10 0H146C-26 91 103 148 49 285Q9 391 142 438Q70 425 41 404L66 447L-10 483Z')
      shape('#0a152f', 'M-6 40C-5 120 76 194 24 282C39 203 4 178-6 154M5 410C8 300 68 262 29 174Q41 230 11 264Q-7 286 5 410')
      shape('#23526b', 'M68 52C32 100 87 163 57 249C59 180-2 111 68 52M73 404Q14 357 51 274Q31 355 73 404')
      line('#32808b', 2, 'M52 269C87 180 15 99 79 41M50 365Q66 413 111 426')
      shape('#0c233f', 'M18 91C72 18 161 67 191 3L213-6C183 68 88 29 31 129Z')
      line('#102744', 6, 'M118 43C161 59 221 13 230 44C235 66 199 63 216 44')
      line('#204866', 2, 'M124 43Q147 56 203 35')
      line('#10223f', 4, 'M41 188Q65 150 119 154Q138 152 135 127')
      canopy(108, 137, 29, false)
      tendril(115, 151, 39, 4)
    }
    canopy(10, 6, 77, false)
    canopy(109, 2, 50, false)
    canopy(right ? 232 : 188, -9, 44, true)
    canopy(29, 83, 39, false)
    canopy(6, 305, 52, false)
    canopy(51, 390, 48, false)
    canopy(128, 436, 39, true)
    canopy(16, 440, 68, false)
    spray(129, 4, .09, .88)
    spray(64, 17, .91, .74)
    spray(91, right ? 85 : 141, .24, .55)
    spray(3, 310, -1, .92)
    spray(52, 401, -.53, .95)
    spray(118, 455, -.33, .88)
    ctx.restore()
  }
  tree(false)
  tree(true)
  shape('#071932', 'M0 359Q31 416 117 425T264 459Q412 475 462 462T626 444Q741 433 800 357V480H0Z')
  for (let i = 0; i < 210; i++) {
    const x = rand() * 800, edge = Math.abs(x - 400) / 400
    const y = 489 - edge ** 3 * 58 - rand() * 12
    const len = 9 + rand() * (14 + edge * 34)
    const dir = -2.7 + rand() * 2.35
    leaf(['#173359','#105064','#085763','#12314c','#081633'][i % 5], x, y, len, dir, .17 + rand() * .12)
    if (i % 4 === 0) leaf('#22847e', x, y, len * .82, dir, .065)
  }
  for (let i = 0; i < 35; i++) {
    const x = rand() * 800
    const y = 476 - (Math.abs(x - 400) / 400) ** 3 * 69 - rand() * 26
    const pink = i % 3 === 0, size = 2 + rand() * 3.1
    line('#2d8981', .95, 'M' + x + ' ' + y + 'q-1 7 7 26')
    haze(pink ? '#d276ff' : '#3cefd7', x, y, size * 4, size * 4, .38)
    for (let j = 0; j < 5; j++) leaf(pink ? '#f5b8fc' : '#71f4df', x, y, size, j * tau / 5, .42)
    oval('#fffcdf', x, y, size * .32)
  }
}

function garden(b: Brushes) {
  const { ctx, rand, fill, shape, wash, haze, stars, oval, line } = b
  fill(wash(0, 375, '#101339', '#25599d', '#49abb7', '#418da3', '#192c5b'))
  stars(139, 178)
  moon(b)
  // Fine ribbons of cloud break up the moonlight.
  shape('#d9f7ff35', 'M145 99Q202 87 257 94Q288 84 317 94Q291 94 276 100ZM342 54Q388 42 447 46T568 44Q494 56 439 50T342 54M192 59Q230 45 284 54Q239 54 223 60Z')
  shape('#a7f1f64d', 'M272 112Q287 109 320 108Q343 97 383 106Q407 102 470 109Q383 107 326 114Z')
  haze('#98fff2', 320, 190, 261, 92, .45)
  shape(wash(111, 276, '#4165a1', '#60bac5'), 'M0 94L81 121Q111 116 128 107Q175 165 197 137L220 159Q232 156 240 149Q269 177 297 188L353 162Q375 173 387 177Q433 153 458 123Q471 132 486 140Q525 124 546 95Q562 117 569 128L581 119Q621 146 662 155L800 112V340H0Z')
  shape('#3c599c50', 'M546 95L536 132L504 168L509 152L453 183L486 140Q525 124 546 95M458 123L438 154L400 188L387 177Q433 153 458 123')
  shape('#99d9ea65', 'M169 163Q214 160 249 168Q280 174 358 168Q294 181 212 170ZM468 154Q528 139 644 150Q543 147 518 153Z')
  for (const [x, y, scale] of [[386, 71, 1.1],[404, 66, .85],[417, 71, .75],[392, 80, .67]]) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    shape('#12396a9e', 'M-7-3Q-2-3 0 0Q2-4 6-4Q2-2 0 2Q-3-2-7-3')
    ctx.restore()
  }
  const ridge = (y: number, color: string, height: number) => {
    for (let x = -4; x < 814; x += 2 + rand() * 4) {
      const top = y + 10 * Math.sin(x / 31) - 9 * Math.sin(x / 62) - (x - 381) ** 2 * .00036
      const h = height * (.41 + rand())
      fill(color, x, top, 7, 320 - top)
      oval(color, x + 2, top, 4 + rand() * 3, h * .58)
      if (height > 20) {
        shape(color, 'M' + x + ' ' + (top - h) + 'l-6 ' + h * .69 + 'h2l-5 ' + h * .37 + 'h18l-5-' + h * .37 + 'h2Z')
      }
    }
  }
  ridge(210, '#387699', 10)
  haze('#92e5e3', 414, 212, 343, 52, .62)
  ridge(267, '#25537b', 35)
  haze('#92e5e3', 375, 285, 454, 108, .74)
  bridge(b)
  haze('#88eeef', 306, 275, 296, 55, .38)
  fill(wash(291, 480, '#457fa2','#245886','#1e2d60','#101b42'), 0, 291, 800, 189)
  haze('#7ee7ea', 294, 302, 230, 54, .58)
  for (let i = 0; i < 220; i++) {
    const y = 291 + rand() ** 1.6 * 161
    const x = i % 3 ? rand() * 800 : 313 + (rand() - .5) * (y - 246) * 1.4
    oval(i % 3 ? '#9ad5e030' : '#aaf8ee64', x, y, rand() * 20 + 2, rand() * .83 + .22)
  }
  // Distant banks guide the eye down to the reflected sky.
  shape(wash(252, 432, '#133e63','#152450'), 'M0 196Q144 268 168 323L265 352Q218 352 177 350L0 367ZM800 205Q721 272 629 313Q548 329 495 330L800 365Z')
  line('#52aeb48c', 1.5, 'M113 351Q203 345 282 353M485 332Q534 324 626 335')
  shape(wash(285, 463, '#192951','#08223d'), 'M0 234Q123 385 317 413Q213 412 137 450H0ZM800 220Q724 341 674 363Q603 387 522 390L628 396L800 461Z')
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  shape(wash(96, 378, '#aaffff11','#affbfe00'), 'M270 75L81 353L214 353L324 85M341 88L346 362L375 362L354 88')
  ctx.restore()
  foliage(b)
  for (let i = 0; i < 79; i++) {
    const x = rand() * 800, y = 36 + rand() * 424
    if (x > 160 && x < 640 && y < 330 && i % 3) continue
    const size = .55 + rand() * 1.15
    haze('#6dffde', x, y, size * 7, size * 7, .48)
    oval(i % 3 ? '#dcffa8' : '#82ffea', x, y, size, size * .75, -.3)
  }
}

function orbit(b: Brushes) {
  const { ctx, rand, wash, stops, fill, stars, haze, line, oval } = b
  fill(wash(0, 480, '#080929','#232360','#2a1950','#0a0f32'))
  for (let i = 0; i < 106; i++) {
    const x = rand() * 980 - 90
    const y = 432 - x * .6 + Math.sin(x / 100) * 42 + (rand() - .5) * 112
    const size = 32 + rand() * 132
    haze(['#6d43d9', '#1968cb', '#d036ab', '#493cad'][i % 4], x, y, size, size * .72, .24)
  }
  stars(359, 480)
  for (let i = 0; i < 5; i++) {
    const x = 47 + rand() * 387, y = 20 + rand() * 106
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-.34)
    const streak = stops(ctx.createLinearGradient(0, 0, 76, 0), ['#d4fcff','#87e4ff52','#efcdff00'])
    line(streak, .9, 'M0 0H76')
    haze('#a7eeff', 0, 0, 5)
    ctx.restore()
  }
  ctx.save()
  ctx.translate(617, 114)
  ctx.rotate(-.32)
  haze('#94c6ff', 0, 0, 145, 141, .45)
  function ring(front: boolean) {
    for (const [radius, width, color] of [
      [128, .7, '#c7efffb8'], [124, 3, '#fb8bff8f'], [118, 1, '#fface3'],
      [113, 5, '#9c89ff'], [109, 1.4, '#ffbac5'], [98, 7, '#9d70e39f'], [87, 1.3, '#f7eaff7c'],
    ] as const) {
      ctx.beginPath()
      ctx.ellipse(0, 0, radius, radius * .13, 0, front ? 0 : Math.PI, front ? Math.PI : tau)
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    }
  }
  ring(false)
  ctx.save()
  oval(wash(-63, 64, '#ffddb4','#f7849e','#ac52a4','#553290'), 0, 0, 64)
  ctx.clip()
  for (let i = 0; i < 24; i++) {
    ctx.save()
    ctx.translate(0, rand() * 144 - 75)
    line(i % 2 ? '#ffccaa69' : '#933b904f', rand() * 5 + .5, 'M-70-8C-29 6 19 3 70-6')
    ctx.restore()
  }
  oval(stops(ctx.createRadialGradient(-38, -30, 18, -15, -12, 83),
    ['#49288500','#5364db16','#210d5fd9','#6f5fc8']), 0, 0, 64)
  line('#fffac6c4', 2, 'M-63 5A63 63 0 0 1 29-56')
  ctx.restore()
  ring(true)
  ctx.restore()
  haze('#95a8ff', 680, 193, 30, 30, .43)
  oval(stops(ctx.createRadialGradient(673, 188, 1, 680, 193, 12), ['#dfdffe','#89aeef','#533699','#292051']), 680, 193, 12)
}

function reef(b: Brushes) {
  const { ctx, rand, fill, wash, shape, line, oval, leaf, haze } = b
  fill(wash(0, 480, '#58dbdc','#1a9cbf','#1569a2','#193d7f','#121942'))
  haze('#affffa', 272, -15, 302, 188, .82)
  const ray = wash(0, 388, '#c9ffff33','#9cffff06','#86feff00')
  for (let i = 0; i < 25; i++) {
    const x = rand() * 910, dx = (x - 360) * .63 - 136, w = 6 + rand() * 52
    shape(ray, 'M' + x + ' 0h' + w + 'l' + (dx + w) + ' 388h-' + w * 2 + 'Z')
  }
  for (let i = 0; i < 106; i++) {
    const x = rand() * 800, y = rand() ** 2 * 55
    line('#cefff054', rand() * 2 + .3, 'M' + x + ' ' + y + 'q15-4 28 0t28 0')
  }
  for (let i = 0; i < 27; i++) {
    const x = 390 + rand() * 327, y = 147 - x * .11 + rand() * 77, size = .4 + rand() * .82
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    ctx.rotate(.17)
    shape('#16578777', 'M-8 0Q-2-7 6-1L10-4L9 0L10 4L6 1Q0 6-8 0')
    ctx.restore()
  }
  shape(wash(230, 462, '#115889','#111841'), 'M0 179Q47 289 83 251Q133 254 144 362Q258 397 320 440Q545 336 624 369Q636 264 698 298Q716 187 800 165V480H0Z')
  for (let i = 0; i < 56; i++) {
    const x = rand() * 800, h = (32 + ((x - 400) / 400) ** 4 * 194) * (rand() + .6)
    const y = 482 - h
    const color = i % 2 ? '#10426b' : '#132a55'
    line(color, 3, 'M' + x + ' 482q22-' + h * .35 + ' 0-' + h)
    for (let j = 0; j < h; j += 11) {
      leaf(color, x + Math.sin(j / h * Math.PI) * 11, y + j, 11 + rand() * 25, rand() < .5 ? -1 : -2.35)
    }
  }
  for (const x of [48, 118, 684, 769]) {
    ctx.save()
    ctx.translate(x, 456 + Math.cos(x) * 15)
    ctx.scale(x > 400 ? -1 : 1, 1)
    line(wash(-110, 0, '#fb9bad','#9b509c','#282650'), 5,
      'M0 0Q-3-42-12-55T-7-99M-8-45Q-35-56-30-91M-28-69Q-41-68-43-81M-11-65Q6-66 10-82M-3-15Q21-18 22-50M19-36Q40-39 39-58')
    ctx.restore()
  }
  shape('#0a173c', 'M0 406Q87 446 166 440T310 458Q500 487 632 445Q769 425 800 356V480H0Z')
  for (let i = 0; i < 131; i++) {
    const x = rand() * 800, y = rand() * 466
    const r = i % 7 ? rand() * 1.6 : rand() * 5 + 1
    oval('#c5ffff36', x, y, r)
    oval('#eaffffc5', x - .3 * r, y - .56 * r, r * .38, r * .18, -.42)
  }
}

function skyline(b: Brushes, neon: boolean) {
  const { rand, wash, fill, shape, haze, line, oval, stars } = b
  fill(neon ? wash(0, 310, '#14113b','#441986','#cf408e','#ff867d') :
    wash(0, 301, '#3c306e','#aa558e','#ff8e79','#ffd393'))
  stars(104, 113)
  const x = neon ? 503 : 315, y = neon ? 159 : 198
  haze(neon ? '#ff389c' : '#ffd159', x, y, 249, 182, .66)
  oval(wash(y - 84, y + 84, neon ? '#fff38d' : '#fff8c4', neon ? '#ff9449' : '#ffd28d', '#ff6c82'), x, y, 84)
  if (neon) {
    for (let i = 0; i < 8; i++) {
      const dy = 10.5 * i - 6, span = Math.sqrt(84 * 84 - dy * dy)
      fill('#c33184', x - span, y + dy, span * 2, i * .76 + 1.4)
    }
  } else {
    for (let i = 0; i < 29; i++) {
      const cx = rand() * 820 - 120, cy = 46 + rand() * 123
      shape('#ffedc944', 'M' + cx + ' ' + cy + 'q42-9 82-7q28-8 68-1l71 1q-118 8-221 7')
    }
    shape('#a65184', 'M0 113Q120 197 182 158L284 227Q409 186 436 200L549 135L614 189L722 140L800 182V308H0Z')
    for (let i = 0; i < 9; i++) {
      line('#5d326a', .7 + rand(), 'M' + (377 + rand() * 120) + ' ' + (54 + rand() * 70) + 'q6-2 9 3q2-7 10-7')
    }
  }
  for (let layer = 0; layer < 3; layer++) {
    const ink = (neon ? ['#702167','#401961','#16143b'] : ['#9d5484','#61366d','#26204f'])[layer]
    for (let left = -10; left < 800;) {
      const width = (neon ? 16 : 9) + rand() * 28
      const top = 240 + layer * 17 - (rand() * .85 + .3) * (neon ? 50 : 24) * (1 + Math.abs(left - x) / 132)
      fill(ink, left, top, width + 2, 304 - top)
      if (neon) {
        if (rand() < .27) fill(ink, left + width * .43, top - 23, 2, 24)
        fill(rand() < .5 ? '#62edff6b' : '#ff589789', left, top, width, 1)
        if (rand() < .4) fill('#ec60dba0', left + 2, top, 1.3, 300 - top)
      } else {
        shape(ink, 'M' + (left - 3) + ' ' + (top + 1) + 'l' + (width * .5 + 3) + '-12l' + (width * .5 + 3) + ' 12Z')
      }
      for (let j = top + 5; j < 299; j += 6) {
        if (rand() < .5) fill(neon ? '#8befff68' : '#ffc28190', left + 4, j, 3 + rand() * (width - 8), 1.7)
      }
      left += width
    }
  }
  if (neon) {
    fill(wash(299, 480, '#83329b','#25134f','#0d0d33'), 0, 299, 800, 181)
    for (let i = -13; i <= 13; i++) line('#73a3ff97', 1.3, 'M' + (400 + i * 19) + ' 299l' + (i * 111) + ' 181')
    for (const offset of [0, 4, 10, 18, 31, 51, 83, 135]) fill('#df68f897', 0, 299 + offset, 800, 1.25)
    haze('#ff4aab', 468, 299, 440, 21, .52)
  } else {
    fill(wash(301, 480, '#af638f','#603677','#191737'), 0, 301, 800, 179)
    haze('#fb8292', x, 308, 215, 148, .91)
    for (let i = 0; i < 293; i++) {
      const depth = rand() ** 2 * 173
      const pos = i % 4 ? rand() * 800 : x + (rand() - .5) * (55 + depth)
      oval(i % 4 ? '#f09ab275' : '#ffe89ac8', pos, 304 + depth, 2 + rand() * 23, .2 + rand() * .85)
    }
  }
}

export function paintSmoothScenery(ctx: CanvasRenderingContext2D, theme: Theme, background: string): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const b = brushes(ctx)
  if (theme === 'garden') garden(b)
  else if (theme === 'space') orbit(b)
  else if (theme === 'ocean') reef(b)
  else skyline(b, theme === 'neon')
  b.fill(background + '12')
  const shade = b.stops(ctx.createRadialGradient(390, 224, 206, 390, 224, 475), ['#080b2b00','#080b2b10','#03082785'])
  b.fill(shade)
  ctx.restore()
}
