import {turn} from '../../game3d/sculpt'
import {H,W,glow,oval,rays,ridge,shape,stars,wash,wave,wrap,type Brush,type Rng,type Scene} from './panoramaBrush'

// Painted once for the 3D panorama. The flat backdrop is a cut from its middle.

function cumulus(c:Brush,x:number,y:number,s:number,r:Rng,light:string,shade:string){
  const puffs=Array.from({length:9},(_,i)=>({x:x+(i-4)*s*.3+(r()-.5)*s*.2,y:y-(1-((i-4)/5)**2)*s*(.28+r()*.24),q:s*(.2+r()*.13)}))
  for(const p of puffs)oval(c,shade,p.x,p.y+s*.09,p.q*1.12,p.q)
  for(const p of puffs)oval(c,light,p.x-s*.03,p.y-s*.02,p.q,p.q*.92)
  c.fillStyle=shade
  c.beginPath();c.roundRect(x-s*1.35,y+s*.02,s*2.7,s*.18,s*.09);c.fill()
}
function roundTree(c:Brush,x:number,y:number,h:number,r:Rng,dark:string,mid:string,light:string){
  shape(c,'#5b4335',x-h*.05,y+2,x-h*.03,y-h*.5,x+h*.03,y-h*.5,x+h*.05,y+2)
  for(const [ink,dx,dy,k] of [[dark,0,0,1],[mid,-.05,-.05,.86],[light,-.11,-.13,.5]] as const)
    for(let i=0;i<6;i++){
      const a=i*turn/6+.4
      oval(c,ink,x+(dx+Math.cos(a)*.17*k)*h,y-h*.66+(dy+Math.sin(a)*.14*k)*h,h*.17*k*(1+r()*.12))
    }
}

export function meadow(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,430,'#2f8fdc','#62b9f0','#a9e0f7','#f3f6dd')
    c.fillRect(0,0,W,H)
    glow(c,1120,120,330,'#fff6c9b8')
    oval(c,'#fffbe6',1120,120,34)
    for(let i=0;i<15;i++){
      const base=r()*W,y=70+r()*210,s=38+r()*78
      wrap(scene,base,190,(x,r)=>cumulus(c,x,y,s,r,'#ffffff','#cfe4f4'))
    }
    for(let i=0;i<4;i++){
      const line=(x:number)=>352+i*30+wave(x,3+i,i*1.7)*(26-i*3)+wave(x,7+i,i)*9
      ridge(c,wash(c,320+i*28,470+i*20,['#8fc3dd','#86c49a','#74bd70','#5fb055'][i],['#b9dcd8','#a6d493','#8fcb6b','#79bf57'][i]),line)
      if(i>0)for(let n=0;n<42;n++){
        const x=r()*W,h=7+i*4+r()*7
        roundTree(c,x,line(x)+2,h,r,['','#4d9674','#3f8c50','#357c3c'][i],['','#5aa67a','#4e9d57','#439046'][i],['','#7cc08e','#74b965','#69ae55'][i])
      }
    }
    // A river that catches the sky.
    c.fillStyle='#bfeafa'
    c.beginPath();c.moveTo(1010,448);c.bezierCurveTo(900,470,1080,500,930,560);c.lineTo(1130,560);c.bezierCurveTo(1180,505,990,480,1026,448);c.fill()
  }else{
    const line=(x:number)=>492+wave(x,2,1)*22+wave(x,5,2)*9
    ridge(c,wash(c,470,H,'#69b848','#3b8a3f','#1f5f3a'),line)
    for(let i=0;i<13;i++)wrap(scene,i*W/13+r()*70,150,(x,r)=>{
      const h=88+r()*105
      roundTree(c,x,line(x)+8,h,r,'#1f6b41','#2f8748','#64b453')
    })
    for(let i=0;i<30;i++){
      const base=r()*W
      wrap(scene,base,60,(x,r)=>{for(let k=0;k<5;k++)oval(c,k%2?'#2c7a42':'#3c914a',x+(k-2)*13,line(x)+12-r()*8,14+r()*7,11)})
    }
    for(let i=0;i<340;i++){
      const x=r()*W,y=line(x)+12+r()*120,s=1.5+(y-480)*.018
      if(i%3){shape(c,i%2?'#8ad65c':'#2f7d3f',x-s*.7,y,x+s*(r()-.5)*4,y-s*6,x+s*.7,y);continue}
      const ink=['#ffffff','#ffd84d','#ff8fa8','#b48cf2'][Math.floor(r()*4)]
      for(let k=0;k<5;k++)oval(c,ink,x+Math.cos(k*1.257)*s*1.5,y+Math.sin(k*1.257)*s*1.5,s)
      oval(c,'#ffb52e',x,y,s*.8)
    }
  }
}

