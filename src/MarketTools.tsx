import {useState} from 'react'
import {studioProducts,isStudioProduct} from './studio3d/marketPacks'
import {testUSD} from './MarketCheckout'

export const labels={maps:'FPS map pack',audio:'Sound pack',textures:'Procedural textures',animations:'Animation pack',template:'Editable template',contest:'Contest licence',art:'2D artwork pack',models:'3D model pack',...studioProducts,modules:'Logic modules',frame:'Aurora frame',pass:'Supporter pass',premium:'Premium edition'}
export type Product=keyof typeof labels
export const details={
  premium:'Unlock an extra playable edition. The original game stays free. Single-player only, without cloud saves or custom artwork.',
  template:'Copy game rules and levels to My Games. Original artwork and private notes are excluded.',
  contest:'Run your own branded contests with this exact version of the game: your name, prize, leaderboard and results. You do not receive the project files.',
  frame:'Add a luminous cyan border to your game screen.',
  pass:'Show a gold badge. Check in from this game on five different days to unlock new ranks and frame colors.',
  prefab:'Add one 3D object and its children to a scene. Includes geometry, motion and physics settings.',
  material:'Apply a surface to a selected object in 3D Studio. Includes color, texture, metal, roughness and glow.',
  scene:'Use the entire scene with its lighting or add just its objects to your game. Gameplay scripts stay with the seller.',
  maps:'Get a private editable FPS project with every map and its gameplay scripts. Artwork and private notes are excluded.',
  audio:'Get the audio_pack module with original sound routines. Reuse it from My modules in a Creative project.',
  textures:'Get the texture_pack module with procedural drawing functions for Creative projects.',
  animations:'Get the animation_pack module with reusable motion functions for Creative projects.',
  art:'Copy the listed images into Art Studio. Includes attached, locally stored images and sprite sheets. Previously purchased artwork is excluded.',
  models:'Copy eligible 3D models into your Art Studio library. Includes imported models and newly generated 3D assets.',
  modules:'Get the reusable functions from this release. Review and install them from Project files → Reusable modules → My purchases. Optional hooks connect the pack to gameplay.'
}
type Basics={title:string;kind:Product;version:number}
type Team=Basics&{id:string;offer:string;owner:string;partner:string;percent:number;accepted:number|null;copy:string|null;proposal:string|null}
type Receipt=Basics&{offer:string;owner:string;created:number;gross:number;state:string;slug:string|null;release:number|null;copy:string|null;trashed?:0|1;premiumVersion:number|null;slots:string|null;stripe?:boolean|0|1}
type PartnerIncome=Basics&{id:string;owner:string;earned:number;orders:number}
export type MarketDetails={viewer:string;teams:Team[];receipts:Receipt[];shares:PartnerIncome[]}
export type PastPurchase=Basics&{offer:string;state:string;created:number}
type Actions={busy:boolean;refresh:(body?:object,message?:string)=>Promise<void>}

export function RefundRequest({id,busy,refresh}:{id:string}&Actions){
  return <details><summary>Request a refund</summary>
    <p>Within 14 days of purchase, select a reason to send it to the creator. A refund ends your license. Private drafts stay in My Games.</p>
    <div className="lab-actions">{['Missing content','Does not work','Rights concern','Accidental purchase'].map(reason=>
      <button key={reason} className="outline" disabled={busy} onClick={()=>refresh({action:'dispute',id,reason},'Request sent.')}>{reason}</button>)}</div>
  </details>
}

// Deleting a purchased copy keeps the license, so the buyer can get it again for free.
export const copied=(kind:Product)=>kind==='template'||kind==='maps'
export function NewCopy({id,trashed,busy,refresh}:{id:string;trashed?:boolean|0|1}&Actions){
  return trashed?<b>Your copy is in Trash. Restore it in My Games.</b>:
    <button className="primary" disabled={busy} onClick={()=>refresh({action:'newCopy',id},'Private copy added to My Games.')}>Get a new copy</button>
}

