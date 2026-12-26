import assert from 'node:assert/strict'

export const equipPrompt='Adaugă la Giovanni power-ups, arme și abilități speciale, double jump și dash.'
export const swapPrompt='Schimbă arma în bumerang în nivelul 15.'
export const shopPrompt='Adaugă la Giovanni un inventar, un shop și upgrade-uri pe care să le cumpăr cu monedele colectate.'
export const removeShop='Scoate magazinul și inventarul din Giovanni.'
export const questPrompt='Adaugă la Giovanni NPC-uri cu care să pot discuta, misiuni și recompense.'
export const removeQuests='Scoate NPC-urile și misiunile din Giovanni.'
export function guarded(base){
  return {...base,stages:base.stages.map((s,i)=>({...s,enemies:true,moving:true,...((i+1)%5?{}:{boss:true})}))}
}
export function equipped(base){
  return {...base,stages:base.stages.map(s=>({...s,powerups:'both',weapon:'blaster',doubleJump:true,dash:true}))}
}
export function checkKit(campaign,base){
  assert.deepEqual(campaign.stages,equipped(base).stages)
}

// Exercise real controls, observing the HUD rendered from the simulation worker.
export async function checkActions(page,touch=false){
  const press=(name,key)=>touch ? page.getByRole('button',{name,exact:true}).tap() : page.keyboard.press(key)
  const spent=name=>page.locator('[data-ability="'+name+'"][data-ready="false"]').waitFor({timeout:3000})
  await page.getByTestId('ability-hud').waitFor()
  await press('Jump','Space')
  const tick=Number(await page.getByTestId('game').getAttribute('data-tick'))
  await page.waitForFunction(tick=>Number(document.querySelector('canvas[data-tick]')?.dataset.tick)>tick+3,tick)
  await press('Jump','Space')
  await spent('doubleJump')
  await press('Fire','f')
  await spent('weapon')
  await press('Dash','Shift')
  await spent('dash')
}
