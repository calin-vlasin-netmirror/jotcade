import type { Shape, WorldSpec } from './rules'

function body(id:string, shape:Shape, color:string, x:number, y:number, w:number, h:number,
  start=true, vx=0, vy=0):WorldSpec['objects'][number] {
  return { id,shape,color,x,y,w,h,start,vx,vy }
}

// The pilots, obstacles and projectiles are all ordinary world objects.
// No sample-specific behavior is built into the player.
export const spaceSample:WorldSpec = {
  kind:'world', schema:1, title:'Pulse Patrol', theme:'space', background:'#100D32',
  description:'Break through the drone patrol and protect the orbital relay.',
  instructions:'Move left and right. Hold Action to fire. Destroy 12 drones before three get through.',
  variables:['lives=3'],
  objects:[
    body('ship','ship','#58F6EF',400,428,60,56),
    body('drone','drone','#FF6588',400,113,58,42,true,0,2),
    body('laser','bolt','#BFFE40',0,0,10,30,false),
    body('spark','star','#FFE77D',0,0,13,13,false),
    body('left','drone','#AA86FF',157,82,52,38,true,2,1),
    body('right','drone','#AA86FF',643,82,52,38,true,-2,1),
  ],
  rules:[
    'ship => add x (right-left)*8; clamp',
    'ship if action && tick%5==1 => spawn laser x,y-30,0,-14',
    'laser if y<-16 => destroy',
    'ship if tick%22==0 => spawn drone 400+((tick/22)%5-2)*125,-20,0,2',
    'laser touch drone => add score 1; spawn spark x,y,-3,-3; spawn spark x,y,3,-3; destroy other; destroy',
    'laser touch left => add score 1; spawn spark x,y,-3,-3; spawn spark x,y,3,-3; destroy other; destroy',
    'laser touch right => add score 1; spawn spark x,y,-3,-3; spawn spark x,y,3,-3; destroy other; destroy',
    'spark if age>=12 => destroy',
    'drone if y>455 => add lives -1; destroy',
    'left if y>455 => add lives -1; destroy',
    'right if y>455 => add lives -1; destroy',
    'ship if lives<=0 => lose',
    'ship if score>=12 => win',
  ],
}

export const puzzleSample:WorldSpec = {
  kind:'world', schema:1, title:'Petal Post', theme:'garden', background:'#12333E',
  description:'Deliver both glowing parcels to the flowers in a moonlit garden.',
  instructions:'Tap a direction to push a parcel one tile. Put a parcel on each flower. Press Action to reset the garden.',
  variables:['dx=0','dy=0','blocked=0'],
  objects:[
    body('flower','flower','#FF8CBA',640,160,60,60),
    body('wall','bar','#518BB8',400,240,64,64),
    body('parcel','box','#FFBE47',480,160,56,56),
    body('player','hero','#ADFB62',320,160,52,52),
  ],
  rules:[
    'player if tick==1 => spawn flower 160,320,0,0; spawn parcel 320,320,0,0; spawn wall 240,240,0,0; spawn wall 560,240,0,0; spawn wall 400,80,0,0; spawn wall 400,400,0,0',
    'player if pressAction => set x 320; set y 160',
    'parcel if tick==2 && y==320 => set a 1',
    'parcel if pressAction => set x 480-160*(a==1); set y 160+160*(a==1)',
    'player => set dx (pressRight-pressLeft)*80; set dy (pressDown-pressUp)*80*(dx==0); set blocked 0; set score 0',
    'player => add x dx; add y dy',
    'player if x<160 || x>640 || y<80 || y>400 => set blocked 1',
    'player touch wall => set blocked 1',
    'parcel => set b 0',
    'player touch parcel => add other.x dx; add other.y dy; set other.b 1',
    'parcel if x<160 || x>640 || y<80 || y>400 => set blocked 1',
    'parcel touch wall => set blocked 1',
    'parcel touch parcel => set blocked 1',
    'parcel if blocked && b => add x -dx; add y -dy',
    'player if blocked => add x -dx; add y -dy',
    'parcel touch flower => add score 1',
    'player if score==2 => win',
  ],
}
