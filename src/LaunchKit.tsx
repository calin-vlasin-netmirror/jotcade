import { lazy, Suspense, useState } from 'react'
import { ChevronDown, QrCode } from 'lucide-react'
import type { Project } from './projects'
import './launch-kit.css'

const Poster = lazy(() => import('./LaunchPoster').catch(() => ({
  default: () => <p role="alert">Couldn’t load the poster tools. You can still copy the game link.</p>
})))

// Receive only the live release and, when it matches, its title. Draft artwork,
// creator data and private prompts have no place in a portable image.
export function LaunchKit({live, title}: {live: NonNullable<Project['live']>; title?: string}) {
  const [expanded, setExpanded] = useState(false)
  return <details className="launch-kit" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><QrCode aria-hidden="true"/>QR code &amp; poster<ChevronDown aria-hidden="true"/></summary>
    {expanded && <Suspense fallback={<p role="status">Preparing your QR code…</p>}>
      <Poster path={live.path} title={title} visibility={live.visibility}/>
    </Suspense>}
  </details>
}
