import type {Wardrobe} from './modelHeroes'
import {dark,gold,ink,sides,shine,silver,tint,white,type Ink,type Sculpture,type V} from './modelGeometry'

// All ornaments are baked into the same skin in bind space. The narrow
// trim follows its parent garment, including folds on the two back panels.
export function streamer(g:Sculpture,c:Wardrobe,s:number){
  const long=c.caster?13:c.heavy?10:c.build==='assassin'?5.5:9
  const edge=s*3.44,end=edge+s*(c.heavy?2.57:1.86)
  const bottom=-6-long
  g.finishAs('cloth')
  g.skin([[end+s*.7,bottom,-9,.08,.12],[end,bottom+1.66,-8.71,1.81,.35],
    [edge+s*.5,-6-long*.51,-7.32,1.45,.45],[edge,-6,-5.52,1.91,.58],
    [edge*.75,-3.7,-4.45,1.54,.51]],tint(c.mail,c.accent,.24),8)
  g.finishAs()
  for(const d of sides){
    const bend:V=[edge+s*.5+d*1.28,-6-long*.51,-7.6]
    g.rod([edge+d*1.66,-6,-5.91],bend,.16,c.trim,4)
    g.shaft(bend,[end+s*.7,bottom,-9.1],.16,.1,c.trim,4)
  }
  g.gem(end,bottom+2.39,-9,.87,1.93,.31,c.trim,4)
  g.gem(end,bottom+2.39,-9.21,.41,1.16,.19,c.ice,4)
}

export function waist(g:Sculpture,c:Wardrobe){
  const {heavy,trim,accent,mail,ice}=c
  const w=heavy?5.27:3.97
  const tech=c.style==='scifi'||c.style==='cyberpunk'
  for(const s of sides){
    const hip=s*w
    if(c.hero.design?.cape!==false)insignia(g,c,s)
    // A caster wears long panels, which make a skirt around the legs. The
    // others have overlapping tassets with a beveled lower rim and fastening
    // pins: three on a warden, two on a ranger and one on an assassin.
    if(c.caster){
      const silk=tint(mail,accent,.3)
      g.finishAs('cloth')
      for(const [z,low] of [[2.1,3.4],[-1.9,2.5]] as const){
        g.skin([[hip+s*1.75,low,z*1.28,1.52,1.62],[hip+s*1.05,low+4.6,z*1.1,1.7,1.72],[hip+s*.1,13.3,z*.8,1.32,1.46]],silk,8)
        g.skin([[hip+s*1.8,low-.36,z*1.3,1.6,1.7],[hip+s*1.7,low+.4,z*1.26,1.58,1.68]],trim,8)
      }
      g.finishAs()
      g.shaft([hip+s*.7,12.6,3.3],[hip+s*1.9,3.9,4.5],.2,.3,trim,5)
      g.gem(hip+s*1.86,3.7,4.6,.62,1.1,.4,ice,4)
    }
    g.finishAs(heavy?'steel':'leather')
    for(let i=c.caster?3:heavy?0:c.build==='assassin'?2:1;i<3;i++){
      const x=hip+s*(.86-i*.31),y=8.5+i*1.68
      g.skin([[x+s*.38,y,2.23,1.42,1.45],[x,y+.5,2.25,1.84,1.74],
        [x-s*.47,y+2.14,1.86,1.54,1.49]],tint(mail,accent,.04+.045*i),7)
      g.shaft([x-s*.94,y+.44,3.51],[x+s*1.17,y+.68,3.26],.17,.22,i?trim:ice,4)
    }
    g.finishAs()
    g.rod([.8*s,14,4.45],[hip,14.12,3.07],.42,trim,6)
    for(let i=0;i<3;i++)g.gem(s*(1.27+i*.95),14.13,4.61-i*.33,.26,.29,.21,gold,4)
    // Gilded chevrons point at the objective-colored shard on the breastplate.
    const edge:V=[s*3.43,20.72,4.08]
    g.rod([0,16.24,4.62],edge,.34,trim)
    g.shaft(edge,[s*(w+.4),21.66,2.98],.43,.2,trim)
    if(tech)g.rod([s*.96,16.42,4.63],[s*3.61,19.72,4.41],.16,ice)
    else for(let i=0;i<3;i++)g.tip([s*(.62+i*.62),16.77+i*.75,4.62],[s*(2.78+i*.68),18.1+i*.94,4.02],.42,trim)
  }
  g.gem(0,14.1,4.39,1.15,1.13,.49,ink,4)
  g.gem(0,14.1,4.71,.76,.89,.37,ice,4)
  g.tip([0,13.42,4.93],[0,7.88,4.94],.57,trim,4)
  // A shoulder mantle built from overlapping locks rather than a solid ring.
  if(['druid','berserker','archer'].includes(c.form)){
    g.finishAs('cloth')
    const fur=c.form==='berserker'?0xbd653c:white
    for(let i=0;i<30;i++){
      const a=i*Math.PI/15,x=Math.sin(a),z=Math.cos(a)
      if(z>.67)continue
      const height=1+Math.sin(a*7)*.41
      g.skin([[x*7.29,20.84-height,z*4.98,.09,.13],[x*6.29,22.6,z*3.89,1.02,1.18],
        [x*4.55,23.91+height*.38,z*3.36,.42,.45]],tint(fur,c.mail,.04+.15*Math.cos(a*13)**2),5)
    }
  }
  g.finishAs()
}

