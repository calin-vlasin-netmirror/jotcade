// A request that came from pointing at the game. The first part is what the
// creator wrote. The second part is what the Studio measured, for the AI only.
export const pinMark='\n\n📍 '
/** What the creator wrote. Price, size and chat look at this part. */
export const saidIn=(request:string)=>request.split(pinMark)[0]
/** The name of the thing that the creator tapped. */
export function pinIn(request:string){
  const at=request.indexOf(pinMark)
  return at<0?undefined:/“([^”]{1,80})”/.exec(request.slice(at))?.[1]
}
