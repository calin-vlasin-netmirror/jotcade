import { avatars } from './library'

// Six original 16-pixel portraits. Each color is drawn as a single SVG path.
const sprites = {
  fox: ['#513472', '#ff873b', '#de4930', `
................
..##........##..
..#a#......#a#..
..#aa######aa#..
..#bwbaaaabwb#..
..#baaaaaaaab#..
.#baaaaaaaaaab#.
.#aawwaaaawwaa#.
#aaaw#aaaa#waaa#
#wwaa#aaaa#aaww#
.#wwra####arww#.
..#wwww##wwww#..
...##wwwwww##...
.....######.....
................
................`],
  cat: ['#392d75', '#c1a4ff', '#8160d7', `
................
................
..##........##..
..#a#......#a#..
..#ra######ar#..
..#rraabaarrb#..
.#baabababaaab#.
.#aaaaaaaaaaab#.
.#aa##aaaa##ab#.
##aaw#aaaaw#ab##
.#arraa##aarrb#.
##baaw#ww#waab##
..#bbawwwwabb#..
...##########...
................
................`],
  owl: ['#5b323f', '#ffc047', '#ba5733', `
................
................
.##..........##.
.#a##########a#.
..#aaabbbbaaa#..
..#a##aaaa##a#..
.#a#ww#aa#ww#a#.
.#b#w##aa#w##b#.
.#b#ww#bb#ww#b#.
.#aa##abba##aa#.
.#bbaawbbwaabb#.
..#bbwwwwwwbb#..
..#bawawawawb#..
...##wwwwww##...
.....######.....
................`],
  frog: ['#19465a', '#96eb51', '#3ba460', `
................
................
...###....###...
..#aaa#..#aaa#..
.#awwwa##awwwa#.
.#aw##aaaaw##a#.
.#aw##aaaaw##a#.
.#baaaaaaaaaab#.
#aarrraaaarrraa#
#baa#aaaaaa#aab#
#baww######wwab#
.#bwwwwwwwwwwb#.
..##bwwwwwwb##..
....########....
................
................`],
  panda: ['#a84269', '#ecf6ff', '#353453', `
................
................
..###......###..
.#bbb######bbb#.
.#bbaaaaaaaabb#.
.#baaaaaaaaaab#.
..#aaabbaabaa#..
.#aabbaaaabbaa#.
.#abw#baabw#ba#.
.#ab##baab##ba#.
.#aarra##arraa#.
..#aaawwwwaaa#..
...#aaaaaaaa#...
....########....
................
................`],
  bot: ['#254072', '#68eaf5', '#2382ba', `
................
.......##.......
......#rr#......
.......##.......
...##########...
..#awwwwaaaab#..
..#aaaaaaaaab#..
.##a########b##.
#ab#bwwbbwwb#ba#
#ab#bwwbbwwb#ba#
#bb##########bb#
.##aaaaaaaaab##.
..#abb####bbb#..
...##########...
................
................`],
}

const portraits = avatars.map(name => {
  const [background, a, b, pattern] = sprites[name]
  const colors = { '#': '#151429', w: '#fff5d8', r: '#ff7085', a, b }
  const rows = pattern.trim().split('\n')
  const paths = Object.entries(colors).map(([pixel, color]) => {
    const d = rows.map((line, y) => [...line].map((key, x) =>
      key === pixel ? 'M' + x + ' ' + y + 'h1v1h-1Z' : '').join('')).join('')
    return d && <path key={pixel} fill={color} d={d} />
  })
  return { background, paths }
})

export function Avatar({ avatar = 0, size = 36 }: { avatar?: number; size?: number }) {
  const { background, paths } = portraits[avatar] ?? portraits[0]
  return <svg aria-hidden="true" viewBox="0 0 16 16" width={size} height={size}
    style={{ width: size, height: size, borderRadius: '25%', background }} shapeRendering="crispEdges">
    {paths}
  </svg>
}
