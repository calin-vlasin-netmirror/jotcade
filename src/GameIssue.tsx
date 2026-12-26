import { useRef, useState } from 'react'
import { Flag, Send } from 'lucide-react'
import { Modal } from './ui'
import { api } from './projects'
import { issueTopics, type IssueTopic } from './reviewTypes'
import './rating.css'

export function GameIssue({ slug,release }: { slug:string;release?:number }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [topic,setTopic]=useState<IssueTopic>('play')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef('')
  return <div className="game-issue">
    <button className="text-action" onClick={() => { setOpen(true); setError(''); setSent(false) }}>
      <Flag aria-hidden="true"/>Report a game issue
    </button>
    {open && <Modal title={sent ? 'Report sent' : 'Report a game issue'} busy={busy} close={() => setOpen(false)}>
      {sent ? <>
        <p role="status">Thanks for letting us know. Your report is private and won’t affect the game’s rating.</p>
        <button className="primary" onClick={() => setOpen(false)}>Done</button>
      </> : <form className="game-issue-form" onSubmit={async event => {
        event.preventDefault()
        if (busy || !text.trim()) return
        setBusy(true)
        setError('')
        try {
          request.current ||= crypto.randomUUID()
          await api('/api/reviews/' + slug + '/issue', { text, topic, release, requestId: request.current })
          setSent(true)
          setText('')
          setTopic('play')
          request.current = ''
        } catch (e) { setError((e as Error).message) }
        finally { setBusy(false) }
      }}>
        <p>Only the Jotcade team sees this report. Leave out personal and payment details.</p>
        <label>Issue type
          <select value={topic} disabled={busy} onChange={e=>{setTopic(e.target.value as IssueTopic);request.current=''}}>
            {Object.entries(issueTopics).map(([id,name])=><option value={id} key={id}>{name}</option>)}
          </select>
        </label>
        <label>What happened?
          <textarea required rows={4} maxLength={500} disabled={busy} value={text}
            placeholder={topic==='play'?'For example, the game freezes when I press Play.':'Describe what you noticed and where in the game it happened.'}
            onChange={e => { setText(e.target.value); request.current = '' }}/>
        </label>
        <small>{500 - text.length} characters left</small>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || !text.trim()}><Send/>{busy ? 'Sending…' : 'Send issue report'}</button>
      </form>}
    </Modal>}
  </div>
}
