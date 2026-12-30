// The models of the library and where each one comes from. Names are single
// lowercase words, because scripts and the AI write them as model('knight',…).
const A='kaykit/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures/'
const S='kaykit/KayKit-Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons/'
const C='kaykit/KayKit-City-Builder-Bits-1.0/addons/kaykit_city_builder_bits/Assets/gltf/'
const D='kaykit/KayKit-Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf/'
const M='kaykit/KayKit-Medieval-Hexagon-Pack-1.0/addons/kaykit_medieval_hexagon_pack/Assets/gltf/'
const O='kaykit/KayKit-Space-Base-Bits-1.0/addons/kaykit_space_base_bits/Assets/gltf/'
const kay='KayKit',kenney='Kenney'
const kit=(name,format='GLB')=>'packs/k-'+name+'/Models/'+format+' format/'
const K=kit('castle'),G=kit('grave'),L=kit('survival'),F=kit('town'),T=kit('defense'),N=kit('nature','GLTF')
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
const keep=(id,first,...stack)=>({turn:/^(wall|metal)/.test(first)?-90:/^bridge/.test(first)?90:0,id,group:'buildings',by:kenney,file:K+first+'.glb',stack:stack.map(name=>K+name+'.glb'),...cloth([210,250,.35])})
const limbs={idle:'idle',walk:'walk',run:'sprint',jump:'fall',attack:'attack-melee-right',cast:'interact-right',block:'holding-both',hit:['emote-no',{to:.34}],die:'die',cheer:'emote-yes'}
const grave=(id,group,name,more={})=>({id,group,by:kenney,file:G+name+'.glb',...more})
const camp=(id,name,more={})=>({id,group:'things',by:kenney,file:L+name+'.glb',...more})
const plaza=(id,group,name,more={})=>({id,group,by:kenney,file:F+name+'.glb',...more})
const post=(id,group,first,stack=[],more={})=>({id,group,by:kenney,file:T+first+'.glb',stack:stack.map(name=>T+name+'.glb'),...more})
const land=(id,name)=>({id,group:'terrain',by:kenney,file:T+name+'.glb'})
const aim=(part,turn)=>({moving:[{part,axis:'x',poses:{attack:{turn,seconds:.6,once:true}}}]})
const hover=dye=>({moving:[{part:/^enemy-ufo/,axis:'y',poses:{idle:{turn:360,seconds:8}}}],...cloth(dye)})
const rolling={turn:180,moving:[{part:/^Group/,round:true,axis:'x',poses:{run:{turn:360,seconds:1.2}}}]}
// The Nature Kit is teal and orange. These colors fit the greens and browns of the other packs.
const colors={leafsGreen:'#6aa84f',leafsDark:'#417d4c',leafsFall:'#e08a3c',grass:'#73b257',wood:'#c08a5a',woodDark:'#946244',woodBark:'#94613f',woodBarkDark:'#7c4f38',woodInner:'#e3c79a',woodBirch:'#ece3d3',
  stone:'#aeb7bd',stoneDark:'#87919a',dirt:'#b07f55',dirtDark:'#8f6343',corn:'#f0bf4c',water:'#8bd3ea',colorRed:'#d8434a',colorRedDark:'#b5343f',colorPurple:'#8f74e0',colorYellow:'#f2b63c',colorTan:'#e0b184'}
const leaves=[70,165,.25],garden=(id,name,dye=[leaves],more={})=>({id,group:'nature',by:kenney,file:N+name+'.glb',colors,...(dye.length?cloth(...dye):{}),...more})
const found=(id,name,dye=[],more={})=>garden(id,name,dye,{group:'things',...more}),ground=(id,name,turn=0)=>garden(id,name,[],{group:'terrain',turn})

