import type { WorldSpec } from '../src/game2d/rules'

// Only for new, already parsed proposals. Never rewrite saved games, manual
// rules, replays or edits. The result goes through the interpreter again.
export function resolveCollisions(game:WorldSpec):WorldSpec {
  const rows=game.rules.map(line=>{
    const [head,body]=line.split('=>').map(part=>part.trim().replace(/ +/g,' '))
    const [pair,when]=head.split(' if ')
    const [actor,other]=pair.split(' touch ')
    return {head,actor,other,when,commands:body.split(';').map(s=>s.trim()).filter(Boolean)}
  })
  const wins=rows.filter(row=>row.commands.includes('win'))
  const goal=wins.length===1 ? /^(\w+) *>= *(\d+)$/.exec(wins[0].when) : null
  const rules=rows.map((row,index)=>{
    const original=game.rules[index]
    const {head,actor,other,commands}=row
    if(!other)return original
    const self=game.objects.find(item=>item.id===actor)!
    const target=game.objects.find(item=>item.id===other)!

    // A horizontal catcher should never get the falling object's reset
    // commands. Require a matching miss rule and the same pair of setters.
    if(self.start && self.vy===0 && self.y>=360 && target.vy>0 &&
      commands.includes('add score 1') && commands.length===3 &&
      rows.some(r=>r.actor===actor && r.commands.some(c=>/^(add x|set vx) .*?\b(left|right)\b/.test(c))) &&
      !rows.some(r=>r.actor===actor && r!==row && r.commands.some(c=>/^(set|add) (y|vy) /.test(c)))) {
      const reset=commands.filter(c=>/^set [xy] /.test(c))
      if(reset.length===2 && reset.includes('set y 0') && reset.some(c=>/^set x .*\brand\b/.test(c)) &&
        rows.some(r=>r.actor===other && !r.other && /^y *>/.test(r.when) &&
          r.commands.length===2 && reset.every(c=>r.commands.includes(c)))){
        return head+' => '+commands.map(c=>c.replace(/^set ([xy]) /,'set other.$1 ')).join('; ')
      }
    }

    // A single moving target cannot be destroyed on the first hit if the
    // only path to victory needs repeated hits and it never respawns.
    if(goal && Number(goal[2])>1 && !self.start && target.start && (target.vx||target.vy) &&
      commands.includes('destroy') && commands.includes('destroy other') &&
      commands.filter(c=>c==='add '+goal[1]+' 1').length===1 &&
      (goal[1]==='score'||game.variables.some(v=>v.replace(/ /g,'')===goal[1]+'=0')) &&
      rows.some(r=>/\b(action|pressAction)\b/.test(r.when) &&
        r.commands.some(c=>c.split(' ')[0]==='spawn' && c.split(' ')[1]===actor)) &&
      !rows.some(r=>r.commands.some(c=>{
        const [op,name]=c.split(' ')
        return (op==='spawn'&&name===other) || ((op==='add'||op==='set')&&name===goal[1]&&
          (r!==row||c!=='add '+goal[1]+' 1'))
      }))){
      return head+' => '+commands.filter(c=>c!=='destroy other').join('; ')
    }
    return original
  })
  return {...game,rules}
}
