import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Download } from 'lucide-react'
import { posterInfo, renderPoster, skies, type PosterInput, type PosterInfo, type Sky } from './launchPosterArt'

export default function LaunchPoster({path, title, visibility}: PosterInput) {
  const info = useMemo(() => posterInfo(location.origin, {path, title, visibility}), [path, title, visibility])
  return info ? <Preview key={JSON.stringify(info)} info={info}/> :
    <p role="alert">We can’t make a poster for this address. Check the game link above.</p>
}

function Preview({info}: {info: PosterInfo}) {
  const code = useRef<SVGSVGElement>(null)
  const [scan, setScan] = useState(false)
  const [sky, setSky] = useState<Sky>('Aurora')
  const [file, setFile] = useState<{sky: Sky; url?: string}>()
  const ready = file?.sky === sky
  const url = ready ? file?.url : undefined
  useEffect(() => {
    const svg = code.current!
    let active = true
    let url: string | undefined
    async function draw() {
      try {
        await document.fonts?.ready
        if (!active) return
        const blob = await renderPoster(info, sky, svg)
        if (!active) return
        url = URL.createObjectURL(blob)
        setFile({sky, url})
      } catch {
        if (active) setFile({sky})
      }
    }
    void draw()
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [sky, info])

  return <div className="launch-tools">
    {info.unlisted && <p className="launch-warning">Anyone with this image can play and forward the link. Replacing the link disables old posters.</p>}
    <div className="launch-options" role="group" aria-label="Preview">
      <button type="button" aria-pressed={!scan} onClick={() => setScan(false)}>Poster</button>
      <button type="button" aria-pressed={scan} onClick={() => setScan(true)}>Scan QR</button>
    </div>
    <div hidden={!scan}>
      <QRCodeSVG className="launch-scan" ref={code} level="Q" value={info.url} size={248}
        marginSize={4} fgColor="#0b0e16" bgColor="#ffffff" title="Scan to open the game link above"/>
    </div>
    {scan ? <p>Point your phone’s camera at the code, or open the game link above.</p> : <>
      {!ready ? <div className="launch-drawing" aria-hidden="true"/> : url && <img width={1080} height={1350} src={url}
        alt={info.title + ' · Scan to play or use the game link above'}/>}
      <div className="launch-options" role="group" aria-label="Poster colors">
        {(Object.keys(skies) as Sky[]).map(option =>
          <button key={option} type="button" aria-pressed={option === sky} onClick={() => {
            if (option !== sky) { setFile(undefined); setSky(option) }
          }}><i aria-hidden="true" style={{backgroundColor: skies[option].light}}/>{option}</button>
        )}
      </div>
    </>}
    {!ready ? <p className="launch-wait" role="status">Drawing your poster…</p> : url ?
      <a className="primary launch-save" href={url} download="jotcade-poster.png">
        <Download aria-hidden="true"/>Download poster
      </a> : <p role="alert">Can’t create the image here. Use Scan QR or copy the link above.</p>}
    {(!ready || url) && <p className="launch-dimensions">PNG · 1080 × 1350 · Made on this device</p>}
  </div>
}