// Quaternius. The bodies fly, hop or walk with the same few moves in each pack.
const Q='packs/q-',quat='Quaternius',calm={fps:8}
const big={idle:['Idle',calm],walk:'Walk',run:'Run',jump:'Jump_Idle',attack:'Punch',block:'Duck',hit:'HitReact',die:'Death',cheer:'Wave'}
const hop={idle:['Idle',calm],walk:'Walk',jump:'Jump',attack:'Bite_Front',hit:'HitRecieve',die:'Death',cheer:'Dance'}
const wing={idle:'Flying_Idle',walk:'Fast_Flying',attack:'Headbutt',cast:'Punch',hit:'HitReact',die:'Death',cheer:'Yes'}
const beast={idle:['Idle',calm],walk:'Walk',run:'Gallop',attack:'Attack',hit:'Idle_HitReact1',die:'Death',cheer:['Eating',calm]}
const herd={...beast,attack:'Attack_Headbutt',cast:'Attack_Kick'}
const brute=(id,name,dye=[],more={})=>({id,group:'monsters',by:quat,file:Q+'monsters/Big/glTF/'+name+'.gltf',clips:big,above:0,...(dye.length?cloth(...dye):{}),...more})
const armed={clips:{...big,attack:'Weapon',cast:'Punch'}}
const blob=(id,name,dye=[],more={})=>({id,group:'monsters',by:quat,file:Q+'monsters/Blob/glTF/'+name+'.gltf',clips:hop,above:0,...(dye.length?cloth(...dye):{}),...more})
const flyer=(id,name,dye=[],more={})=>({id,group:'monsters',by:quat,file:Q+'monsters/Flying/glTF/'+name+'.gltf',clips:wing,above:.14,...(dye.length?cloth(...dye):{}),...more})
const animal=(id,name,clips=herd,more={})=>({id,group:'animals',by:quat,file:Q+'animals/glTF/'+name+'.gltf',clips,above:0,...more})
const hero=(id,name,clips,dye=[],more={})=>({id,group:'people',by:quat,file:Q+'rpg/glTF/'+name+'.gltf',above:0,fresh:[.68,1.25],...(dye.length?cloth(...dye):{}),...more,
  clips:{idle:['Idle',calm],walk:'Walk',run:'Run',hit:'RecieveHit',die:'Death',...clips}})