export function tundra(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,430,'#3f6fb5','#7fb0df','#c6def0','#ffe9dc')
    c.fillRect(0,0,W,H)
    glow(c,760,250,320,'#fff0d6b0')
    oval(c,'#fffaf0',760,232,26)
    for(let i=0;i<9;i++)wrap(scene,r()*W,220,(x,r)=>cumulus(c,x,90+r()*120,42+r()*48,r,'#f7fbff','#c9daee'))
    for(let i=0;i<3;i++){
      const count=[9,8,7][i],foot=430+i*26
      for(let n=0;n<count;n++)wrap(scene,(n+r()*.7)*W/count,260,(x,r)=>{
        const h=130+r()*120-i*22,w=h*(.75+r()*.25)
        shape(c,['#a9c3e2','#87a9d3','#6689bd'][i],x-w,foot,x-w*.32,foot-h*.62,x,foot-h,x+w*.38,foot-h*.55,x+w,foot)
        shape(c,['#93b0d4','#6f93c2','#5073aa'][i],x,foot-h,x+w*.38,foot-h*.55,x+w,foot,x+w*.2,foot,x-w*.05,foot-h*.5)
        shape(c,'#ffffff',x-w*.32,foot-h*.62,x,foot-h,x+w*.38,foot-h*.55,x+w*.2,foot-h*.5,x+w*.1,foot-h*.62,x-w*.02,foot-h*.46,x-w*.13,foot-h*.63,x-w*.22,foot-h*.5)
        shape(c,'#dbe9f8',x,foot-h,x+w*.38,foot-h*.55,x+w*.2,foot-h*.5,x+w*.1,foot-h*.62,x+w*.03,foot-h*.6)
      })
    }
    c.fillStyle=wash(c,440,H,'#d9ecfa','#a5cbe9','#7aa6d3')
    c.fillRect(0,470,W,H)
    for(let i=0;i<120;i++){c.fillStyle=i%2?'#ffffffa8':'#6f9fd052';c.fillRect(r()*W,474+r()*90,10+r()*80,1+r()*2)}
  }else{
    const line=(x:number)=>498+wave(x,3,2)*20+wave(x,7)*6
    ridge(c,wash(c,470,H,'#ffffff','#d5e7f8','#93b5dc'),line)
    for(let i=0;i<44;i++)wrap(scene,r()*W,80,(x,r)=>{
      const y=line(x)+8,h=58+r()**2*135
      shape(c,'#53402f',x-h*.03,y+3,x-h*.03,y-h*.2,x+h*.03,y-h*.2,x+h*.03,y+3)
      for(let j=0;j<5;j++){
        const v=y-h*.1-j*h*.17,b=h*(.29-j*.046)
        shape(c,'#1f5260',x-b,v,x,v-h*.27,x+b,v,x,v+h*.045)
        shape(c,'#f4faff',x-b*.92,v-h*.012,x,v-h*.27,x+b*.3,v-h*.13,x+b*.05,v-h*.1,x-b*.2,v-h*.035,x-b*.45,v-h*.06)
      }
    })
    for(let i=0;i<22;i++)wrap(scene,r()*W,90,(x,r)=>{
      const y=line(x)+26+r()*60,s=14+r()*26
      shape(c,'#6d8fb8',x-s,y,x-s*.6,y-s*.62,x+s*.2,y-s*.8,x+s,y-s*.2,x+s*1.1,y)
      shape(c,'#ffffff',x-s*.66,y-s*.5,x-s*.6,y-s*.66,x+s*.2,y-s*.86,x+s*.95,y-s*.24,x+s*.3,y-s*.45)
    })
  }
}

