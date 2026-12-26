import type {expeditionKinds} from './api'
import type {ModelBuilder} from './models'

const ink=0x18233b,slate=0x364459,plank=0x89483c,oak=0xd27b47
const ivory=0xfff2cb,warm=0xffbc43,sun=0xffea80,frost=0x9cf4ff,sea=0x177fab
const half=Math.PI/2
const signs=[-1,1]

// Static geometry for Creative's six instance pools. A lantern, for example,
// uses bright panes and a painted core without introducing a per-object light.
export const expeditionModels:Record<typeof expeditionKinds[number],ModelBuilder>={
  boat(add){
    add('facet','shade',0,-.394,.005,.431,.212,.853,0,Math.PI)
    add('facet','paint',0,-.279,0,.476,.12,.97,0,Math.PI)
    add('cylinder',ink,0,-.223,0,.482,.038,.992)
    add('cylinder',ivory,0,-.194,0,.462,.028,.967)
    add('cylinder',oak,0,-.172,0,.417,.026,.913)
    add('box',plank,0,-.132,.249,.25,.08,.219)
    add('box',warm,0,-.089,.249,.265,.024,.241)
    // A bowsprit, triangular jib and a furled edge on the square sail.
    add('cylinder',plank,0,.14,.042,.034,.618)
    add('cone',ivory,0,.078,-.093,.082,.531,.378,0,.446)
    add('box',oak,0,-.01,-.23,.014,.558,.014,0,.817)
    add('box',plank,0,.312,.054,.652,.028,.026,-.37)
    add('box',plank,0,-.087,.054,.676,.026,.026,-.37)
    for(let j=0;j<6;j++){
      const t=(j+.5)/6
      add('box',j===1||j===4?'paint':ivory,0,.278-j*.065,.055+.056*Math.sin(t*Math.PI),
        .558+.044*t,.071,.042,-.37,-.42*Math.cos(t*Math.PI))
    }
    add('sphere',warm,0,.465,.042,.056)
    add('box','paint',.064,.393,.1,.119,.083,.032,-.72)
    add('box','light',.159,.407,.134,.109,.069,.028,.04)
    for(const side of signs){
      add('box',plank,side*.178,-.129,.07,.033,.064,.343)
      for(const z of [-.135,.064,.236])add('sphere',warm,side*(.223-z*z*.6),-.265,z,.034,.045,.042)
    }
  },
  lighthouse(add){
    add('cylinder',slate,0,-.458,0,.535,.084)
    add('cylinder',ink,0,-.401,0,.467,.045)
    for(let k=0;k<5;k++)add('cylinder',k%2?'paint':ivory,0,-.323+.107*k,0,.393-.026*k,.108)
    add('cylinder',ink,0,.177,0,.483,.052)
    add('cylinder',warm,0,.208,0,.475,.019)
    add('cylinder',sun,0,.285,0,.29,.15)
    add('cylinder',ivory,0,.287,0,.297,.064)
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      add('box',slate,Math.sin(a)*.152,.28,Math.cos(a)*.152,.02,.152,.021,a)
    }
    add('cylinder',ink,0,.361,0,.417,.038)
    add('cone','paint',0,.427,0,.42,.098)
    add('sphere',warm,0,.476,0,.048)
    for(const sign of signs){
      for(let n=0;n<2;n++){
        add('box',ink,0,-.117+n*.212,sign*(.171-.026*n),.063,.074,.02)
        add('box',sun,0,-.115+n*.212,sign*(.18-.026*n),.041,.052,.02)
      }
      add('box',ink,0,-.316,sign*.193,.088,.124,.022)
      add('sphere',warm,.021,-.32,sign*.21,.017)
    }
  },
  lantern(add){
    add('cylinder','shade',0,-.453,0,.601,.094)
    add('cylinder',warm,0,-.392,0,.583,.043)
    add('cylinder',plank,0,-.353,0,.514,.058)
    add('cylinder',warm,0,-.111,0,.452,.444)
    add('cylinder',sun,0,-.099,0,.466,.329)
    for(let i=0;i<4;i++){
      const a=i*half
      add('box',ivory,Math.sin(a)*.225,-.093,Math.cos(a)*.225,.145,.145,.033,a,0,.785)
      add('box',0xffffff,Math.sin(a)*.243,-.093,Math.cos(a)*.243,.069,.069,.01,a,0,.785)
      add('box','shade',Math.sin(a+.785)*.309,-.1,Math.cos(a+.785)*.309,.062,.48,.069,a+.785)
      add('sphere',warm,Math.sin(a+.785)*.31,-.31,Math.cos(a+.785)*.31,.08)
    }
    add('cylinder',warm,0,.123,0,.598,.05)
    add('facet','paint',0,.212,0,.694,.144)
    add('cylinder','shade',0,.294,0,.38,.055)
    add('box',warm,0,.464,0,.208,.055,.056)
    for(const side of signs)add('box',warm,side*.091,.39,0,.048,.165,.054)
  },
  chest(add){
    add('box',plank,0,-.148,0,.937,.315,.586)
    add('box','shade',0,-.192,0,.955,.236,.608)
    add('cylinder','paint',0,.055,0,.611,.941,.608,0,0,half)
    add('box',ink,0,.009,0,.962,.054,.614)
    add('box',warm,0,-.296,0,.983,.063,.628)
    for(const side of signs){
      add('cylinder',warm,.337*side,.055,0,.613,.09,.642,0,0,half)
      add('box',warm,.336*side,-.135,0,.09,.328,.64)
      add('box',ink,.365*side,-.33,0,.16,.06,.557)
      add('box',warm,0,.018,side*.323,.193,.184,.057)
      add('box',ink,0,.04,side*.35,.08,.08,.019,0,0,.786)
      add('box',ink,0,-.003,side*.35,.03,.069,.019)
      for(const x of [-.335,.335]){
        add('sphere',ivory,x,.124,side*.312,.036)
        add('sphere',oak,x,-.21,side*.32,.04)
      }
    }
  },
  fish(add){
    add('sphere','paint',0,0,-.121,.385,.513,.752)
    add('sphere','light',0,-.098,-.185,.358,.338,.546)
    add('sphere',ivory,0,-.005,-.277,.379,.504,.1)
    add('sphere',ivory,0,0,.072,.362,.475,.105)
    add('sphere','shade',0,.245,-.052,.068,.206,.28,0,.5)
    add('facet','shade',0,0,.256,.188,.256,.237,0,half)
    for(const side of signs){
      add('stone','light',0,side*.087,.382,.122,.202,.245,0,-side*.5)
      add('stone','shade',side*.217,-.029,.022,.09,.071,.286,side*.67)
      add('sphere',ink,side*.123,.046,-.382,.103,.121,.106)
      add('sphere',ivory,side*.164,.075,-.405,.034)
    }
    add('sphere',warm,0,-.056,-.469,.102,.053,.056)
  },
  mushroom(add){
    add('sphere',ivory,0,-.243,0,.414,.514,.407)
    add('facet',0xf2bd77,0,-.04,0,.439,.115)
    add('sphere','shade',0,.068,0,.927,.193,.913)
    add('sphere','paint',0,.236,0,.97,.528,.968)
    add('sphere','light',-.15,.411,-.169,.23,.081,.215,0,.32,.308)
    for(let i=0;i<7;i++){
      const a=Math.PI*2*i/7
      const r=i%2?.072:.098
      add('sphere',ivory,.36*Math.sin(a),.394,.36*Math.cos(a),2*r,.055,2*r,a,.63)
    }
    for(const s of signs)add('sphere',ink,s*.069,-.239,-.19,.038,.086,.042)
  },
  key(add){
    // Eight bright bevels outline the open bow of a skeleton key.
    for(let k=0;k<8;k++){
      const a=k*Math.PI/4
      add('box',k%2?'paint':'light',Math.cos(a)*.196,.246+Math.sin(a)*.196,0,.106,.204,k%2?.138:.145,0,0,a)
    }
    add('box','shade',0,-.247,0,.105,.506,.134)
    add('box','paint',-.019,-.224,0,.073,.431,.15)
    add('box','light',0,-.057,0,.2,.077,.174)
    add('box','paint',.077,-.431,0,.25,.097,.137)
    add('box','paint',.057,-.255,0,.178,.091,.134)
    for(const side of signs)add('box',sea,0,.424,side*.077,.095,.095,.039,0,0,.785)
  },
  door(add){
    add('box',slate,0,-.458,0,.796,.084,.312)
    add('box',plank,0,-.114,0,.548,.611,.106)
    add('cylinder',plank,0,.171,0,.544,.106,.544,0,half)
    for(let n=-2;n<=2;n++){
      const height=.61+Math.sqrt(.0676-(n*.102)**2)
      add('box',n%2?'paint':'shade',n*.103,-.416+height*.5,0,.093,height,.128)
    }
    for(const sign of signs){
      add('box',slate,sign*.312,-.117,0,.133,.625,.231)
      for(const y of [-.36,-.095,.15])add('box',0x637698,sign*.312,y,0,.15,.071,.262)
      add('box',ink,.169,-.204,sign*.078,.165,.046,.031)
      add('sphere',warm,-.136,-.122,sign*.088,.075)
      add('box',warm,0,.192,sign*.074,.16,.16,.028,0,0,.785)
      add('box',ink,0,.192,sign*.092,.096,.096,.026,0,0,.785)
    }
    for(let k=0;k<=6;k++){
      const a=k*Math.PI/6
      add('box',k===3?warm:k%2?0x748aad:0x59709c,.31*Math.cos(a),.119+.31*Math.sin(a),0,.14,.174,.242,0,0,a)
    }
  },
  diver(add){
    add('box','shade',0,-.127,0,.362,.336,.262)
    add('cylinder',warm,0,.035,0,.451,.056)
    add('sphere','paint',0,.236,0,.535,.528,.536)
    add('sphere',ink,0,.219,-.142,.498,.397,.352)
    add('sphere',sea,0,.233,-.19,.436,.306,.301)
    add('sphere',frost,-.09,.29,-.312,.149,.04,.031,.29,0,.293)
    add('sphere',frost,.105,.308,-.296,.05)
    add('cylinder',ink,0,.078,-.254,.127,.119,.127,0,half)
    add('cylinder',warm,0,.078,-.316,.078,.038,.078,0,half)
    add('box',warm,0,-.202,-.135,.382,.042,.073)
    for(const sign of signs){
      add('cylinder',warm,sign*.093,-.088,.184,.156,.338)
      add('cylinder',ink,sign*.093,-.132,.184,.159,.047)
      add('cylinder',slate,sign*.267,.212,0,.154,.077,.154,0,0,half)
      add('cylinder',ink,sign*.223,-.093,0,.116,.226,.116,0,0,sign*.54)
      add('sphere','light',sign*.293,-.194,-.023,.146)
      add('box',ink,sign*.101,-.337,0,.135,.199,.148)
      add('box','paint',sign*.123,-.447,-.079,.176,.097,.371,-sign*.298)
    }
  },
  coral(add){
    add('stone',slate,0,-.412,0,.639,.212,.5)
    add('cylinder','shade',0,-.21,0,.197,.413)
    // Tubular branches meet at rounded nodes. Short branches in front and
    // behind the main fan keep the silhouette recognizable when seen edge-on.
    add('facet','paint',0,.171,0,.155,.581,.154)
    add('sphere','light',0,.453,0,.089)
    for(const s of signs){
      add('cylinder','paint',s*.162,-.086,0,.102,.402,.109,0,0,-s*1.106)
      add('sphere','paint',s*.34,.004,0,.126)
      add('facet','paint',s*.339,.149,0,.12,.305)
      add('sphere','light',s*.34,.308,0,.08)
      add('cylinder','light',s*.403,.132,0,.063,.173,.064,0,0,-s*.856)
      add('sphere',ivory,s*.469,.192,0,.056)
      add('cylinder','paint',s*.087,.229,0,.093,.24,.083,0,0,-s*.713)
      add('sphere','light',s*.169,.31,0,.082)
      add('cylinder','shade',0,-.133,s*.142,.102,.394,.105,s*.739)
      add('facet','paint',0,.117,s*.269,.113,.248)
      add('sphere','light',0,.247,s*.269,.072)
    }
  },
  sprout(add){
    add('facet',plank,0,-.331,0,.509,.336,.509,0,Math.PI)
    add('facet',oak,0,-.304,0,.478,.268,.478,0,Math.PI)
    add('cylinder',0xf3a26a,0,-.172,0,.542,.105)
    add('cylinder',0x593047,0,-.121,0,.452,.043)
    add('cylinder','shade',0,.105,0,.058,.518)
    for(const sign of signs){
      add('sphere','paint',sign*.205,.149,0,.547,.181,.239,0,0,sign*.517)
      add('sphere','light',sign*.192,.224,.028,.393,.061,.128,0,0,sign*.457)
      add('sphere','shade',0,.055,sign*.156,.182,.125,.42,-sign*.293)
    }
    add('sphere','light',-.066,.376,.008,.129,.252,.161,0,0,.481)
    add('sphere',frost,.225,.293,0,.086)
    add('sphere',ivory,.205,.324,-.014,.031)
  },
  potion(add){
    add('sphere','shade',0,-.117,0,.776,.757,.776)
    add('sphere','paint',0,-.153,0,.791,.649,.791)
    add('cylinder','light',0,.008,0,.773,.043)
    add('cylinder','shade',0,-.452,0,.352,.096)
    add('cylinder',sea,0,.235,0,.29,.193)
    add('cylinder',frost,0,.318,0,.411,.07)
    add('facet',oak,0,.425,0,.31,.15,.31,0,Math.PI)
    add('cylinder',warm,0,.241,0,.351,.068)
    for(const sign of signs){
      add('sphere',ivory,sign*.186,-.041,-sign*.319,.114,.263,.063,-.51,0,.226)
      add('sphere',ivory,sign*.12,.095,-sign*.295,.049)
      add('box',warm,0,-.162,sign*.389,.242,.242,.024,0,0,.785)
      add('box','shade',0,-.162,sign*.41,.157,.157,.024,0,0,.785)
      add('box',sun,0,-.162,sign*.425,.091,.091,.013,0,0,.785)
    }
  },
}
