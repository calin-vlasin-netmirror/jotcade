import {expect,test} from 'vitest'
import {fitAnswer,shorten} from './fitAnswer'

const object=(properties:Record<string,object>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)})
const name={type:'string',pattern:'^[^<>\\r\\n]{1,20}$'}
const level={type:'integer',minimum:1,maximum:9}

test('texts, numbers and lists return to their limits',()=>{
  const schema=object({name,level,speed:{anyOf:[{type:'number',minimum:.5,maximum:2.5},{type:'null'}]},tags:{type:'array',items:name,maxItems:2}})
  expect(fitAnswer(schema,{name:'The very long name\nof a <hero>',level:12.4,speed:7,tags:['a','b','c']}))
    .toEqual({name:'The very long name',level:9,speed:2.5,tags:['a','b']})
  const fine={name:'Short',level:3,speed:null,tags:[]}
  expect(fitAnswer(schema,fine)).toEqual(fine)
})

test('ids, colors, unknown fields and references are left for the caller to judge',()=>{
  const schema=object({id:{type:'string',pattern:'^[a-z][a-z0-9_-]{0,5}$'},color:{type:'string',pattern:'^#[0-9a-f]{6}$'},source:level,
    kind:{type:'string',enum:['a','b']},steps:{type:'array',items:object({title:name}),maxItems:1}})
  const answer={id:'much-too-long',color:'blue',source:40,kind:'c',extra:1,steps:[{title:'One'},{title:'A second title that is long'}]}
  expect(fitAnswer(schema,answer,{whole:['steps'],ranges:false}))
    .toEqual({...answer,steps:[{title:'One'},{title:'A second title that'}]})
})

test('each choice in a union uses its own limits',()=>{
  const option=(effect:string,maximum:number)=>object({effect:{type:'string',enum:[effect]},minimum:{type:'integer',minimum:0,maximum}})
  const schema={type:'array',items:{anyOf:[option('stage',15),option('score',9999)]}}
  expect(fitAnswer(schema,[{effect:'stage',minimum:99},{effect:'score',minimum:99}])).toEqual([{effect:'stage',minimum:15},{effect:'score',minimum:99}])
  expect(fitAnswer(schema,[{effect:'other',minimum:99}])).toEqual([{effect:'other',minimum:99}])
})

test('a cut prefers the end of a sentence, then of a word',()=>{
  expect(shorten('Move and jump. Collect every star before dawn.',20)).toBe('Move and jump.')
  expect(shorten('Move, jump and collect',13)).toBe('Move, jump')
  expect(shorten('Go. Collect every star before dawn',30)).toBe('Go. Collect every star before')
  expect(shorten('x'.repeat(50),20)).toBe('x'.repeat(20))
  expect(shorten('Exact',5)).toBe('Exact')
})
