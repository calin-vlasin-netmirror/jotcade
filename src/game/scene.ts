import * as Phaser from 'phaser'
import { START_X, step, TICK_RATE, type Input, type Run } from './engine'
import { createShowcaseCast } from './showcaseFox'
import { createShowcaseStage } from './showcaseStage'
import type { LoadedArtwork } from '../loadArtwork'
import { drawScenery, heroPose, spriteCrop } from '../game2d/custom-art'

type Hooks = { ready: () => void; frame: () => void; fail: (reason: string) => void }
const WIDTH = 960
const HEIGHT = 540
const TICK = 1000 / TICK_RATE

// Repeating two-pixel tiles. The illuminated ridge is exactly the collision surface.
function makeRoof(scene: Phaser.Scene, night: boolean, platform?: HTMLImageElement) {
  const surface = scene.textures.createCanvas('tile', 192, 192)!
  const ctx = surface.getContext()
  const area=platform && spriteCrop(platform)
  if(platform && area){
    ctx.fillStyle='#160d24'
    ctx.fillRect(0,12,192,180)
    ctx.drawImage(platform,area.x,area.y,area.w,area.h,0,0,192,Math.min(192,Math.max(38,192*area.h/area.w)))
    surface.refresh()
    return true
  }
  ctx.scale(2, 2)
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const palette = night
    ? ['#151332', '#233062', '#234886', '#316dab', '#47abd0', '#9cf9ff']
    : ['#24102c', '#491733', '#77243b', '#ad373c', '#e4653e', '#ffc565']
  rect(0, 0, 96, 96, palette[0])
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 9; col++) {
      const y = 4 + row * 8
      const shade = (row * 3 + col * 7) % 5 === 0 ? 1 : 0
      for (let line = 0; line < 8; line++) {
        const x = col * 12 - Math.floor(line / 2) - (row * 4 % 12)
        rect(x, y + line, 11, 1, palette[1])
        if (line < 7) rect(x + 1, y + line, 10, 1, palette[2 + shade])
        if (line < 5) rect(x + 2, y + line, 5, 1, palette[3])
        if (line < 4) rect(x + 3, y + line, 2, 1, palette[4 - shade])
      }
    }
  }
  for (let x = 0; x < 96; x += 16) {
    rect(x, 0, 15, 6, palette[0])
    rect(x, 0, 15, 5, palette[3])
    rect(x, 0, 15, 3, palette[4])
    rect(x, 0, 15, 1, palette[5])
    rect(x, 1, 2, 3, palette[5])
    rect(x, 45, 12, 32, palette[1])
    rect(x + 3, 47, 8, 20, palette[2])
  }
  rect(0, 44, 96, 3, palette[0])
  rect(0, 44, 96, 1, palette[2])
  for (let x = 12; x < 96; x += 48) {
    rect(x - 2, 50, 24, 36, palette[0])
    rect(x + 2, 48, 16, 2, palette[0])
    for (const dx of [3, 11]) {
      rect(x + dx, 52, 6, 9, '#ffac47')
      rect(x + dx, 54, 6, 7, '#ffd96a')
      rect(x + dx, 63, 6, 13, '#ffbc58')
    }
  }
  surface.refresh()
}