export const contestLink=(offer:string)=>'/campaigns/new?licence='+offer
export function editionLink(slug:string,offer:string){
  return '/play/'+slug+'?edition='+encodeURIComponent(offer)
}
export function PastPurchases({items,slug,busy,refresh}:{items:PastPurchase[];slug:string}&Actions){
  return items.map(e=><article key={e.offer}>
    <small>Your previous {e.kind==='premium'?'edition':labels[e.kind].toLowerCase()} · v{e.version}</small><h3 dir="auto">{e.title}</h3>
    {e.kind!=='premium'&&<p>This item ended when the creator updated the game or stopped the listing.</p>}
    {e.state!=='active'&&<p>Refund request · {e.state}</p>}
    {e.kind==='premium'&&e.state!=='refunded'&&<a className="primary" href={editionLink(slug,e.offer)}>Play edition</a>}
    {e.state==='active'&&Date.now()-e.created<=14*86400000&&<RefundRequest id={e.offer} busy={busy} refresh={refresh}/>}
  </article>)
}
export const permission=(kind:Product)=>kind==='premium'?'Play this edition while the base game is public. No editing or redistribution.':
  kind==='contest'?'Use this version in any number of your own contests. No editing, copying or resale.':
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
        <h3 dir="auto">{t.title}</h3>
        <p>@{t.owner} keeps {100-t.percent}% and @{t.partner} gets {t.percent}% of creator proceeds. A refund reverses both shares.</p>
          <p>For Stripe test sales, both creators need to finish Connect setup in <a className="lab-origin" href="/my-games?connect=account">Earnings &amp; payouts</a>.</p>
        <p>Acceptance allows one editable copy with source credit, excluding artwork, premium content and private notes. Games with licensed 3D items cannot be copied. You can publish a variation. Ending the split only affects future sales.</p>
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
        <h3 dir="auto">{r.title}</h3>
        {r.release&&<p>Source release {r.release} · {r.slug?<a className="lab-origin" href={'/play/'+r.slug}>Play current game</a>:'Source offline'}</p>}
        {!refunded&&isStudioProduct(r.kind)&&<p>Open a game in 3D Studio, then use Marketplace → Library to add this purchase.</p>}
        {r.slots&&!refunded&&<p>In Art Studio · {r.slots}</p>}
        <p>{new Date(r.created).toLocaleDateString()} · {r.state==='open'?'Refund under review':r.state==='declined'?'Refund declined':r.state==='refunding'?'Refund in progress':r.state}</p>
        <p>{terms}</p>
        <div className="lab-actions">
          {!refunded&&r.kind==='premium'&&r.slug&&<a className="primary" href={editionLink(r.slug,r.offer)}>Play edition</a>}
          {!refunded&&r.kind==='contest'&&<a className="primary" href={contestLink(r.offer)}>Create a contest</a>}
          {!refunded&&copied(r.kind)&&(r.copy?<a className="primary" href={'/studio/'+r.copy}>Open copy</a>:
            <NewCopy id={r.offer} trashed={r.trashed} busy={busy} refresh={refresh}/>)}
          <a className="outline" download={'jotcade-'+r.offer+'.json'} href={'data:application/json;charset=utf-8,'+encodeURIComponent(license)}>Save receipt</a>
          {r.gross>0&&r.state==='active'&&Date.now()-r.created<=14*86400000&&<RefundRequest id={r.offer} busy={busy} refresh={refresh}/>}
        </div>
      </article>
    })}
  </>
}

type SaleState={version:number;price:number;active:number;slug?:string|null;stripe?:boolean|0|1;stripeReady?:boolean|0|1}
export function SaleNotice({sale,busy,relist}:{sale:SaleState;busy:boolean;relist?:()=>void}){
  if(!sale.active)return null
  // Only the current public version is on sale, even if an older listing is still active.
  if(!sale.slug)return <><p className="lab-tip"><b>Not on sale</b> This listing belongs to v{sale.version}, which is not your current public version.</p>
    {relist&&<button className="outline" disabled={busy} onClick={relist}>List the current version</button>}</>
  return sale.stripe?<p className="lab-tip"><b>Stripe sandbox · {testUSD(sale.price)} USD</b>
    {sale.stripeReady?'Test checkout is available.':'Connect setup pending. Each creator must finish onboarding in Earnings & payouts.'}</p>:null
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