export function gauntlet(g:Sculpture,c:Wardrobe,s:number){
  const glove=c.armor==='plate'?c.trim:tint(c.mail,c.trim,.13)
  // The thumb is fixed to the wrist. Four bent fingers share one knuckle joint.
  g.finishAs(c.heavy?'steel':'leather')
  for(let i=0;i<4;i++){
    const y=-4.6-i*.69,z=6.11-(i===3?.32:0)
    const bend:V=[s*1.5,y,z+.69]
    g.shaft([s*2.38,y,z-.54],bend,.47,.37,glove,6)
    g.shaft(bend,[s*.15,y-.15,z+.54],.39,.29,glove,6)
    g.rod([s*1.39,y,z+.71],[s*1.08,y,z+.74],.32,i===1?c.accent:c.trim,5)
  }
  g.finishAs()
}

export function greaves(g:Sculpture,c:Wardrobe){
  const w=c.heavy?2.72:2.14
  g.finishAs(c.heavy?'steel':'mail')
  g.skin([[0,-10.74,1.98,w*.39,.53],[0,-8.85,2.28,w*.7,.77],
    [0,-6.86,2.69,w*.87,.89],[0,-5.27,2.25,w*.6,.61]],tint(c.mail,c.trim,.14),8)
  g.finishAs()
  for(const s of sides)g.shaft([s*w*.6,-6.46,3.16],[s*.61,-10.51,2.49],.26,.16,c.trim,5)
  g.gem(0,-6.44,3.21,w*.61,1.34,.59,c.trim,4)
  g.gem(0,-6.44,3.61,w*.39,.91,.31,c.accent,4)
}

export function wingtip(g:Sculpture,c:Wardrobe,s:number){
  for(let i=0;i<4;i++){
    const elbow:V=[s*(15+i*.89),8.3-i*.43,-8.83-i*.37]
    const tip:V=[s*(20.72+i*1.27),12-i*3.21,-11-i*.63]
    g.shaft([s*12.5,8.8,-6.68],elbow,.75,.94,c.mail)
    g.tip(elbow,tip,1.08,tint(c.accent,c.trim,i*.18))
  }
}
export function tail(g:Sculpture,c:Wardrobe){
  const joint:V=[0,6,-13]
  g.shaft([0,12,-3],joint,3.01,1.56,c.mail,10)
  g.tip(joint,[0,8,-20],1.58,c.accent,8)
  for(let i=0;i<6;i++){
    const y=13-i*.82,z=-4-i*1.66
    g.tip([0,y,z],[0,y+2.47-i*.15,z-2.16],1.49-i*.11,c.trim)
  }
  for(const s of sides)g.tip([0,6.81,-16],[s*2.11,8.66,-20.14],1.12,c.ice)
}

