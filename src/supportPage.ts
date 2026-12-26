export type SupportPage={provider:'ko-fi'|'buymeacoffee';handle:string}
export function supportURL(value:unknown){
  if(!value||typeof value!=='object')return
  const {provider,handle}=value as SupportPage
  if(typeof handle!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/.test(handle))return
  if(provider==='ko-fi')return 'https://ko-fi.com/'+handle
  if(provider==='buymeacoffee')return 'https://www.buymeacoffee.com/'+handle
}