export function mount(parent: HTMLElement, run: Run, art: number | undefined, input: () => Input, hooks: Hooks, artwork:LoadedArtwork={}, showcase?:string, atmosphere?:import('../artKits').ArtKit['atmosphere']) {
  let disposed = false
  let failed = false
  const hero=artwork.hero && spriteCrop(artwork.hero,0)?artwork.hero:undefined
  const pickup=artwork.pickup && spriteCrop(artwork.pickup)
  const hasArt=Object.keys(artwork).length>0
  const reduced = atmosphere==='quiet' || matchMedia('(prefers-reduced-motion: reduce)').matches
  class Rooftops extends Phaser.Scene {
    private animatedStage?:()=>void
    private accumulated = 0
    private fox!: Phaser.GameObjects.Image
    private backdrop!: Phaser.GameObjects.Image
    private shadow!: Phaser.GameObjects.Ellipse
    private gold: Phaser.GameObjects.Image[] = []
    private sparkles!: Phaser.GameObjects.Graphics
    private bursts: { x: number; y: number; start: number }[] = []

    preload() {
      this.load.once('loaderror', (file: Phaser.Loader.File) => {
        failed = true
        hooks.fail('Missing game asset (' + file.key + '). Check your connection.')
      })
      if(showcase){
        this.load.image('sky','/art/showcase-'+showcase+'.webp')
        return
      }
      if(!hero)this.load.image('fox', '/art/fox.webp')
      if(!artwork.background)this.load.image('sky', art === undefined ? '/art/sunset.webp' : '/art/worlds.webp')
      if(!pickup)this.load.svg('coin', '/art/coin.svg', { width: 48, height: 60 })
    }
    create() {
      if (failed || disposed) return
      if(hasArt||showcase)this.game.canvas.style.imageRendering='auto'
      if(showcase){
        const sky=createShowcaseStage(this,run,reduced,art,atmosphere)
        const actors=createShowcaseCast(this,run,reduced,art)
        this.animatedStage=()=>{sky();actors()}
        this.draw()
        hooks.ready()
        return
      }
      const width=art===undefined?1200:1090
      if(artwork.background || artwork.decoration){
        const layer=this.textures.createCanvas('scenery',width,610)!
        const ctx=layer.getContext()
        if(!artwork.background){
          const sky=this.textures.get('sky').getSourceImage() as HTMLImageElement
          if(art===undefined)ctx.drawImage(sky,0,0,width,610)
          else ctx.drawImage(sky,(art%2)*836+2,Math.floor(art/2)*470+2,832,466,0,0,width,610)
        }
        // Decorations sit above the first roof, not underneath the course.
        drawScenery(ctx,artwork,width,610,run.roofs[0].y)
        layer.refresh()
        this.backdrop=this.add.image(0,0,'scenery').setOrigin(0).setScrollFactor(0)
      }else{
        const sky = this.textures.get('sky')
        if (art !== undefined) sky.add('view', 0, (art % 2) * 836 + 2, Math.floor(art / 2) * 470 + 2, 832, 466)
        this.backdrop = this.add.image(0, 0, 'sky', art === undefined ? undefined : 'view')
          .setOrigin(0).setScrollFactor(0).setDisplaySize(width, 610)
      }
      this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x19112b, .1).setOrigin(0).setScrollFactor(0)
      this.add.rectangle(0, 408, WIDTH, 132, 0x130d27, .63).setOrigin(0).setScrollFactor(0)
      const customRoof=makeRoof(this, art === 2, artwork.platform)
      for (const [index, roof] of run.roofs.entries()) {
        this.add.tileSprite(roof.x, roof.y, roof.end - roof.x, 192, 'tile').setOrigin(0)
        if(customRoof)continue
        this.add.rectangle(roof.x, roof.y + 4, 6, 180, 0x160d24, .65).setOrigin(0)
        this.add.rectangle(roof.end - 6, roof.y + 4, 6, 180, 0x160d24, .8).setOrigin(0)
        const detail = this.add.graphics()
        // A high-contrast ridge and ivy stay below the collision plane.
        detail.fillStyle(0xfff2b2).fillRect(roof.end - 40, roof.y, 40, 5)
        for (let vine = 0; vine < 4; vine++) {
          const x = roof.end - 20 - vine * 11
          const length = 3 + (index * 5 + vine * 3) % 7
          for (let leaf = 0; leaf < length; leaf++) {
            const y = roof.y + 13 + leaf * 8
            const side = leaf % 2 ? 4 : -4
            detail.fillStyle(0x172039).fillRect(x + side - 2, y, 14, 13)
            detail.fillStyle(art === 2 ? 0x116070 : 0x456130).fillRect(x + side, y, 10, 9)
            detail.fillStyle(art === 2 ? 0x409a97 : 0x99a032).fillRect(x + side, y, 6, 4)
          }
        }
      }
      const floor = run.roofs.at(-1)!.y
      this.add.rectangle(run.finishX, floor, 8, 208, 0xffebbf).setOrigin(.5, 1)
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
        this.add.rectangle(run.finishX + 4 + i * 14, floor - 208 + j * 14, 14, 14,
          (i + j) % 2 ? 0x140c2c : 0xd1ff51).setOrigin(0)
      }
      this.shadow = this.add.ellipse(0, 0, 83, 11, 0x210c22, .52)
      if(pickup && artwork.pickup){
        const image=this.textures.addImage('coin',artwork.pickup)!
        image.add('trim',0,pickup.x,pickup.y,pickup.w,pickup.h)
      }
      this.gold = run.coins.map(c => this.add.image(c.x, c.y, 'coin',pickup?'trim':undefined))
      this.sparkles = this.add.graphics()
      if(hero){
        const sheet=this.textures.addImage('fox',hero)!
        for(const i of [0,1,2]){
          const {x,y,w,h}=spriteCrop(hero,i)!
          sheet.add(i,0,x,y,w,h)
        }
        this.fox=this.add.image(START_X,run.y,'fox',0).setOrigin(.5,1)
      }else{
        const sheet = this.textures.get('fox')
        // Atlas frames are aligned at the hips and bottom paw.
        const frames = [[65, 115, 645, 305], [840, 125, 616, 311], [109, 597, 585, 290], [850, 600, 605, 309]]
        frames.forEach(([x, y, w, h], i) => sheet.add(i, 0, x, y, w, h))
        this.fox = this.add.image(START_X, run.y, 'fox', 0).setScale(.2).setOrigin(.63, 1)
      }
      this.draw()
      hooks.ready()
    }
    private draw() {
      const scroll = run.x - START_X
      this.cameras.main.setScroll(scroll, 0)
      if(this.animatedStage)return this.animatedStage()
      this.backdrop.x = -Math.round((scroll / (run.finishX - START_X)) * (this.backdrop.displayWidth - WIDTH))
      const cycle = [0, 1, 2, 3]
      if(hero){
        this.fox.setFrame(run.grounded?heroPose(run.tick/2,1,0,false):2)
        this.fox.setScale(Math.min(116/this.fox.width,72/this.fox.height))
      }else this.fox.setFrame(run.grounded ? cycle[Math.floor(run.tick / 5) % 4] : 0)
      this.fox.setPosition(run.x, run.y + 2)
      this.shadow.setVisible(run.grounded).setPosition(run.x, run.y + 3)
      for (const [i, coin] of run.coins.entries()) {
        const item = this.gold[i]
        if (coin.collected) {
          if (item.visible && !reduced) this.bursts.push({ x: coin.x, y: coin.y, start: run.tick })
          item.setVisible(false)
        } else if (coin.x - scroll >= -24 && coin.x - scroll < WIDTH + 24) {
          const t = run.tick * .1 + i
          if(pickup)item.setScale(38/Math.max(pickup.w,pickup.h))
          else item.setDisplaySize(reduced ? 30 : 25 + 6 * Math.cos(t), 38)
          if (!reduced) item.y = coin.y + 2 * Math.sin(t)
        }
      }
      this.sparkles.clear()
      this.bursts = this.bursts.filter(b => run.tick - b.start < 16)
      for (const burst of this.bursts) {
        const age = (run.tick - burst.start) / 16
        for (let k = 0; k < 6; k++) {
          const theta = k * Math.PI / 3
          this.sparkles.fillStyle(k % 2 ? 0xffffc8 : 0xffcf42, 1 - age)
            .fillRect(burst.x + Math.cos(theta) * age * 42, burst.y + Math.sin(theta) * age * 42 - age * 28, 6, 6)
        }
      }
    }
    update(_time: number, delta: number) {
      if (failed || disposed || run.status !== 'running') return
      this.accumulated += Math.min(delta, 100)
      if (this.accumulated < TICK) return
      const before = run.tick
      while (this.accumulated >= TICK && run.status === 'running') {
        const buttons = input()
        step(run, buttons)
        buttons.jump = false
        this.accumulated -= TICK
      }
      if (run.tick > before) {
        this.draw()
        hooks.frame()
      }
    }
  }
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent, width: WIDTH, height: HEIGHT, scene: Rooftops,
    banner: false, audio: { noAudio: true }, pixelArt: !hasArt && !showcase, backgroundColor: '#141023',
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    fps: { target: 60, smoothStep: false },
  })
  return () => { disposed = true; game.destroy(true) }
}
