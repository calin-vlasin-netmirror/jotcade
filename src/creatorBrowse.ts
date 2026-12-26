// Only public handles enter the API path. Reject duplicate parameters and
// fragments masquerading as a second endpoint, even if URL-encoded.
export function creatorHandle(value:unknown):value is string{
  return typeof value==='string'&&/^[a-z0-9_]{3,24}$/.test(value)
}

export function creatorQuery(search:string){
  const values=new URLSearchParams(search).getAll('creator')
  const handle=values.length===1?values[0].toLowerCase():''
  return creatorHandle(handle)?handle:''
}

const root='/api/explore'
export function catalogPath(search:string){
  const owner=creatorQuery(search)
  return owner?root+'/'+owner:root
}

export function collectionOwner(path:string){
  const handle=path.startsWith(root+'/')?path.slice(root.length+1):''
  return creatorHandle(handle)?handle:''
}
