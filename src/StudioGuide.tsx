import { useState } from 'react'
import { ArrowRight, ClipboardList, Gamepad2, MessageCircle, Sparkles, WandSparkles } from 'lucide-react'
import { Modal } from './ui'
import { joinBrief } from './studioJourney'
import PlaythroughBuilder from './PlaythroughBuilder'
import {buildBrief,openBrief,removeCheckLines,type CheckFormat} from './playthroughBrief'

type AssistProps = {
  creative:boolean
  existing:boolean
  close:()=>void
}
export function StudioGuide({creative,existing,close}:AssistProps) {
  const build = creative ? 'Build' : existing ? 'Generate changes' : 'Generate game'
  const talk = creative ? 'Discuss' : 'Send'
  return <Modal title="Studio guide" close={close}>
    <div className="guide-body">
      <p>{existing?'Try one change at a time. Your saved version stays safe while you experiment.':
        'Describe what the player does and how they win. Go straight to a playable draft or talk it through first.'}</p>
      {import.meta.env.MODE==='staging'&&<p>Build game starts AI Developer in the background. Each tested step saves a private version. Review build lets you check the idea, engine and costs first. Quick build uses one generation in chat.</p>}
      <dl>
        <dt><MessageCircle aria-hidden="true"/>{talk}</dt>
        <dd>Ask a question or get suggestions. This leaves the game unchanged. Turn on Search web for ideas with sources.</dd>
        {creative && <><dt><ClipboardList aria-hidden="true"/>Tools → Plan</dt>
          <dd>Get a written plan to review before building. Turn off Search web to use this option.</dd></>}
        <dt><WandSparkles aria-hidden="true"/>Prompt builder</dt>
        <dd>Start with your idea. Link events to outcomes to explain how rules interact. You can revise the prompt without using credits.</dd>
        <dt><Sparkles aria-hidden="true"/>{build}</dt>
        <dd>Turn your message into a playable {existing?'edit':'game'}. Leave the box empty after a discussion to build from the reply.</dd>
        <dt><Gamepad2 aria-hidden="true"/>Preview and publish</dt>
        <dd>{existing?'Play the preview. Apply changes saves a new version. Discard returns to your previous draft.':
          'The first game saves as a private draft in My Games. Test it with Play preview.'} Use Publish when you want to share a playable link.</dd>
      </dl>
      {import.meta.env.MODE==='staging'&&<details><summary>Review browser tests and MOBA balance</summary>
        <p>Open Developer or My builds and expand a saved step. Browser playtest shows which inputs Studio tried and what it saw in the game. Check the preview on your own screen before publishing.</p>
        <p>In a MOBA, bots swap sides to check for an advantage. Studio can tune tower and core health and tests changes in fresh matches before applying them. Ask for a rebalance when editing an existing game. Expand Compare results to see wins and match times.</p>
        <p>Open Versions to restore the last tested draft. Your live game stays the same.</p>
      </details>}
      <details><summary>Test a Creative game</summary>
        {!existing&&<p>For a new Creative 2D or 3D game, add a play check in Prompt builder. Pick your controls in order and what should happen. Studio checks the result before saving.</p>}
        <p>Open Test game in Preview. Try a sequence or play for up to 20 seconds, stop, then open Last run. Pin checks to compare versions in this browser.</p>
        <p>Choose Balance when available to adjust the rules and compare two runs. Art direction changes how your game looks. Both let you review a preview before you save.</p>
      </details>
      <details><summary>More Studio tools</summary>
        <p>{!existing&&'Open Game type at the top of Chat and choose Creative to plan a project or edit code. '}Open Tools for manual steps and custom tests, or ask the AI team for feedback. Use Game settings and Versions after you save a draft.</p>
        <p>Enter uses the highlighted action for a clear request. For a new idea, choose the action yourself. Shift + Enter adds a new line. You can review cloud costs before starting a longer build.</p>
      </details>
    </div>
    <button className="primary" onClick={close}>Back to Studio<ArrowRight aria-hidden="true"/></button>
  </Modal>
}

