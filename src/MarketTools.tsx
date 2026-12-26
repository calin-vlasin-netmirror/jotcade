import {useState} from 'react'
import {studioProducts,isStudioProduct} from './studio3d/marketPacks'
import {testUSD} from './MarketCheckout'

export const labels={maps:'FPS map pack',audio:'Sound pack',textures:'Procedural textures',animations:'Animation pack',template:'Editable template',art:'2D artwork pack',models:'3D model pack',...studioProducts,modules:'Logic modules',frame:'Aurora frame',pass:'Supporter pass',premium:'Premium edition'}
export type Product=keyof typeof labels
type Basics={title:string;kind:Product;version:number}
type Team=Basics&{id:string;offer:string;owner:string;partner:string;percent:number;accepted:number|null;copy:string|null;proposal:string|null}
type Receipt=Basics&{offer:string;owner:string;created:number;gross:number;state:string;slug:string|null;release:number|null;copy:string|null;premiumVersion:number|null;slots:string|null;stripe?:boolean|0|1}
type PartnerIncome=Basics&{id:string;owner:string;earned:number;orders:number}
export type MarketDetails={viewer:string;teams:Team[];receipts:Receipt[];shares:PartnerIncome[]}
type Actions={busy:boolean;refresh:(body?:object,message?:string)=>Promise<void>}

export function RefundRequest({id,busy,refresh}:{id:string}&Actions){
  return <details><summary>Request a refund</summary>
    <p>Within 14 days of purchase, select a reason to send it to the creator. A refund ends your license. Private drafts stay in My Games.</p>
    <div className="lab-actions">{['Missing content','Does not work','Rights concern','Accidental purchase'].map(reason=>
      <button key={reason} className="outline" disabled={busy} onClick={()=>refresh({action:'dispute',id,reason},'Request sent.')}>{reason}</button>)}</div>
  </details>
}

export function editionLink(slug:string,offer:string){
  return '/play/'+slug+'?edition='+encodeURIComponent(offer)
}
export const permission=(kind:Product)=>kind==='premium'?'Play this edition while the base game is public. No editing or redistribution.':
  ['pass','frame'].includes(kind)?'Personal use on this game release while the item is listed.':
  'Copy, edit and publish within your games. No standalone resale.'
export function MarketLibrary({data,busy,refresh}:Actions&{data:MarketDetails}){
  return <>
    <h3>Collaborations</h3>
    <p>Share future test sales of one listing. Invite a creator from Earnings. Each partner works on a private copy of the free version.</p>
    {!data.teams.length&&<small>No pending or active collaborations.</small>}
    {data.teams.map(t=>{
      const partner=t.partner===data.viewer
      return <article key={t.id}>
        <small>{labels[t.kind]} · v{t.version} · {t.accepted?'Active':'Pending'}</small>
        <h3>{t.title}</h3>
        <p>@{t.owner} keeps {100-t.percent}% and @{t.partner} gets {t.percent}% of creator proceeds. A refund reverses both shares.</p>
          <p>For Stripe test sales, both creators need to finish Connect setup in <a className="lab-origin" href="/my-games?connect=account">Earnings &amp; payouts</a>.</p>
        <p>Acceptance allows one editable copy with source credit, excluding artwork, premium content and private notes. You can publish a variation. Ending the split only affects future sales.</p>
        <div className="lab-actions">
          {partner&&!t.accepted&&<button className="primary" disabled={busy} onClick={()=>refresh({action:'accept',id:t.id,agree:true},'Collaboration active.')}>Accept terms</button>}
          {partner&&!!t.accepted&&(t.copy?<a className="primary" href={'/studio/'+t.copy}>Edit your copy</a>:
            <button className="primary" disabled={busy} onClick={()=>refresh({action:'teamCopy',id:t.id},'Private copy created.')}>Start a private copy</button>)}
          {t.proposal&&<a className="outline" href={'/play/'+t.proposal}>Play partner version</a>}
          <button className="outline" disabled={busy} onClick={()=>refresh({action:'leave',id:t.id},'Future sales are no longer shared.')}>{t.accepted?'End future split':partner?'Decline':'Withdraw invitation'}</button>
        </div>
      </article>
    })}
    <h3>Purchase licenses</h3>
    <p>Your latest 100 test orders. Each receipt records what the seller authorized. A refund ends the license.</p>
    {!data.receipts.length&&<small>Get a template or an item in Browse to see its license.</small>}
    {data.receipts.map(r=>{
      const refunded=r.state==='refunded'
      const terms=refunded?'This license ended after a refund.':permission(r.kind)
      const license=JSON.stringify({sandbox:true,holder:data.viewer,terms,asOf:new Date().toISOString(),
        payment:r.stripe?{method:'stripe_test',currency:'USD',cents:r.gross}:{method:'test_coins',coins:r.gross},receipt:r},null,2)
      return <article key={r.offer}>
        <small>{labels[r.kind]} · @{r.owner} · v{r.premiumVersion??r.version} · {r.stripe?testUSD(r.gross)+' USD · Stripe sandbox':r.gross+' test coins'}</small>
        <h3>{r.title}</h3>
        {r.release&&<p>Source release {r.release} · {r.slug?<a className="lab-origin" href={'/play/'+r.slug}>Play current game</a>:'Source offline'}</p>}
        {!refunded&&isStudioProduct(r.kind)&&<p>Open a game in 3D Studio, then use Marketplace → Library to add this purchase.</p>}
        {r.slots&&!refunded&&<p>In Art Studio · {r.slots}</p>}
        <p>{new Date(r.created).toLocaleDateString()} · {r.state==='open'?'Refund under review':r.state==='declined'?'Refund declined':r.state==='refunding'?'Refund in progress':r.state}</p>
        <p>{terms}</p>
        <div className="lab-actions">
          {!refunded&&r.kind==='premium'&&r.slug&&<a className="primary" href={editionLink(r.slug,r.offer)}>Play edition</a>}
          {!refunded&&r.copy&&<a className="primary" href={'/studio/'+r.copy}>Open copy</a>}
          <a className="outline" download={'jotcade-'+r.offer+'.json'} href={'data:application/json;charset=utf-8,'+encodeURIComponent(license)}>Save receipt</a>
          {r.gross>0&&r.state==='active'&&Date.now()-r.created<=14*86400000&&<RefundRequest id={r.offer} busy={busy} refresh={refresh}/>}
        </div>
      </article>
    })}
  </>
}

