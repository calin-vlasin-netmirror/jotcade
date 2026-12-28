import assert from 'node:assert/strict'

// These smoke builds start with an empty account. A step saves one playable
// draft or verifies an earlier checkpoint in place. A changed repair may append.
export function verifiedSteps(job,game,history){
  assert.equal(job.status,'complete')
  assert.equal(game.id,job.projectId)
  assert(!game.live&&!game.reviewPending)
  assert.equal(job.playableVersion,undefined)
  assert.equal(job.index,job.design.steps.length)
  assert.equal(job.milestones.length,job.index)
  assert(job.index>0)
  for(const v of [game.verifiedVersion,history.verifiedVersion,job.version,job.currentVersion,job.verifiedVersion]){
    assert.equal(v,game.version)
  }
  const all=[...history.versions].sort((a,b)=>a.version-b.version)
  assert.equal(all.length,game.version)
  all.forEach((v,i)=>assert.equal(v.version,i+1))
  let previous=0
  const approved=job.milestones.map(({version,repaired,intermediateVersion,verificationOnly})=>{
    if(intermediateVersion!==undefined){
      assert(repaired&&Number.isInteger(intermediateVersion))
      assert(intermediateVersion>previous&&intermediateVersion<=previous+2&&intermediateVersion<=version)
      previous=intermediateVersion
    }
    if(verificationOnly)assert(version===previous&&previous>0,'A verification must reference the last tested revision')
    else assert(version===previous+1||version===previous+2&&repaired===true,'Unexpected revision between verified steps')
    const current=all[version-1]
    assert(current)
    if(version===previous+2){
      const draft=all[previous]
      assert.notDeepEqual([current.config,current.art],[draft.config,draft.art],'Unchanged draft must be verified in place')
    }
    previous=version
    return current
  })
  assert.equal(previous,game.version)
  assert.deepEqual(approved.at(-1).config,game.config)
  assert.equal(approved.at(-1).art,game.art)
  return approved
}