const base=(id,name,more={})=>({id,group:'buildings',by:quat,file:Q+'rts/glTF/'+name+'.gltf',triangles:2600,error:.03,prune:true,...cloth([345,20,.5]),...more})
const yard=(id,name,more={})=>base(id,name,{group:'things',paint:undefined,...more}),rough=(id,name,more={})=>base(id,name,{group:'nature',paint:undefined,...more})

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
  plain('ruin','building_destroyed'),plain('bridge','building_bridge_B',{turn:30}),plain('scaffold','building_stage_C'),plain('rampart','wall_straight'),plain('gatehouse','wall_straight_gate'),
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
  grave('ghost','monsters','character-ghost',{clips:limbs}),grave('zombie','monsters','character-zombie',{clips:limbs}),grave('vampire','monsters','character-vampire',{clips:limbs}),grave('gravekeeper','people','character-keeper',{clips:limbs}),
  grave('crypt','buildings','crypt-large',{stack:[G+'crypt-large-roof.glb']}),grave('mausoleum','buildings','crypt'),grave('coffin','things','coffin',{moving:[{part:/lid/,axis:'z',at:[-.28,0,0],poses:{open:{turn:[0,105],seconds:.5,once:true}}}]}),
  grave('tombstone','things','gravestone-round'),grave('gravecross','things','gravestone-cross-large'),grave('altar','things','altar-stone'),grave('pumpkin','nature','pumpkin'),grave('jackolantern','things','pumpkin-carved'),
  grave('haybale','things','hay-bale-bundled'),grave('ironfence','buildings','iron-fence-border'),grave('irongate','buildings','iron-fence-border-gate'),grave('brickwall','buildings','brick-wall'),grave('lamppost','things','lightpost-double'),
  grave('obelisk','things','pillar-obelisk'),grave('urn','things','urn-round'),grave('shovel','things','shovel'),grave('chalice','things','detail-chalice'),grave('deadtree','nature','trunk-long'),
  camp('campfire','campfire-pit'),camp('bedroll','bedroll'),camp('carton','box'),camp('bucket','bucket'),camp('signpost','signpost'),camp('camptent','tent-canvas',cloth([30,55,.5])),camp('shelter','structure-canvas',{group:'buildings',...cloth([30,55,.5])}),
  camp('axe','tool-axe'),camp('hammer','tool-hammer'),camp('pickaxe','tool-pickaxe'),camp('hoe','tool-hoe'),camp('anvil','workbench-anvil'),camp('grindstone','workbench-grind'),camp('workbench','workbench'),camp('oildrum','barrel',cloth([0,25,.55])),
  camp('palisade','fence-fortified',{group:'buildings'}),camp('salmon','fish-large',{turn:90}),camp('goldfish','fish',{turn:90}),camp('log','tree-log',{group:'nature'}),camp('autumnspruce','tree-autumn',{group:'nature'}),camp('sandrock','rock-sand-a',{group:'nature'}),
  plaza('cart','vehicles','cart',rolling),plaza('haycart','vehicles','cart-high',rolling),plaza('stall','buildings','stall-red',cloth([340,8,.5])),plaza('fountain','buildings','fountain-round-detail'),plaza('hedge','nature','hedge-large',cloth([120,175,.3])),
  plaza('spiralstairs','buildings','stairs-stone-round'),
  post('roundtower','buildings','tower-round-bottom-a',['tower-round-middle-a','tower-round-roof-a'],cloth([0,25,.55])),post('squaretower','buildings','tower-square-bottom-b',['tower-square-middle-a','tower-square-roof-a'],cloth([250,290,.35])),
  post('crystaltower','buildings','tower-round-bottom-c',['tower-round-crystals'],cloth([0,25,.55])),post('guntower','buildings','tower-round-bottom-b',['tower-round-middle-c','weapon-turret'],cloth([0,25,.55])),
  post('cannontower','buildings','tower-square-bottom-c',['tower-square-middle-a','weapon-cannon'],cloth([250,290,.35])),
  post('cannon','things','weapon-cannon',[],aim(/barrel/,[0,-16,0])),post('turret','things','weapon-turret',[],{...aim(/barrel/,[0,-10,0]),...cloth([0,25,.55])}),post('launcher','things','weapon-catapult',[],aim(/^catapult/,[0,85,20,0])),post('bolter','things','weapon-ballista'),
  post('gunsaucer','vehicles','enemy-ufo-a-weapon',[],hover([0,25,.55])),post('scoutsaucer','vehicles','enemy-ufo-b',[],hover([120,175,.3])),post('raidsaucer','vehicles','enemy-ufo-c-weapon',[],hover([250,290,.35])),
  post('crystals','things','detail-crystal-large',[],cloth([280,320,.3])),post('spawnpad','things','spawn-round'),post('snowpine','nature','snow-detail-tree-large'),post('snowrock','nature','snow-detail-rocks-large'),
  land('grasstile','tile'),land('grassramp','tile-slope'),land('pathtile','tile-straight'),land('pathbend','tile-corner-round'),land('pathcross','tile-crossing'),land('pathfork','tile-split'),land('pathend','tile-end-round'),
  land('rivertile','tile-river-straight'),land('riverbend','tile-river-corner'),land('riverbridge','tile-river-bridge'),land('waterfall','tile-river-waterfall'),
  land('snowtile','snow-tile'),land('snowramp','snow-tile-slope'),land('snowpath','snow-tile-straight'),land('snowbend','snow-tile-corner-round'),land('snowcross','snow-tile-crossing'),
  ground('grassblock','cliff_block_rock'),ground('stoneblock','cliff_block_stone'),ground('cave','cliff_cave_rock'),ground('stonebridge','bridge_stoneRound',90),ground('footbridge','bridge_woodRound',90),ground('islet','platform_grass'),ground('sandbar','platform_beach'),
  garden('oak','tree_oak'),garden('autumnoak','tree_oak_fall',[[15,45,.4]]),garden('poplar','tree_tall'),garden('palmtree','tree_palmDetailedTall'),garden('bentpalm','tree_palmBend'),garden('acacia','tree_plateau'),garden('tallpine','tree_pineTallA_detailed'),
  garden('shrub','plant_bushLarge'),garden('fern','plant_bushDetailed'),garden('cactus','cactus_tall'),garden('bamboo','crops_bambooStageA'),garden('corn','crops_cornStageD',[]),garden('wheat','crops_wheatStageB',[]),garden('carrot','crop_carrot',[]),
  garden('turnip','crop_turnip',[]),garden('melon','crop_melon',[]),garden('tulip','flower_redA',[[330,15,.4]]),garden('poppy','flower_redC',[[330,15,.4]]),garden('violet','flower_purpleC',[[230,290,.3]]),garden('daffodil','flower_yellowC',[[30,50,.5]]),
  garden('toadstools','mushroom_redGroup',[[330,15,.4]]),garden('stump','stump_roundDetailed',[]),garden('tallgrass','grass_leafsLarge'),garden('crag','rock_tallB',[]),garden('monolith','stone_tallF',[]),garden('slab','stone_largeD',[]),
  hero('cleric','Cleric',{idle:['Idle_Weapon',calm],attack:'Staff_Attack',cast:'Spell1'}),hero('monk','Monk',{attack:'Attack',cast:'Attack2',block:['Idle_Attacking',calm]}),
  hero('bowman','Ranger',{idle:['Idle_Weapon',calm],attack:'Bow_Shoot',cast:'Bow_Draw',block:['Idle_Attacking',calm]},[[80,170,.15]]),hero('assassin','Rogue',{attack:'Dagger_Attack',cast:'Dagger_Attack2',block:['Attacking_Idle',calm]},[[335,12,.45]]),
  hero('warrior','Warrior',{idle:['Idle_Weapon',calm],attack:'Sword_Attack',cast:'Sword_Attack2',block:['Idle_Attacking',calm]}),hero('wizard','Wizard',{idle:['Idle_Weapon',calm],attack:'Staff_Attack',cast:'Spell2',block:['Idle_Attacking',calm]},[[205,255,.35]]),
  brute('alien','Alien',[[265,310,.3]]),brute('birdman','Birb',[[205,235,.35]]),brute('ogre','BlueDemon',[[185,220,.3]],armed),brute('warbunny','Bunny',[],armed),brute('cactusman','Cactoro'),brute('devil','Demon',[],armed),brute('dinosaur','Dino',[[320,355,.3]]),brute('fishman','Fish'),brute('frogman','Frog',[[38,55,.6]]),
  brute('mutant','Monkroose'),brute('mushroomking','MushroomKing',[[180,210,.35]]),brute('ninjafighter','Ninja',[],armed),brute('orc','Orc',[],armed),brute('orcchief','Orc_Skull',[],armed),brute('shaman','Tribal'),brute('yeti','Yeti'),
  blob('slime','GreenBlob',[[80,160,.2]],{fresh:[.78,1.15]}),blob('spikyslime','GreenSpikyBlob',[[80,160,.2]],{fresh:[.78,1.15]}),blob('pinkslime','PinkBlob',[[320,355,.3]],{fresh:[.78,1.15]}),blob('mushling','Mushnub',[[180,210,.35]]),blob('mushbrute','Mushnub_Evolved',[[180,210,.35]]),blob('goblin','Orc',[[58,90,.4]]),blob('witchling','Wizard'),blob('piranha','Fish'),blob('snowling','Yeti'),
  blob('alienling','Alien',[[265,310,.3]]),blob('birdling','Birb',[[205,235,.35]]),blob('cactusling','Cactoro'),blob('ninjaling','Ninja'),blob('roundcat','Cat'),blob('rounddog','Dog'),blob('roundhen','Chicken'),
  flyer('bee','Armabee'),flyer('hornet','Armabee_Evolved'),flyer('dragonling','Dragon',[[14,32,.5]]),flyer('dragon','Dragon_Evolved',[[14,32,.5]]),flyer('gargoyle','Goleling',[[58,90,.4]]),flyer('gargoyleking','Goleling_Evolved',[[58,90,.4]]),flyer('shade','Ghost',[[265,325,.2,0]]),flyer('reaper','Ghost_Skull'),
  flyer('djinn','Hywirl',[[270,325,.3]]),flyer('squidwing','Squidle'),flyer('totemspirit','Tribal'),flyer('pigeon','Pigeon'),
  flyer('imp','Demon',[],{clips:{idle:'Flying_Idle'}}),
  animal('horse','Horse'),animal('whitehorse','Horse_White'),animal('donkey','Donkey'),animal('cow','Cow'),animal('bull','Bull'),animal('alpaca','Alpaca'),animal('deer','Deer'),animal('stag','Stag'),
  animal('graywolf','Wolf',beast),animal('redfox','Fox',beast),animal('husky','Husky',beast),animal('shiba','ShibaInu',beast),
  base('archeryhall','Archery_SecondAge_Level2'),base('armory','Barracks_SecondAge_Level1'),base('garrison','Barracks_SecondAge_Level3'),base('farmhouse','Farm_SecondAge_Level1'),base('farmstead','Farm_SecondAge_Level3'),
  base('timberhouse','Houses_SecondAge_1_Level1'),base('stonehouse','Houses_SecondAge_1_Level3'),base('rowhouses','Houses_SecondAge_2_Level3'),base('villa','Houses_SecondAge_3_Level1',{turn:-90}),base('manor','Houses_SecondAge_3_Level3'),
  base('harbor','Port_SecondAge_Level3'),base('granary','Storage_SecondAge_Level1'),base('warehouse','Storage_SecondAge_Level3'),base('chapel','Temple_SecondAge_Level1'),base('cathedral','Temple_SecondAge_Level3'),
  base('fortress','TowerHouse_SecondAge'),base('stagfountain','TownCenter_SecondAge_Level3',{paint:undefined}),base('citywall','WallTowers_SecondAge'),base('citygate','WallTowers_DoorClosed_SecondAge'),base('guardtower','WatchTower_SecondAge_Level1'),
  base('bannertower','WatchTower_SecondAge_Level3'),base('flourmill','Windmill_SecondAge'),base('castleyard','WonderWalls_SecondAge'),base('citadel','Wonder_SecondAge_Level3'),
  base('woodhut','Houses_FirstAge_1_Level3'),base('shack','Houses_FirstAge_2_Level3'),base('longhouse','Barracks_FirstAge_Level1'),base('camphall','Barracks_FirstAge_Level3'),base('woodrange','Archery_FirstAge_Level3'),base('bazaar','Market_FirstAge_Level3'),
  base('dock','Dock_FirstAge'),base('fishingport','Port_FirstAge_Level2'),base('storehouse','Storage_FirstAge_Level2'),base('woodtemple','Temple_FirstAge_Level3'),base('stronghold','TowerHouse_FirstAge'),base('stagshrine','TownCenter_FirstAge_Level3'),
  base('woodwall','WallTowers_FirstAge'),base('woodgate','WallTowers_DoorClosed_FirstAge'),base('woodtower','WatchTower_FirstAge_Level2'),base('lookout','WatchTower_FirstAge_Level3'),base('oldwindmill','Windmill_FirstAge'),base('woodfortress','Wonder_FirstAge_Level3'),
  base('quarry','Mine',{paint:undefined}),yard('woodcrate','Crate'),yard('goldvein','Resource_Gold_1'),yard('goldnuggets','Resource_Gold_3'),yard('rockpile','Resource_Rock_2'),yard('timber','Resource_PineTree_Group_Cut'),
  rough('snowpeak','MountainLarge_Single'),rough('peak','Mountain_Single'),rough('mountains','Mountain_Group_1'),rough('fir','Resource_PineTree',cloth([70,120,.4])),rough('pinewood','Resource_PineTree_Group',cloth([70,120,.4])),
  rough('elm','Resource_Tree1',cloth([70,120,.4])),rough('woodland','Resource_Tree_Group',cloth([70,120,.4])),rough('furrows','Farm_Dirt_Level2'),
  found('canoe','canoe'),found('paddle','canoe_paddle'),found('moai','statue_head',[],{turn:180}),found('stonering','statue_ring'),found('redtent','tent_detailedOpen',[[330,15,.4]]),
]
export {A,S,C,D,M,O}
