export const remixLink=(path:string)=>/^\/studio\?remix=([a-z0-9-]{1,64})&release=([1-9][0-9]{0,8})$/.exec(path)
