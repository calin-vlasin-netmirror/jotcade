import {ArrowRight,Check,ShieldCheck} from 'lucide-react'
import {Shell} from '../site/Shell'
import {offers} from '../studioOffers'
import {commerceOpen} from '../deploymentTarget'
import {kits} from '../kits'
import {kitCover} from '../kits/KitsPage'
import {contestPlans,keepDays} from './spec'
import './organiser.css'

const steps:[string,string][]=[
  ['Choose a game',commerceOpen?'Start from one of ten formats, one of your own Jotcade games, or a game licensed on the market.':'Start from one of ten formats or one of your own Jotcade games.'],
  ['Make it yours','Your colours, name, prize, dates, rules and link. Set up a quiz about your own products.'],
  ['Share one link','Send the page, print the QR code, or place the contest inside your website.'],
  ['Pick the winners','See every score, watch the best rounds again and download the list as a spreadsheet file.'],
]
const people=new Intl.NumberFormat('en')
const plans=(commerceOpen?['free','creator','pro','studio'] as const:['free'] as const).map(id=>({...contestPlans[id],price:id==='free'?0:offers[id].amount}))
export default function ContestsHome(){
  return <Shell current="campaigns">
    <section className="site-hero">
      <h1>Run a game contest people want to win</h1>
      <p>A branded game, a leaderboard and a list of entries, ready in a few minutes. Players need no account and no app. Every score is replayed on the server before it counts.</p>
      <div className="site-actions"><a className="primary" href="/campaigns/new">Create a contest<ArrowRight aria-hidden/></a><a className="outline" href="/campaigns/mine">My contests</a></div>
    </section>
    <ol className="contest-steps">{steps.map(([title,text],i)=><li key={title} className="site-panel"><span aria-hidden="true">{i+1}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
    <section className="site-section"><h2>Start from a format</h2>
      <div className="contest-formats">{kits.map(kit=><a className="site-card" key={kit.id} href={'/campaigns/new?format='+kit.id}>
        <span className="site-cover"><img src={kitCover(kit.id)} alt="" width="960" height="540" loading="lazy"/></span><h3>{kit.name}</h3></a>)}</div>
    </section>
    {commerceOpen&&<p className="site-note">Looking for something else? <a href="/market?type=contest">See games you can license for a contest</a>.</p>}
    <section className="site-section"><h2>{commerceOpen?'Included in your Jotcade plan':'What you get'}</h2>
      <div className="contest-plans">{plans.map(p=><div className="site-panel" key={p.sku}>
        <h3>{p.name}</h3><p className="contest-price">{p.price?'$'+(p.price/100).toFixed(2):'$0'}<small>{p.price?' / month':''}</small></p>
        <ul><li><Check aria-hidden/>{p.live===1?'1 contest':p.live+' contests'} running at a time</li>
          <li><Check aria-hidden/>{people.format(p.players)} players in each</li>
          <li><Check aria-hidden/>{p.badge?'Small “Made with Jotcade” link':'No Jotcade link'}</li></ul></div>)}</div>
      <p className="site-note">Rounds are not limited, only the number of people who enter.{commerceOpen&&' Prices are for test checkout on this preview site.'}</p>
    </section>
    <section className="site-section contest-honest"><h2><ShieldCheck aria-hidden/>What the score check does, and what it cannot do</h2>
      <p>The server plays every submitted round again from the recorded controls and compares it with the clock. Edited scores, invented rounds and rounds faster than real time are refused, and identical rounds are marked for you.</p>
      <p>It cannot prove who held the phone, or that nobody used an automatic player. Watch the leading rounds before you announce a winner. Quiz answers are part of the game file, so use a quiz for fun and not for a valuable prize.</p>
      <p>Jotcade contests rank skill. There are no random draws and no paid entries. You are the organiser, so check the rules that apply to promotions in your country. Names and email addresses are deleted {keepDays} days after a contest closes.</p>
    </section>
  </Shell>
}
