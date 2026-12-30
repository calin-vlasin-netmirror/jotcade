import {afterEach,beforeEach,describe,expect,it} from 'vitest'
import {createElement,Fragment} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {jsx,jsxs,speak} from './jsx-runtime'
import {known,tr,translating,useWords,type Words} from './translate'
import play from './ro.json'
import studio from './ro-studio.json'

const words:Words={'Play now':'Joacă acum','# games':'# joc|# jocuri|# de jocuri','Talk to {}':'Vorbește cu {}','Check {}.':'Verifică {*}.','the title':'titlul',
  '{} · Score #':'{*} · Scor #','Victory':'Victorie','Name':'Nume','Fast':'Rapid','Version # of #':'Versiunea # din #'}
beforeEach(()=>useWords(words))
afterEach(()=>useWords(undefined))
const html=renderToStaticMarkup

describe('texts',()=>{
  it('stays in English without a list and for a missing entry',()=>{
    expect(tr('Something new')).toBe('Something new')
    useWords(undefined)
    expect(translating()).toBe(false)
    expect(tr('Play now')).toBe('Play now')
  })
  it('keeps the spaces around a text',()=>expect(tr(' Play now ')).toBe(' Joacă acum '))
  it.each([[1,'1 joc'],[2,'2 jocuri'],[19,'19 jocuri'],[20,'20 de jocuri'],[0,'0 jocuri'],[101,'101 jocuri'],[120,'120 de jocuri'],['1,200','1,200 de jocuri']])('counts %s',(n,text)=>
    expect(tr(n+' games')).toBe(text))
  it('keeps names and translates the parts that are texts',()=>{
    expect(tr('Talk to Victory')).toBe('Vorbește cu Victory')
    expect(tr('Victory · Score 40')).toBe('Victorie · Scor 40')
    expect(tr('Version 2 of 5')).toBe('Versiunea 2 din 5')
  })
  it('does not leave half a sentence in English',()=>{
    expect(tr('Check the title.')).toBe('Verifică titlul.')
    expect(tr('Check the other field.')).toBe('Check the other field.')
    expect(tr('Check it. Then try again.')).toBe('Check it. Then try again.')
  })
  it('accepts a date with a short month',()=>{
    expect(tr('Talk to 29 ian. 2027')).toBe('Vorbește cu 29 ian. 2027')
    useWords(studio)
    expect(tr('Creator plan until 29 ian. 2027. It will not renew.')).toBe('Plan Creator până la 29 ian. 2027. Nu se mai reînnoiește.')
  })
  it('changes only a complete match in a text that may be personal',()=>{
    expect(known('Play now')).toBe('Joacă acum')
    expect(known('3 games')).toBe('3 games')
  })
})
describe('elements',()=>{
  it('reads joined children as one sentence',()=>expect(html(jsxs('p',{children:[3,' games']}))).toBe('<p>3 jocuri</p>'))
  it('translates each text next to other elements',()=>
    expect(html(jsxs('p',{children:['Victory',jsx('b',{children:'Name'},'b')]}))).toBe('<p>Victorie<b>Nume</b></p>'))
  it('translates labels and hints',()=>
    expect(html(jsx('input',{placeholder:'Name','aria-label':'Victory',value:'Name',readOnly:true}))).toContain('placeholder="Nume" aria-label="Victorie" readOnly="" value="Name"'))
  it('keeps the value of an option',()=>{
    expect(html(jsx('option',{children:'Fast'}))).toBe('<option value="Fast">Rapid</option>')
    expect(html(jsx('option',{value:'f',children:'Fast'}))).toBe('<option value="f">Rapid</option>')
  })
  it('leaves what people wrote',()=>{
    expect(html(jsx('h2',{dir:'auto',children:'Victory'}))).toBe('<h2 dir="auto">Victory</h2>')
    expect(html(jsx('bdi',{children:'Victory'}))).toBe('<bdi>Victory</bdi>')
    expect(html(jsx('p',{translate:'no',title:'Name',children:'Victory'}))).toBe('<p translate="no" title="Name">Victory</p>')
    expect(html(jsx('textarea',{dir:'auto',placeholder:'Name'}))).toContain('placeholder="Nume"')
    expect(html(jsx('code',{children:'Victory'}))).toBe('<code>Victory</code>')
  })
  it('works for fragments and leaves components alone',()=>{
    expect(html(jsx(Fragment,{children:'Victory'}))).toBe('Victorie')
    const Title=({title}:{title:string})=>createElement('i',null,title)
    expect(speak(Title,{title:'Victory'})).toEqual({title:'Victory'})
  })
})
describe('the Romanian lists',()=>{
  const all=Object.entries({...play,...studio} as Words)
  it('has the same names and numbers on both sides',()=>{
    const holes=(text:string)=>(text.match(/\{\*?\}/g)??[]).length
    for(const [key,value] of all)for(const form of value.split('|'))expect(holes(form),key).toBe(holes(key))
  })
  it('uses the comma letters and no key twice',()=>{
    for(const [key,value] of all)expect(/[şţŞŢ]/.test(value),key).toBe(false)
    for(const key of Object.keys(play))expect(key in studio,key).toBe(false)
  })
})
