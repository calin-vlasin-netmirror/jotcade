import type {BuildRecord} from './jobs'

export type NoticeState={job?:BuildRecord;active:boolean}
export const activeBuild=(job:BuildRecord)=>job.status==='running'||job.status==='ready'||job.status==='stopped'

// Session handles belong to one conversation. The account's last handle can
// indicate work in My builds, but cannot identify an untitled conversation.
export function noticeHandles(owner:string,thread:string,projectId?:string){
  const user=encodeURIComponent(owner)
  const key='jotcade.background.v1.'+user+'.'+thread
  const lastKey='jotcade.developer.v1.'+user
  function save(id:string,submitted=false){
    try{sessionStorage.setItem(key,id)}catch{/* Optional tab recovery. */}
    if(submitted)try{localStorage.setItem(lastKey,id)}catch{/* Optional cross-tab indicator. */}
  }
  async function restore(read:(id:string)=>Promise<BuildRecord>,serverJobId?:string):Promise<NoticeState|undefined>{
    let scoped:string|null=null,last:string|null=null
    try{scoped=sessionStorage.getItem(key)}catch{/* Storage can be disabled. */}
    if(!scoped)try{last=localStorage.getItem(lastKey)}catch{/* Optional. */}
    const id=(scoped!==''&&serverJobId)||scoped||last
    if(!id)return
    const build=await read(id)
    if(build.id!==id||build.status==='cancelled'||projectId&&build.projectId!==projectId)return
    // An empty session value explicitly dismissed this notice. It must
    // survive a reload without erasing a running job in another tab.
    const attach=!!scoped||scoped===null&&(!!projectId||!!serverJobId)
    return {job:attach?build:undefined,active:activeBuild(build)}
  }
  return {key,save,restore}
}
