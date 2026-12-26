import {type Sculpture,dark,shine,gold,sides,ink} from './modelGeometry'

// The basalt guardian carries a separate floating ring of broken teeth.
export function crownmaw(g:Sculpture){
  const violet=shine(0xb063ff,2.4),rock=0x553761
  g.stone(0,17,-4,18,15,18,rock,10)
  for(const d of sides){
    for(const k of sides){
      g.stone(12*d,12,k*13,7,11,7,ink)
      for(let i=-1;i<=1;i++)g.tip([d*12+i*3,4,k*13+3],[d*12+i*3,0,k*13+11],2.4,gold)
    }
    g.stone(d*13,20,9,10,10,10,dark(rock,.25))
    for(let j=0;j<4;j++){
      const z=10-j*7
      g.shaft([d*12,21,z],[d*(23-j),29,z-5],6,3.8,rock)
      g.tip([d*(23-j),29,z-5],[d*(26-j),37-j,z-11],3.8,violet)
    }
    g.shaft([d*8,24,12],[d*19,30,12],5,3.3,gold)
    g.tip([d*19,30,12],[d*15,41,15],3.5,shine(gold))
  }
  g.stone(0,21,13,13,12,12,ink,10)
  g.stone(0,14,20,8,5,9,rock)
  for(const d of sides){
    g.rod([d*3,23,23],[d*9,26,21],1.5,shine(0xffb034,4))
    g.tip([d*6,17,25],[d*7,8,27],2.5,0xffebcf)
  }
  for(let i=0;i<5;i++)g.gem(0,31-i*.5,15-i*7,3,6,4,i===0?shine(gold):violet)
}
export function crown(g:Sculpture){
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,b=(i+1)*Math.PI/8
    g.rod([14*Math.cos(a),0,14*Math.sin(a)],[14*Math.cos(b),0,14*Math.sin(b)],.7,shine(gold))
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4
    g.gem(14*Math.cos(a),0,14*Math.sin(a),2,i%2?3:5,2,shine(i%2?0xf593ff:gold,2))
  }
}
