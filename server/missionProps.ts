// These are ordinary editable Jot model recipes. Coordinates are in sixteenths.
const shapes={
  archive:[
    '1 0 1 4 10 15 #393A36','12 0 1 15 10 15 #393A36','0 10 0 16 12 16 #62472F',
    '2 12 2 12 13 14 #BE8131','3 13 3 11 14 13 #FFF2C8','4 14 6 9 15 7 #974D34',
    '13 12 2 15 16 4 tint glow','0 8 14 16 10 16 tint glow',
  ],
  gun:[
    '1 7 6 14 11 10 #33414E','0 4 5 4 10 11 #825032','4 3 7 6 8 9 #503C2D',
    '8 1 6 10 8 10 #222B35','12 8 7 16 10 9 #758592','7 11 7 9 13 9 tint glow',
  ],
  kit:[
    '1 1 2 15 12 14 #ECEADE','5 12 5 11 15 11 #576069',
    '3 5 1 13 8 15 tint glow','6 2 1 10 11 15 tint glow',
  ],
  supply:[
    '0 1 2 16 11 14 #475942','0 10 1 16 12 15 #263A32',
    ...[3,7,11].map(x=>`${x} 3 0 ${x+2} 9 16 tint glow`),
  ],
  // Historical enemy banners only in explicitly requested WWII missions.
  banner:[
    '0 0 0 16 16 4 tint','2 2 4 14 14 5 #F3E4CE',
    '3 7 5 13 9 6 #151A1C','7 3 5 9 13 6 #151A1C',
    '8 11 5 13 13 6 #151A1C','11 3 5 13 8 6 #151A1C',
    '3 3 5 8 5 6 #151A1C','3 8 5 5 13 6 #151A1C',
  ],
}
export function missionProp(id:string,kind:keyof typeof shapes){
  return shapes[kind].map(box=>'// @model '+id+' box '+box)
}
