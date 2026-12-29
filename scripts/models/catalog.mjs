// The models of the library and where each one comes from. Names are single
// lowercase words, because scripts and the AI write them as model('knight',…).
const A='kaykit/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures/'
const S='kaykit/KayKit-Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons/'
const C='kaykit/KayKit-City-Builder-Bits-1.0/addons/kaykit_city_builder_bits/Assets/gltf/'
const D='kaykit/KayKit-Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf/'
const M='kaykit/KayKit-Medieval-Hexagon-Pack-1.0/addons/kaykit_medieval_hexagon_pack/Assets/gltf/'
const O='kaykit/KayKit-Space-Base-Bits-1.0/addons/kaykit_space_base_bits/Assets/gltf/'
const kay='KayKit',kenney='Kenney'
const K='packs/k-castle/Models/GLB format/'
const moves={idle:'Idle',walk:'Walking_A',run:'Running_A',jump:'Jump_Idle',hit:'Hit_A',die:'Death_A',cheer:'Cheer',block:'Blocking'}
const sword={...moves,attack:'1H_Melee_Attack_Slice_Diagonal',cast:'2H_Melee_Attack_Spin'}
const heavy={...moves,idle:'2H_Melee_Idle',attack:'2H_Melee_Attack_Chop',cast:'2H_Melee_Attack_Spin'}
const knives={...moves,attack:'Dualwield_Melee_Attack_Slice',cast:'Throw'}
const magic={...moves,attack:'Spellcast_Shoot',cast:'Spellcast_Raise'}
const shot={...moves,attack:'2H_Ranged_Shoot',cast:'2H_Ranged_Reload'}
const body='Body|Head|Arm|Leg|Jaw|Eyes'
const cloth=(...ranges)=>({paint:ranges})
const person=(id,file,keep,clips,more={})=>({id,group:'people',by:kay,file:A+'Characters/gltf/'+file+'.glb',keep:RegExp('_('+body+')|'+keep),clips,...more})
const undead=(id,file,clips,attach=[],more={})=>({id,group:'monsters',by:kay,file:S+'Characters/gltf/'+file+'.glb',clips:{...clips,idle:'Idle_Combat',walk:'Walking_D_Skeletons',run:'Running_C',cheer:'Taunt'},
  attach:attach.map(([name,bone])=>[S+'Assets/gltf/'+name+'.gltf',bone]),...more})
const village=(id,name,more={})=>({id,group:'buildings',by:kay,file:M+'buildings/blue/building_'+name+'_blue.gltf',twin:M+'buildings/red/building_'+name+'_red.gltf',paint:[],...more})
const town=(id,name,more={})=>({id,group:'buildings',by:kay,file:C+name+'.gltf',...more})
const street=(id,name,more={})=>({id,group:'things',by:kay,file:C+name+'.gltf',...more})
const wood=(id,name,more={})=>({id,group:'things',by:kay,file:M+'decoration/props/'+name+'.gltf',...more})
const wild=(id,name,more={})=>({id,group:'nature',by:kay,file:M+'decoration/nature/'+name+'.gltf',...more})
const plain=(id,name,more={})=>({id,group:'buildings',by:kay,file:M+'buildings/neutral/'+name+'.gltf',...more})
const car=(id,name,more={})=>({id,group:'vehicles',by:kay,file:C+'car_'+name+'.gltf',moving:[{part:/wheel/,round:true,axis:'x',poses:{run:{turn:360,seconds:.8}}}],...more})
const cellar=(id,name,more={})=>({id,group:'things',by:kay,file:D+name+'.glb',...more})
const sails=(part,seconds=3,turn=90)=>[{part,axis:'z',poses:{idle:{turn,seconds}}}]
const space=(id,name,more={})=>({id,group:'space',by:kay,file:O+name+'.gltf',...more})

// Kenney builds along the X axis and in one blue that a game can dye.
const siege=(id,name,moving=[],more={})=>({id,group:'vehicles',by:kenney,file:K+'siege-'+name+'.glb',turn:-90,...cloth([210,250,.35]),
  moving:[{part:/wheel/,round:true,axis:'z',poses:{run:{turn:-360,seconds:1.2}}},...moving],...more})
