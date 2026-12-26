import { expect, test } from 'vitest'
import { demo,worlds,type GameConfig } from './catalog'
import { browseProjects, pendingRelease, projectFormat } from './projectBrowse'
import type { ManagedProject, TrashedProject } from './projects'

const defaults={sort:'recent',visibility:'all',format:'all',query:''}
const live={visibility:'unlisted' as const,path:'/play/demo',version:1,number:1,compatibility:'secret'}
function draft(id:string,title:string,updated:number,patch:Partial<ManagedProject>={}):ManagedProject{
  return {id,title,updated,config:demo.config,prompt:'private words',description:'',plays:0,version:1,archivedAt:null,
    token:'private token',live:null,...patch}
}
function trash(id:string,expiresAt:number):TrashedProject{
  return {id,token:'a',title:id,version:1,trashedAt:expiresAt-1000,expiresAt,plays:1}
}
const projects=[draft('a','Pădurea de Gheață 10',100,{version:3,live}),
  draft('b','Pădurea de Gheață 2',50,{config:worlds[1].config,plays:97}),
  draft('c','Sky trail',10,{live:{...live,visibility:'public'},plays:7})]

test('title and format match Romanian text and terms in either order, only visible metadata is indexed',()=>{
  for(const query of ['GHEATA pădurea 10','gheață runner','Runner   10','2D gheaTa 10','padurea-de-gheata 10'])
    expect(browseProjects(projects,{...defaults,query}).map(g=>g.id)).toEqual(['a'])
  for(const query of ['private','secret','demo','!!!','<b>'])
    expect(browseProjects(projects,{...defaults,query})).toEqual([])
})
test('late changes are distinct from both private drafts and current public releases',()=>{
  expect(projects.map(pendingRelease)).toEqual([true,false,false])
  expect(browseProjects(projects,{...defaults,visibility:'pending'})).toEqual([projects[0]])
  expect(browseProjects(projects,{...defaults,visibility:'draft',format:'runner'})).toEqual([])
  expect(browseProjects(projects,{...defaults,visibility:'public',format:'2d'})).toEqual([projects[2]])
  expect(browseProjects(projects,{...defaults,visibility:'unlisted',query:'10'})).toEqual([projects[0]])
})
test('natural sorting is deterministic, expiresAt identifies the most urgent recoveries, input remains unchanged',()=>{
  expect(browseProjects(projects,{...defaults,sort:'title'}).map(g=>g.id)).toEqual(['b','a','c'])
  expect(browseProjects(projects,{...defaults,sort:'plays'}).map(g=>g.id)).toEqual(['b','c','a'])
  expect(projects.map(g=>g.id)).toEqual(['a','b','c'])
  expect(browseProjects([trash('B',4000),trash('A',3700)],{...defaults,sort:'expiring'}).map(g=>g.id)).toEqual(['A','B'])
})
test('broad engine selection preserves specialized projects',()=>{
  const format=(spec:object)=>projectFormat({kind:'world',...spec} as GameConfig).matches
  expect(format({arena:{}})).toEqual(['3d','moba'])
  expect(format({creative:{}})).toEqual(['3d','creative','fps'])
  expect(format({scene3d:{maze:{}}})).toEqual(['3d','fps'])
  expect(format({scene3d:{}})).toEqual(['3d'])
  expect(format({creative:{format:'2d'}})).toEqual(['2d','creative'])
  expect(format({creative:{format:'3d'}})).toEqual(['3d','creative'])
})