export function castle(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,H,'#171127','#33233f','#4a3044','#2a1b2c')
    c.fillRect(0,0,W,H)
    for(let row=0;row<23;row++)for(let n=0;n<25;n++){
      const w=W/24,x=(n-(row%2?.5:0))*w,y=row*26,v=r()
      c.fillStyle=['#58405a30','#120c1f3c','#7a566234','#0f0a1a2a'][Math.floor(v*4)]
      c.fillRect(x+1.5,y+1.5,w-3,23)
      c.fillStyle='#c79a8a12';c.fillRect(x+1.5,y+1.5,w-3,1.5)
    }
    // Tall windows let in the moon.
    for(let i=0;i<8;i++){
      const x=(i+.5)*W/8
      const arch=(ink:string|CanvasGradient,w:number,top:number,foot:number)=>{
        c.fillStyle=ink;c.beginPath();c.moveTo(x-w,foot);c.lineTo(x-w,top+w)
        c.quadraticCurveTo(x-w,top,x,top-w*.7);c.quadraticCurveTo(x+w,top,x+w,top+w);c.lineTo(x+w,foot);c.fill()
      }
      arch('#120b1c',52,150,408)
      arch(wash(c,150,400,'#4c6fc4','#8ea9ec','#5a5aa8'),40,164,398)
      if(i===3){glow(c,x+8,222,60,'#e8f0ff90');oval(c,'#f7f9ff',x+8,222,20)}
      c.fillStyle='#120b1c';c.fillRect(x-3,140,6,262)
      for(const y of [230,300,366])c.fillRect(x-40,y,80,5)
      c.save();c.globalCompositeOperation='screen'
      shape(c,wash(c,300,560,'#8ea9ec30','#8ea9ec00'),x-40,300,x+40,300,x+150,560,x-10,560)
      c.restore()
    }
    c.fillStyle=wash(c,452,H,'#3a2838','#1a111f')
    c.fillRect(0,452,W,H)
    for(let i=0;i<70;i++){c.fillStyle=i%2?'#7c595a30':'#0d081440';c.fillRect(r()*W,456+r()*110,30+r()*80,1.5)}
  }else{
    c.fillStyle=wash(c,486,H,'#4b3444','#241727','#140c19')
    c.fillRect(0,500,W,H)
    c.fillStyle='#6d4c56';c.fillRect(0,500,W,4)
    for(let i=0;i<8;i++){
      const x=i*W/8
      wrap(scene,x,90,(x)=>{
        c.fillStyle=wash(c,0,H,'#2a1c30','#49323f','#2d1d2c')
        c.fillRect(x-34,0,68,520)
        c.fillStyle='#0f091666';c.fillRect(x+8,0,26,520)
        c.fillStyle='#b98a7c2c';c.fillRect(x-34,0,6,520)
        for(const y of [36,470]){c.fillStyle='#5f4350';c.fillRect(x-46,y,92,22);c.fillStyle='#8c665f';c.fillRect(x-46,y,92,4)}
        // Torches carry the warm light of the hall.
        c.fillStyle='#1a1017';c.fillRect(x-4,252,8,48)
        glow(c,x,238,120,'#ff9a3c6e');glow(c,x,238,46,'#ffd27ab0')
        shape(c,'#ff8a2b',x-12,250,x-6,226,x,204,x+7,226,x+12,250)
        shape(c,'#ffe08a',x-6,250,x-2,234,x+1,222,x+4,236,x+6,250)
        const ink=i%2?'#8f2540':'#2f4a92'
        shape(c,ink,x+W/16-26,60,x+W/16+26,60,x+W/16+26,212,x+W/16,186,x+W/16-26,212)
        shape(c,'#e8c274',x+W/16-26,60,x+W/16+26,60,x+W/16+26,67,x+W/16-26,67)
        shape(c,'#e8c274',x+W/16,104,x+W/16+13,124,x+W/16,146,x+W/16-13,124)
      })
    }
  }
}