const keep=(id,first,...stack)=>({id,group:'buildings',by:kenney,file:K+first+'.glb',stack:stack.map(name=>K+name+'.glb'),...cloth([210,250,.35])})

export const catalog=[
  person('knight','Knight','1H_Sword$|Rectangle_Shield|Helmet|Cape',sword,{paintNodes:/Cape|Shield/}),
  person('barbarian','Barbarian','2H_Axe|Hat|Cape',heavy,cloth([195,235,.25])),
  person('mage','Mage','2H_Staff|Hat|Cape',magic,cloth([215,300,.2])),
  person('rogue','Rogue','Knife|Cape',knives,cloth([100,175,.3])),
  person('ranger','Rogue_Hooded','2H_Crossbow|Cape',shot,cloth([100,175,.3])),
  undead('skeleton','Skeleton_Minion',{...moves,attack:'Unarmed_Melee_Attack_Punch_A',cast:'Taunt_Longer'}),
  undead('skeletonwarrior','Skeleton_Warrior',sword,[['Skeleton_Blade','handslot.r'],['Skeleton_Shield_Large_A','handslot.l']],cloth([325,8,.45])),
  undead('skeletonmage','Skeleton_Mage',magic,[['Skeleton_Staff','handslot.r']],cloth([325,8,.45])),
  undead('skeletonrogue','Skeleton_Rogue',shot,[['Skeleton_Crossbow','handslot.r']],cloth([325,8,.45])),
  village('castle','castle'),village('house','home_A'),village('cottage','home_B'),village('church','church'),
  village('barracks','barracks'),village('blacksmith','blacksmith'),village('tavern','tavern'),village('market','market'),
  village('windmill','windmill',{moving:sails(/fan/)}),village('watermill','watermill',{moving:[{part:/wheel/,axis:'x',poses:{idle:{turn:360,seconds:6}}}]}),
  village('lumbermill','lumbermill',{moving:[{part:/saw/,axis:'x',poses:{idle:{turn:360,seconds:1}}}]}),village('mine','mine'),
  village('well','well'),village('archery','archeryrange'),village('watchtower','tower_A'),village('fort','tower_B'),village('catapult','tower_catapult',{moving:[{part:/arm/,axis:'x',poses:{attack:{turn:[0,-80,-20,0],seconds:.9,once:true}}}]}),
  plain('ruin','building_destroyed'),plain('bridge','building_bridge_B'),plain('scaffold','building_stage_C'),plain('rampart','wall_straight'),plain('gatehouse','wall_straight_gate'),
  plain('stonefence','fence_stone_straight'),plain('woodfence','fence_wood_straight'),plain('crops','building_grain'),wood('pavilion','tent',{group:'buildings',paint:[[25,50,.2,.6]]}),
  town('shop','building_A'),town('flats','building_B'),town('townhouse','building_C'),town('residence','building_D'),town('bakery','building_E'),
  town('apartments','building_F'),town('corner','building_G'),town('highrise','building_H'),town('watertower','watertower'),
  street('bench','bench'),street('parcel','box_A'),street('planter','bush'),street('hydrant','firehydrant',cloth([345,15,.4])),street('streetlight','streetlight'),street('trafficlight','trafficlight_B'),
  street('dumpster','dumpster',cloth([110,175,.3])),
  car('hatchback','hatchback',cloth([340,15,.45])),car('policecar','police'),car('sedan','sedan',cloth([195,235,.2,.3])),car('wagon','stationwagon',cloth([110,175,.3])),car('taxi','taxi'),
  cellar('banner','banner_thin_blue',cloth([185,235,.25])),cellar('emblem','banner_shield_blue',cloth([185,235,.25])),cellar('barrel','barrel_large'),cellar('barrels','barrel_small_stack'),cellar('bed','bed_frame'),
  cellar('bottle','bottle_B_green',cloth([140,185,.3])),cellar('candle','candle_lit'),cellar('candles','candle_triple'),cellar('chair','chair'),cellar('table','table_medium'),cellar('feast','table_long_decorated_A'),cellar('stool','stool'),
  cellar('treasure','chest_gold',{moving:[{part:/lid/,axis:'x',poses:{open:{turn:[0,-115],seconds:.5,once:true}}}]}),cellar('trunk','trunk_medium_A'),cellar('coins','coin_stack_medium'),cellar('crates','crates_stacked'),
  cellar('spikes','floor_tile_big_spikes'),cellar('grate','floor_tile_grate'),cellar('tile','floor_tile_large'),cellar('planks','floor_wood_large'),cellar('keg','keg'),cellar('keyring','keyring_hanging'),
  cellar('pillar','pillar'),cellar('column','column'),cellar('roast','plate_food_A'),cellar('rubble','rubble_large'),cellar('stairs','stairs'),cellar('steps','stairs_wood'),cellar('trophy','sword_shield_gold'),
  cellar('torch','torch_lit'),cellar('wall','wall'),cellar('arch','wall_arched'),cellar('window','wall_window_open'),cellar('doorway','wall_doorway'),cellar('bars','wall_gated'),cellar('brokenwall','wall_broken'),cellar('shelf','wall_shelves'),
  wild('spruce','tree_single_A',cloth([120,175,.3])),wild('cypress','tree_single_B',cloth([120,175,.3])),wild('forest','trees_A_large',cloth([120,175,.3])),wild('grove','trees_B_medium',cloth([120,175,.3])),
  wild('mountain','mountain_C'),wild('cliff','mountain_B_grass',cloth([50,75,.4])),wild('hill','hills_A',cloth([50,75,.4])),wild('boulder','rock_single_C'),wild('rocks','rock_single_E'),wild('lilypad','waterlily_A'),wild('reeds','waterplant_C'),
  {id:'flag',group:'things',by:kay,file:M+'decoration/props/flag_blue.gltf',twin:M+'decoration/props/flag_red.gltf',paint:[]},
  wood('logs','resource_lumber'),wood('bricks','resource_stone'),wood('sack','sack'),wood('target','target'),wood('wheelbarrow','wheelbarrow'),wood('ladder','ladder'),wood('quiver','bucket_arrows'),
  space('lander','lander_A',cloth([340,12,.45])),space('capsule','lander_B',cloth([340,12,.45])),space('habitat','basemodule_D'),space('dome','basemodule_E'),space('hangar','basemodule_garage'),
  space('cargo','cargo_A_stacked',cloth([340,12,.45])),space('canisters','containers_A',cloth([120,175,.3])),space('landingpad','landingpad_large'),space('solarpanel','solarpanel'),
  space('rover','spacetruck',{group:'vehicles',moving:[{part:/wheel/,round:true,axis:'x',poses:{run:{turn:360,seconds:.8}}}]}),space('drillrig','drill_structure',cloth([340,12,.45])),space('redrock','rocks_B'),space('tunnel','tunnel_straight_A'),
  space('turbine','windturbine_tall',{moving:sails(/fan/,2,120)}),space('beacon','lights'),
  siege('ballista','ballista'),siege('mangonel','catapult',[{part:/^catapult/,axis:'z',poses:{attack:{turn:[0,-85,-20,0],seconds:.9,once:true}}}]),siege('batteringram','ram'),siege('siegetower','tower'),siege('trebuchet','trebuchet'),
  keep('keep','tower-square-base','tower-square-mid-windows','tower-square-top-roof-high-windows'),keep('spire','tower-hexagon-base','tower-hexagon-mid','tower-hexagon-roof'),
  keep('bastion','tower-base','tower-top'),keep('outpost','tower-square-base','tower-square-mid-open','tower-square-top-roof'),keep('guardhouse','tower-slant-roof'),
  keep('drawbridge','bridge-draw'),keep('portcullis','metal-gate'),keep('parapet','wall'),keep('archway','wall-narrow-gate'),
]
export {A,S,C,D,M,O}