export function InvitePartner({busy,refresh,id,team}:{id:string;team?:Team}&Actions){
  const [partner,setPartner]=useState('')
  const [percent,setPercent]=useState(25)
  const [consent,agree]=useState(false)
  if(team)return <small>{team.accepted?'Sharing with':'Invited'} @{team.partner} · {team.percent}% of creator proceeds · Manage in Library</small>
  return <details>
    <summary>Invite a collaborator</summary>
    <label>Public creator handle<input value={partner} maxLength={50} placeholder="@creator" onChange={e=>{setPartner(e.target.value);agree(false)}}/></label>
    <label>Partner share of creator proceeds<select value={percent} onChange={e=>{setPercent(+e.target.value);agree(false)}}>
      {Array.from({length:15},(_,i)=><option key={i} value={5*(i+1)}>{5*(i+1)}%</option>)}
    </select></label>
    <label className="lab-confirm"><input type="checkbox" checked={consent} onChange={e=>agree(e.target.checked)}/>
      I allow this creator to edit and publish an attributed copy of the free game. We share future test sales of this listing after acceptance, including refund adjustments.</label>
    <button className="primary" disabled={busy||!partner.trim()||!consent} onClick={()=>refresh({action:'invite',id,partner:partner.trim().replace(/^@/,'').toLowerCase(),percent,allowCopy:true},'Invitation saved in the creator’s marketplace library.')}>Invite partner</button>
  </details>
}

export function revenueTip(s:{visitors:number;sales:number;repeatVisits:number;price:number;plays:number;kind:Product}){
  if(!s.price)return 'Use this free item to reach players. Try a separate paid cosmetic once you see repeat visits.'
  if(!s.visitors)return s.plays?'Players have started this game. Share the shop link with your community.':'Start by sharing the game and inviting a few playtesters.'
  if(s.visitors<10)return 'Wait for more store visits before changing the price. Try one community challenge this week.'
  if(!s.sales)return 'Visitors have yet to buy. Show the benefit in the free game and test one lower price.'
  if(s.repeatVisits>=s.visitors/4&&s.kind!=='pass')return 'At least a quarter of store visitors returned. Try a supporter pass with daily ranks.'
  return 'Compare purchases with visits after each promotion. Change one element at a time.'
}
export function Campaign({slug,token}:{slug:string;token:string}){
  const url=location.origin+'/play/'+slug+'?shop='+token
  const [status,report]=useState('')
  return <details><summary>Creator link · 90% share</summary>
    <p>Share this link. When a signed-in player first opens the shop through it, this item earns 90% for the team, rounded down to whole test coins or cents. Other visits earn 80%.</p>
    <label>Share link<input readOnly value={url} onFocus={e=>e.target.select()}/></label>
    <button className="outline" onClick={async()=>{try{await navigator.clipboard.writeText(url);report('Copied')}catch{report('Select the link and copy manually.')}}}>Copy link</button>
    <small role="status">{status}</small>
  </details>
}