export function stadium(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,400,'#081330','#14305e','#2d5f93','#6fa6c4')
    c.fillRect(0,0,W,H)
    stars(scene,230,170)
    // Two tiers of people around the whole field.
    for(let tier=0;tier<2;tier++){
      const top=218+tier*112,foot=top+106
      c.fillStyle=wash(c,top,foot,tier?'#1c3a68':'#132a52',tier?'#25507f':'#1a3a66')
      c.fillRect(0,top,W,foot-top)
      for(let row=0;row<9;row++)for(let n=0;n<214;n++){
        if(r()<.13)continue
        const x=n*9+(row%2)*4.5+r()*2,y=top+10+row*10.6
        oval(c,['#ffd9b0','#e8b48c','#b87d5a','#f3c9a2'][Math.floor(r()*4)],x,y,2.1)
        c.fillStyle=['#ff5a5f','#ffd23f','#f4f7fb','#3ec1d3','#8d7bf0','#ff9f43'][Math.floor(r()*6)]
        c.fillRect(x-2.8,y+2,5.6,5)
      }
      c.fillStyle='#e7eef7';c.fillRect(0,foot,W,3)
      c.fillStyle='#0c1d3c';c.fillRect(0,foot+3,W,6)
    }
    for(let i=0;i<8;i++){
      const x=(i+.5)*W/8
      c.fillStyle='#0b1730';c.fillRect(x-4,96,8,126)
      c.fillRect(x-46,60,92,42)
      for(let a=0;a<6;a++)for(let b=0;b<3;b++){oval(c,'#fffdf0',x-37+a*15,68+b*13,4.6);glow(c,x-37+a*15,68+b*13,15,'#fff5c55c')}
      c.save();c.globalCompositeOperation='screen';glow(c,x,82,210,'#cfe6ff52');rays(c,x,92,330,'#e6f3ff26',r);c.restore()
    }
    c.fillStyle=wash(c,446,H,'#3f9d55','#2c7f45')
    c.fillRect(0,446,W,H)
    for(let i=0;i<16;i+=2){c.fillStyle='#59b76620';c.fillRect(i*W/16,446,W/16,H)}
  }else{
    // Boards along the touchline. Shapes only, never words.
    c.fillStyle='#0a1732';c.fillRect(0,452,W,50)
    for(let i=0;i<16;i++){
      const x=i*W/16,ink=['#e23d5b','#f2b632','#2aa6d8','#22b57a'][i%4]
      c.fillStyle=ink;c.fillRect(x+3,456,W/16-6,40)
      shape(c,'#ffffff42',x+18,496,x+46,456,x+68,456,x+40,496)
      oval(c,'#ffffffd8',x+W/16-27,476,9);oval(c,ink,x+W/16-27,476,4)
    }
    c.fillStyle=wash(c,502,H,'#46a85a','#2d8447','#1d5f37')
    c.fillRect(0,502,W,H)
    for(let i=0;i<16;i+=2){c.fillStyle='#6cc87830';c.fillRect(i*W/16,502,W/16,H)}
    c.fillStyle='#f4fbf6d0';c.fillRect(0,520,W,4)
    for(let i=0;i<500;i++){const x=r()*W,y=506+r()*130;shape(c,i%2?'#7fd48a55':'#1c613a70',x-1,y,x+(r()-.5)*4,y-5,x+1,y)}
  }
}
