import {describe,expect,test,vi} from 'vitest'
import {readIdeas,requestsResearch,safeSource} from '../src/studioIdeas'
import {discuss,ideaBody,parseChat,prepareDiscussion} from './openaiChat'
import {prepareCreativeChat} from './creative'
import {citeAnswer,researchFrom,searchBody} from './studioResearch'
import {contextText} from './staging/chat'

const prompt='Vreau să facem un joc gen Mario. Fă un research pe net și fă-mi un stagiu original. Zi-i Gianni.'
const source='https://example.org/level-design'
const sample='Introduce a short jump. [source]'
const tag={type:'url_citation',title:'Getting started',url:source,start_index:sample.indexOf('['),end_index:sample.length}
const usage={input_tokens:400,output_tokens:150,input_tokens_details:{cached_tokens:25}}
const lookup={status:'completed',usage,output:[
  {type:'web_search_call',status:'completed',action:{type:'search'}},
  {type:'message',content:[{type:'output_text',text:sample,annotations:[tag]}]},
]}
const ideas=[{label:'Canalul cu felinare',prompt:'Construiește un joc 2D original cu Gianni, scări și trei salturi între felinare.'}]
function reply(text:string,suggestions=ideas){
  return Response.json({status:'completed',usage,output:[{type:'message',content:[
    {type:'output_text',text:JSON.stringify({reply:text,suggestions})},
  ]}]})
}

describe('Studio inspiration',()=>{
  test('a numbered follow-up retains the chosen mechanics when the full discussion exceeds the history limit',()=>{
    const message={role:'assistant' as const,action:'discuss' as const,text:'Gianni 🪙 '.repeat(90),
      suggestions:['A','B','C'].map(label=>({label,prompt:label.repeat(400)}))}
    for(const query of ['Aleg varianta 2', 'Build option #2','Ideea 2, cu muzică.']){
      const context=contextText(message,1000,query)
      expect(context.length).toBeLessThanOrEqual(1000)
      expect(context).toContain(message.suggestions[1].prompt)
      expect(context).toContain('3. C')
    }
    expect(contextText(message,1000,'2 coins on stage 2')).not.toContain(message.suggestions[1].prompt)
  })
  test('a style reference or a negated search stays conversational',()=>{
    for(const p of [prompt,'Caută pe internet mecanici de platformer','Fă-mi un research online','search the web for ideas','Look up game loops','browse the web','research platform games'])
      expect(requestsResearch(p),p).toBe(true)
    for(const p of ['Joc gen Mario, dă-mi idei.','Un joc despre internet','No web search','Nu căuta pe net','fără research','A space research station','Make a web game about fishing','Do not browse the web'])
      expect(requestsResearch(p),p).toBe(false)
    for(const bad of [{action:'plan',search:true},{action:'build',search:true},{action:'discuss',search:'true'},{action:'discuss',url:source}])
      expect(()=>parseChat({...bad,history:[]},'a',true)).toThrow()
    expect(parseChat({action:'discuss',history:[],search:true},prompt)).toMatchObject({search:true})
  })
  test('rejects embedded credentials, invalid ranges, private links and unsafe suggestion content',()=>{
    for(const url of ['javascript:alert(1)','http://example.org','https://example.org@evil.test','https://127.0.0.1','https://localhost/path','https://0x7f000001/path','https://[::1]/','https://test.internal/'])
      expect(safeSource(url),url).toBeUndefined()
    const metadata={suggestions:[...ideas,...ideas,{label:'Bad',prompt:'click '+source}],
      citations:[{url:source,title:'test',start:0,end:1},{url:'data:a',title:'test',start:4,end:7}]}
    expect(readIdeas(metadata,'See [1]')).toEqual({suggestions:ideas})
    expect(searchBody('Research online for demo@company.com and sk-123456789 at https://example.org/private')).not.toMatch(/demo@|123456789|example.org\/private/)
  })
  test('the web request sees only the new topic. A sourced design and receipts are returned together',async()=>{
    const prepared=prepareDiscussion(prompt,[{role:'user',text:'private-history'}])
    const send=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(lookup)).mockResolvedValueOnce(reply('Începe cu un salt [1].'))
    const record=vi.fn()
    const result=await discuss(prepared,'mock',send,record,1000,prompt)
    expect(send).toHaveBeenCalledTimes(2)
    const bodies=send.mock.calls.map(([,options])=>JSON.parse(String(options?.body)))
    expect(bodies[0]).toMatchObject({store:false,max_tool_calls:1,tool_choice:'required',tools:[{type:'web_search'}]})
    expect(bodies[0].input).not.toContain('private-history')
    expect(bodies[1].input).toContain('private-history')
    expect(bodies[1].input).not.toContain(source)
    expect(bodies[1].tools).toBeUndefined()
    expect(bodies[1].instructions).not.toContain('Gianni')
    expect(result.suggestions).toEqual(ideas)
    const ref=result.citations![0]
    expect(result.reply.slice(ref.start,ref.end)).toBe('[1]')
    expect(ref.url).toBe(source)
    expect(record).toHaveBeenCalledOnce()
    expect(record).toHaveBeenCalledWith({inputTokens:800,outputTokens:300,cachedTokens:50,webSearchCalls:1})
  })
  test('a discussion with no web request runs once and cannot invent cited sources',async()=>{
    const send=vi.fn<typeof fetch>().mockResolvedValueOnce(reply('Idee [1]'))
    const result=await discuss(prepareDiscussion('Idei',[]),'mock',send,vi.fn())
    expect(result.citations).toBeUndefined()
    expect(result.suggestions).toEqual(ideas)
    expect(result.reply).not.toContain('[1]')
    expect(send).toHaveBeenCalledOnce()
    expect(JSON.parse(String(send.mock.calls[0][1]?.body)).tools).toBeUndefined()
  })
  test('without actual search tools, or after incomplete searches, links cannot be invented',()=>{
    expect(researchFrom({...lookup,output:lookup.output.slice(1)}).sources).toEqual([])
    expect(researchFrom({...lookup,status:'incomplete'}).sources).toEqual([])
    const answer=citeAnswer('Gianni likes apples [5].',researchFrom(lookup))
    expect(answer.reply).not.toContain('[5]')
    expect(answer.reply).toContain('Introduce a short jump.')
    expect(answer.citations?.[0].url).toBe(source)
  })
  test('partial billing cannot be mistaken for complete and a provider error cannot retry',async()=>{
    const send=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(lookup)).mockResolvedValueOnce(new Response('Busy',{status:429}))
    const record=vi.fn()
    await expect(discuss(prepareDiscussion(prompt,[]),'mock',send,record,1000,prompt)).rejects.toMatchObject({status:429})
    expect(record).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledTimes(2)
  })
  test('Creative discussion gets design suggestions and its own context. Plan keeps the old schema.',()=>{
    const prepared=prepareCreativeChat('discuss',prompt,undefined,[],'2d')
    const body=JSON.parse(ideaBody(prepared,researchFrom(lookup)))
    expect(JSON.parse(body.input).format).toBe('2d')
    expect(body.text.format.schema.required).toContain('suggestions')
    expect(JSON.parse(prepareCreativeChat('plan',prompt,undefined,[])).text.format.schema.required).toEqual(['reply'])
  })
})
