import assert from 'node:assert/strict'

// Tests for manual settings and single generations must never submit the
// autonomous action when an eligible staging account has a prompt.
export async function openCreateOptions(page){
  await page.getByRole('button',{name:/^(?:Create game|More options)$/}).click()
  await page.getByRole('dialog',{name:'Create game'}).waitFor()
}

// Keep one-shot tests and metered benchmarks on the single-generation path.
// Selecting the mode must not submit the prompt or start a cloud job.
export async function chooseQuickBuild(page){
  const quick=page.getByTestId('quick-build')
  if(!await quick.isVisible())return
  await quick.click()
  await page.getByTestId('use-developer').waitFor()
}

export async function chooseGameType(page,name){
  await page.getByTestId('game-type').click()
  const dialog=page.getByRole('dialog',{name:'Game type',exact:true})
  await dialog.getByRole('button',{name,exact:true}).click()
  await dialog.waitFor({state:'hidden'})
}

export async function assertCreativeFormat(page,format){
  const type=page.getByTestId('game-type')
  await type.waitFor()
  assert.equal(await type.getAttribute('data-mode'),'creative')
  assert.equal(await type.getAttribute('data-format'),format)
}

async function studioTools(page){
  await page.getByTestId('studio-tools').click()
  const dialog=page.getByRole('dialog',{name:'Studio tools',exact:true})
  await dialog.waitFor()
  return dialog
}

export async function openStudioTool(page,button){
  const dialog=await studioTools(page)
  await dialog.locator(button).click()
  await dialog.waitFor({state:'hidden'})
}

export async function checkStudioTool(page,button){
  const dialog=await studioTools(page)
  await dialog.locator(button).waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
}

// The moment at which a paused game rests. The last step before a pause can
// still be on its way from the game's worker, and it is shown and saved too.
export async function restingTick(page){
  const game=page.getByTestId('game')
  for(let tick=await game.getAttribute('data-tick');;){
    await page.waitForTimeout(500)
    const next=await game.getAttribute('data-tick')
    if(next===tick)return Number(tick)
    tick=next
  }
}