const createFields=[
  ['What do you want to make?', 'A cozy game about a fox delivering letters'],
  ['How do you play?', 'Jump across rooftops with a tap or Space'],
  ['What is the goal?', 'Deliver five letters before sunset'],
  ['How should it look?', 'Warm light, painted roofs and a pink sky'],
]
const editFields=[
  ['What should change?', 'Add moving platforms to the last stage'],
  ['How should it work?', 'Pause each platform for a second at both ends'],
  ['What should stay the same?', 'Keep the other levels and all existing controls'],
  ['How should it look?', 'Add a gold glow to the moving platforms'],
]
const ruleFields=[
  ['Which actions depend on each other?', 'Each jump costs a spark. Pick up a lantern to recharge.'],
  ['What should happen at the limit?', 'With zero sparks, block jumps but let the player walk to a lantern.'],
]
export function PromptBuilder({existing,switchForRules,close,prompt,parts,limit,maximum,insert,testFormat}:Omit<AssistProps,'creative'>&{
  prompt:string;parts?:string[];limit:number;maximum:number;switchForRules:boolean
  testFormat?:CheckFormat
  insert:(text:string,parts:string[],switchMode:boolean)=>void
}) {
  const enabled=!existing&&!!testFormat
  const [start]=useState(()=>openBrief(prompt,parts,enabled?testFormat:undefined))
  const [values,update]=useState(start.values)
  const [plan,setPlan]=useState(start.plan)
  const [rulesOpen,showRules]=useState(()=>!!(values[4]||values[5]))
  const {body,fields,problem,manual,hasChecks,count}=buildBrief(values,plan,enabled)
  const customRules=switchForRules && !!joinBrief(values.slice(4))
  const switchMode=hasChecks || customRules || (body.length>limit && body.length<=maximum)
  const field=([question,hint]:string[],i:number)=>
    <label key={question}>{question}
      <textarea dir="auto" rows={i?2:3} value={values[i]} maxLength={maximum}
        placeholder={hint} onChange={e=>update(values.map((v,j)=>j===i?e.target.value:v))}/>
    </label>
  return <Modal title="Prompt builder" close={close}>
    <div className="builder-body">
      <p>Fill in the parts you know. You can review the message in Chat before using any credits.</p>
      {(existing?editFields:createFields).map(field)}
      <details open={rulesOpen} onToggle={e=>showRules(e.currentTarget.open)}>
        <summary>Link game rules <small>{values[4]||values[5]?'Added':'Optional'}</small></summary>
        <div>
          <p>Connect a player action to a result. Include what should happen if a condition is missing.</p>
          {ruleFields.map((item,i)=>field(item,i+4))}
          {!values[4]&&!values[5]&&<button className="rule-example" onClick={()=>{
            update([...values.slice(0,4),...ruleFields.map(([,example])=>example)])
          }}><Sparkles aria-hidden="true"/>Use the spark example</button>}
        </div>
      </details>
      {enabled&&<PlaythroughBuilder plan={plan} change={setPlan} manual={manual} clearManual={()=>update(removeCheckLines(values))}/>}
    </div>
    <div className="prompt-footer">
      <small role="status">{problem?problem:body.length>maximum?'Shorten your message by '+(body.length-maximum)+' characters.':
        hasChecks?count+(count===1?' check':' checks')+' · '+body.length+' / '+maximum+' characters':
        customRules?'Switch to Creative to build these linked rules.':
        switchMode?'Switch to Creative to keep all '+body.length+' characters.':body.length+' / '+limit+' characters'}</small>
      <button className="primary" disabled={!body||!!problem||body.length>maximum} onClick={()=>insert(body,fields,switchMode)}>
        <WandSparkles aria-hidden="true"/>{switchMode?'Use in Creative':'Use this prompt'}
      </button>
    </div>
  </Modal>
}

export function PromptEditor({prompt,maximum,close,insert}:{
  prompt:string;maximum:number;close:()=>void;insert:(text:string)=>void
}) {
  const [value,setValue]=useState(prompt)
  return <Modal title="Edit message" close={close}>
    <div className="builder-body expanded-message">
      <p>Keep changes returns your text to Chat. Nothing is sent yet.</p>
      <textarea aria-label="Full message" autoFocus dir="auto" value={value} maxLength={maximum}
        onChange={e=>setValue(e.target.value)}/>
      <small>{value.length} / {maximum} characters</small>
    </div>
    <div className="chat-buttons">
      <button className="outline" onClick={close}>Cancel</button>
      <button className="primary" onClick={()=>insert(value)}>Keep changes</button>
    </div>
  </Modal>
}
