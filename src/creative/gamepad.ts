export function gamepadState(pad:Pick<Gamepad,'axes'|'buttons'>){
  const button=(n:number)=>!!pad.buttons[n]?.pressed
  const axis=(n:number)=>{const a=pad.axes[n]??0;return Math.abs(a)<.2?0:Math.max(-1,Math.min(1,a))}
  const x=Number(button(15))-Number(button(14))||axis(0)
  const y=Number(button(13))-Number(button(12))||axis(1)
  const jump=button(0),fire=button(7)||button(5),use=button(2),reload=button(3)
  const bits=(x<-.35?1:x>.35?2:0)|(y<-.35?4:y>.35?8:0)|(jump||fire?16:0)|(button(1)||use?32:0)|(reload||button(4)?64:0)
  return {x,y,turn:axis(2),look:-axis(3),jump,fire,use,reload,bits,start:button(9)}
}
export function controller(){
  try{
    const pad=navigator.getGamepads?.().find(p=>p?.connected&&p.mapping==='standard')
    if(pad)return gamepadState(pad)
  }catch{/* Some embedded browsers disable the Gamepad API. */}
}
