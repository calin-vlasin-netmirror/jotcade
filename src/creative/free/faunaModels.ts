import type {ModelBuilder} from './models'

const ivory=0xfff4df,white=0xfffdf6,rose=0xff8e92,ink=0x201d30,amber=0xffb32e
const sides=[-1,1]
const half=Math.PI/2

// Forward is -Z. The widely spaced ears and off-centre brush keep both
// silhouettes readable even from a chase camera directly behind the player.
export const faunaModels:Record<'rabbit'|'wolf',ModelBuilder>={
  rabbit(add){
    add('stone','paint',0,-.227,.065,.462,.456,.61)
    add('stone',ivory,0,-.244,-.123,.344,.375,.325)
    add('stone','paint',0,-.047,-.216,.473,.394,.382)
    add('stone',white,0,-.183,.366,.201,.206,.197)
    add('stone',ivory,0,-.073,-.384,.11,.082,.094)
    add('stone',rose,0,-.074,-.433,.065,.048,.046)
    for(const side of sides){
      // Splayed ears lean back above the haunches. The inset follows the
      // same local pitch and roll as the outer fur.
      add('stone','paint',side*.117,.281,-.166,.138,.462,.127,0,.24,-side*.227)
      add('stone',rose,side*.119,.299,-.211,.077,.341,.052,0,.24,-side*.227)
      add('stone',ivory,side*.064,-.103,-.357,.161,.129,.14)
      add('sphere',ink,side*.12,-.014,-.355,.077,.099,.062,-side*.49)
      add('sphere',white,side*.126,-.001,-.383,.025)
      add('stone','shade',side*.166,-.288,.148,.227,.353,.345,0,.33)
      add('stone','light',side*.166,-.445,.066,.183,.114,.347,side*.11)
      add('stone','paint',side*.107,-.336,-.146,.133,.245,.143,0,.28)
      add('stone',ivory,side*.108,-.449,-.212,.132,.108,.201)
    }
  },
  wolf(add){
    add('stone','paint',0,-.128,.026,.323,.312,.562)
    add('stone','shade',0,-.056,-.118,.364,.359,.349,0,-.43)
    add('facet',ivory,0,-.135,-.204,.254,.273,.164,0,Math.PI+.22)
    add('stone','paint',0,.056,-.241,.386,.32,.318)
    add('facet',ivory,0,.021,-.386,.193,.171,.128,0,-half)
    add('stone',ink,0,.047,-.47,.107,.077,.065)
    // Sweep the brush sideways below the eye line, clear of both ears.
    add('facet','shade',.078,-.126,.28,.124,.281,.124,.785,Math.PI+1.82)
    add('stone','paint',.181,-.162,.383,.167,.275,.163,.785,1.82)
    add('cone',ivory,.276,-.171,.444,.126,.18,.132,.951,1.49)
    for(const side of sides){
      add('cone','shade',side*.122,.226,-.212,.171,.237,.143,0,.065,-side*.19)
      add('cone',0xcb8381,side*.123,.222,-.238,.107,.161,.11,0,.065,-side*.19)
      add('cone','light',side*.154,-.005,-.236,.147,.196,.162,0,.382,-side*2.48)
      add('stone',ink,side*.092,.077,-.356,.114,.076,.054,-side*.48,0,side*.25)
      add('stone',amber,side*.098,.075,-.376,.064,.043,.023,-side*.48,0,side*.25)
      add('stone','light',side*.106,.122,-.335,.12,.041,.058,-side*.48,0,side*.29)
      add('stone','paint',side*.106,-.211,.156,.173,.275,.208,0,.322)
      add('facet','shade',side*.108,-.357,.16,.108,.205,.106,0,Math.PI-.27)
      add('facet','paint',side*.106,-.307,-.157,.124,.309,.121,0,Math.PI+.09)
      for(const z of [-.208,.147])add('stone','light',side*.109,-.452,z,.124,.101,.166)
    }
  },
}
