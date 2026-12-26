import {backdropKinds} from './creative/free/api'
import {lighthouse,shipPaints,timeLimits} from './creative/free/lighthouse'

// Cache invalidation only. A change to the project or the order of the
// controls needs a fresh capture before static previews can be used again.
const description=JSON.stringify([lighthouse,backdropKinds,shipPaints,timeLimits])
let revision=0
for(let i=0;i<description.length;i++)revision=(Math.imul(revision,31)+description.charCodeAt(i))>>>0
export const previewKey=revision.toString(36)
