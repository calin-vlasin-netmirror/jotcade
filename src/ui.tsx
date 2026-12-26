import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Play, X } from 'lucide-react'

export function Brand({ href = '/' }: { href?: string }) {
  return <a className="brand" href={href} aria-label="Jotcade home">
    <img width="40" height="40" src="/jotcade.svg" alt="" />Jotcade
  </a>
}

export function SceneArt({ art }: { art?: number }) {
  if (art !== undefined) {
    return <div aria-hidden="true" className={'cover cover-' + art} />
  }
  return <div className="sunset" aria-hidden="true">
    <span className="fox" />
    <span className="coin" /><span className="coin" /><span className="coin" />
  </div>
}

export function Modal({ title, close, children, busy }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  // Close while the dialog is still mounted so the browser restores focus.
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby={heading} onCancel={e => {
    e.preventDefault()
    if (!busy) close()
  }} onClick={e => { if (e.target === ref.current && !busy) close() }}>
    <div className="dialog-body">
      <button type="button" className="icon close" aria-label="Close" onClick={close} disabled={busy}><X /></button>
      <h2 id={heading}>{title}</h2>
      {children}
    </div>
  </dialog>
}

export const playIcon = <Play fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
