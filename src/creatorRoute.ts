// Pages that a creator returns to after signing in with Google. The browser
// asks for one and the server checks it again, so nothing else gets through.
export const creatorRoute=(path:string)=>new RegExp('^/(?:'+[
  'campaigns/(?:mine|[a-f0-9-]{36}|new(?:[?](?:(?:kit|format)=[a-z]{1,16}|licence=[a-f0-9-]{36}))?)',
  'studio(?:/new|[?]kit=1)',
  'my-games[?](?:product=[a-f0-9-]{36}|sell=1)',
].join('|')+')$').test(path)