export function hairLocks(g:Sculpture,c:Wardrobe,hair:Ink){
  const beard=c.form==='berserker'||c.form==='oracle'
  const braids=c.form==='archer'||c.form==='druid'||c.form==='sorcerer'
  g.finishAs('cloth')
  for(const s of sides){
    if(beard)for(let i=0;i<6;i++){
      const x=s*(.29+i*.59),y=17.81+i*.87,z=5.02-i*.31
      const lock=tint(hair,white,.012+.12*(i%3)/3)
      g.skin([[x*1.37,y,z+1.41,.07,.1],[x*1.12,y+3,z+1.04,.81,.88],
        [x,25.14,z-.6,.78,.83]],lock,6)
      if(i===1||i===4)g.ring(x*1.09,y+2.64,z+1.07,.89,.62,c.trim,6)
    }
    if(braids){
      for(let i=0;i<4;i++){
        const x=s*(3.64+i*.52),y=18.21+i*.84,z=4.05-i*.81
        g.skin([[x*.94,y,z,.12,.17],[x*1.06,23.42,z-.23,.62,.56],
          [x*.93,26.28,z-.16,.78,.74],[x*.78,30.11,z-1.41,.92,.81]],tint(hair,c.accent,i*.064),6)
      }
      g.ring(s*4.21,22.74,3.72,1.03,.61,c.trim,7)
      g.gem(s*4.21,21.71,3.92,.43,.73,.44,shine(c.accent))
    }
  }
  g.finishAs()
}

export function shieldOrnament(g:Sculpture,c:Wardrobe,x:number){
  const y=-4.5
  for(let i=0;i<8;i++){
    const t=Math.PI*i/4,dx=Math.cos(t),dy=Math.sin(t)
    g.shaft([x+dx*1.61,y+dy*2.1,8.98],[x+dx*4.98,y+dy*4.98,8.53],.49,.17,c.trim,5)
    g.gem(x+dx*5.98,y+dy*5.98,7.57,.39,.39,.41,silver,5)
  }
  g.arc(x,y,8.67,4.56,.19,c.trim,0,2*Math.PI,16)
  g.gem(x,y,9.83,1.71,2.61,.82,ink,4)
  g.gem(x,y,10.36,.87,1.66,.62,c.ice,4)
}

// Each role gets a back-facing silhouette as well as a front-facing weapon.
function insignia(g:Sculpture,c:Wardrobe,s:number){
  const {accent,trim,mail}=c
  if(c.form==='dragon'||c.form==='automaton')return
  if(c.caster){
    const radiant=c.form==='oracle'||c.form==='priest'
    const r=radiant?7.6:6.48
    g.arc(0,26.8,-4.33,r,.27,trim,s<0?.78*Math.PI:.02*Math.PI,s<0?.98*Math.PI:.22*Math.PI,7)
    for(let i=0;i<3;i++){
      const v:V=[s*(r+.93*i),27-i*1.58,-4.44]
      g.shaft(v,[v[0]+s*(radiant?3.15:2.42),v[1]+4.13-i*.81,-5.41],.87,.16,trim)
    }
    g.gem(s*r,27,-4.33,.7,1.09,.73,shine(accent,1.4))
  }else if(c.heavy){
    for(let i=0;i<3;i++){
      const y=19.88-i*1.89
      g.shaft([s*.59,y-1.4,-5.39-i*.33],[s*(7.48-i),y+.88,-4.4-i*.44],.31,.74,trim,6)
    }
    g.gem(s*5.54,21.38,-4.92,1.04,1.61,1.02,shine(accent))
  }else if(c.build==='assassin'){
    const x=s*4.47
    g.shaft([-x,12,-5.84],[x,20,-5.64],.49,.76,mail,6)
    g.rod([x,20,-5.64],[x*1.63,22.63,-5.57],.49,trim)
    g.rod([x*1.31,18.64,-5.64],[x*.68,21.43,-5.64],.32,trim)
    g.gem(x*1.63,22.63,-5.57,.81,.82,.82,accent)
  }else if(c.form==='archer'){
    for(let i=0;i<3;i++){
      const root:V=[s*(4.72+i*.56),21.86-i*.25,-2.17]
      g.shaft(root,[s*(9.37+i*1.47),28.61-i*1.88,-6.24],1.11,.13,tint(white,accent,.08+i*.22),7)
      g.shaft(root,[s*(8.2+i*1.39),27.28-i*1.62,-5.66],.37,.09,trim)
    }
  }else{
    g.rod([s*3.6,13.61,-5.69],[s*4.86,19.85,-4.36],1.64,tint(mail,0xba6e35,.54),8)
    g.rod([s*4.86,19.85,-4.36],[s*5.06,21.23,-4.08],1.45,trim,8)
    g.gem(s*4.79,19.74,-5.82,.97,.92,.59,c.ice)
  }
}
