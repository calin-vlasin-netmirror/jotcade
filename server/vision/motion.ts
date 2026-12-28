import {createFree} from '../../src/creative/free/game'
import type {CreativeProject} from '../../src/creative/types'
import {route} from '../../src/creative/probes'

// A stationary merchant can be the main character of a complete trading
// puzzle. Direction keys, winning and "show every transition" do not imply
// traversal. The reviewer still has to identify the relevant moving actor.
export function requestsTravel(intent:string){
  const text=intent.replace(/^Work in progress\. Check visible requirements in the current part only\. Scope hint:[^\n]*\n/,'')
    .normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const traversal=/\b(?:walks?|travels?|teleports?|cross(?:es)?|flies|swims?|climbs?|traverseaz\w*|deplas\w*|alearg\w*|zboar\w*|inoat\w*|decoleaz\w*|aterizeaz\w*|pasest\w*|ma mut\w*|se mut\w*)\b/
  const direction=/\b(?:moves?|moving|jumps?|runs?|go(?:es)?|returns?|drives?|slides?|sails?|reel|muta|merge|merg|ajung\w*|sare|sar|trece\w*)\b(?:\s+[\w-]+){0,4}\s+(?:left|right|up|down|forward|back|across|between|toward\w*|from|to|through|stanga|dreapta|sus|jos|inainte|inapoi|spre|pe|prin|in|la|de|linia)\b/
  const direct=/\b(?:move|steer|muta|misca|condu)\s+(?:(?:the|a|un)\s+)?(?:player|hero|character|avatar|ship|boat|car|jucator\w*|erou\w*|personaj\w*|nava|barca|masina)\b/
  return text.split(/[.!?;,\n]|\b(?:but|dar|insa|and|si|while|iar)\b/).some(clause=>
    !/\b(?:camera|background|cursor|pointer|indicator|hud|menu|overlay|scenery|progress bar|fundal\w*|meniu\w*|cursor\w*)\b/.test(clause)&&
    !/\b(?:not|never|no|without|don't|stay still|stationary|nu|fara|nemiscat\w*)\b/.test(clause)&&
    (traversal.test(clause)||direction.test(clause)||direct.test(clause)))
}

// A successful logical transition can leave its visual subject behind. Measure
// unique actors at every tick of short winning paths. Never infer identity when
// instances are duplicated, appear partway through, or change their kind.
export function motionTrace(project:CreativeProject,actions:string){
  const trial=route(project,actions)
  if(!trial)return []
  const sim=createFree(project)
  const subjects=new Map<string,{origin:number[];travel:number}>()
  let work=0
  function collect(){
    const frame=sim.frame()
    work+=sim.drawCost()+frame.commands.length*12
    const seen=new Map<string,number[]|null>()
    for(const {op,args} of frame.commands){
      if(op!=='model'&&op!=='sprite')continue
      const name=String(args[0])
      if(!/^[A-Za-z0-9_-]{1,32}$/.test(name))continue
      const pos=args.slice(1,op==='model'?4:3).map(Number)
      seen.set(name,seen.has(name)?null:pos)
      if(!frame.tick)subjects.set(name,{origin:pos,travel:0})
    }
    for(const [name,subject] of subjects){
      const coords=seen.get(name)
      if(!coords||coords.length!==subject.origin.length)subjects.delete(name)
      else subject.travel=Math.max(subject.travel,Math.hypot(...coords.map((x,i)=>x-subject.origin[i])))
    }
  }
  collect()
  for(const {bits,duration} of trial.steps){
    for(let i=0;i<duration&&sim.state.status==='running';i++){
      if(!subjects.size||work>=1_200_000)return []
      work+=sim.step(bits)
      collect()
    }
  }
  if(sim.state.status!=='won'||work>=1_200_000)return []
  return [...subjects].slice(0,12).map(([name,{travel}])=>({name,stationary:travel===0}))
}
