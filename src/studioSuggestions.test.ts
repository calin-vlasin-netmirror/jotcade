import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StudioReply } from './StudioReply'
import { appendSuggestion, researchRecommendation, turnBody, type Message } from './studioChat'

const request='Fă un research pe net și propune un joc original cu Gianni.'
const text='Pornește cu o săritură simplă [1]. Adaugă o rută secretă [2].'
const citation=(marker:string,url:string,title:string)=>({
  start:text.indexOf(marker),end:text.indexOf(marker)+marker.length,title,url,
})
const suggestions=[
  {label:'Acoperișuri',prompt:'Creează un joc 2D cu Gianni pe acoperișuri și o rută secretă.'},
  {label:'Pădure',prompt:'Creează o aventură în pădure cu Gianni.'},
]
const citations=[
  citation('[1]','https://example.org/platformers','Learning platforms'),
  citation('[2]','https://example.org/secrets','Hidden routes'),
]
const user:Message={role:'user',text:request,action:'discuss'}
const reply:Message={role:'assistant',text,action:'discuss',citations,suggestions}
const balance={enabled:true,remaining:1,personalRemaining:1}
const result={messages:[user,reply],balance,cursor:2}
const render=(message:Message)=>renderToStaticMarkup(
  createElement(StudioReply,{message,onChoose:()=>{},disabled:false}),
)

describe('Studio research and suggestions',()=>{
  it('keeps citations next to the supported claims and shows editable suggestions and source titles',()=>{
    const html=render({...reply,citations:citations.toReversed()})
    expect(html).toMatch(/simplă <a [^>]*href="https:\/\/example.org\/platformers"[^>]*>\[1\]<\/a>\./)
    expect(html).toMatch(/secretă <a [^>]*href="https:\/\/example.org\/secrets"[^>]*>\[2\]<\/a>\./)
    expect(html).toContain('target="_blank" rel="noopener noreferrer"')
    expect(html).toContain('Sources (2)')
    expect(html).toContain('Hidden routes')
    expect(html).toContain('Acoperișuri')
    expect(html).toContain('Pădure')
  })

  it('never turns raw text or invalid source metadata into links or executable markup',()=>{
    const unsafe=render({...reply,text:text+'<a href="https://example.org">test</a>',
      citations:[{...citations[0],url:'javascript:alert(1)'},{...citations[1],start:0}]})
    expect(unsafe).not.toContain('<a ')
    expect(unsafe).not.toContain('<details')
    expect(unsafe).toContain('&lt;a href=')
    expect(render({role:'assistant',text:'Existing reply',action:'discuss'})).toBe('<p dir="auto">Existing reply</p>')
  })

  it('preserves drafts, avoids duplicate clicks and refuses to clip text over budget',()=>{
    expect(appendSuggestion('','Idea',500)).toBe('Idea')
    expect(appendSuggestion('Draft','Idea',500)).toBe('Draft\nIdea')
    expect(appendSuggestion('Draft\n','Idea',500)).toBe('Draft\nIdea')
    expect(appendSuggestion('Draft\nIdea','Idea',500)).toBe('Draft\nIdea')
    expect(appendSuggestion('x'.repeat(496),'Idea',500)).toBeUndefined()
    expect(appendSuggestion('x'.repeat(495),'Idea',500)).toHaveLength(500)
  })

  it('limits search to a discussion and honors both explicit choices',()=>{
    for (const enabled of [true,false]) {
      expect(turnBody('t',0,'discuss',request,undefined,'auto','auto',enabled).chat.search).toBe(enabled)
      for (const action of ['build','plan'] as const)
        expect(turnBody('t',2,action,request,undefined,'creative','2d',enabled).chat).not.toHaveProperty('search')
    }
    expect(turnBody('t',0,'discuss',request).chat).not.toHaveProperty('search')
  })

  it('only continues an explicit combined action with a cited suggestion from that exact turn and version',()=>{
    expect(researchRecommendation(result,request)).toBe(suggestions[0].prompt)
    expect(researchRecommendation({...result,messages:result.messages.map(m=>({...m,version:3}))},request,3))
      .toBe(suggestions[0].prompt)
    expect(researchRecommendation(result,'Another request')).toBeUndefined()
    expect(researchRecommendation(result,request,2)).toBeUndefined()
    for (const change of [{suggestions:[]},{citations:[]},{citations:[{...citations[0],url:'http://example.org'}]},
      {action:'build' as const},{role:'user' as const}])
      expect(researchRecommendation({...result,messages:[user,{...reply,...change}]},request)).toBeUndefined()
    for (const change of [{enabled:false},{remaining:0},{personalRemaining:0}])
      expect(researchRecommendation({...result,balance:{...balance,...change}},request)).toBeUndefined()
    expect(researchRecommendation({...result,cursor:200},request)).toBeUndefined()
    expect(researchRecommendation({...result,cursor:202,balance:{...balance,unlimited:true}},request)).toBe(suggestions[0].prompt)
  })
})
