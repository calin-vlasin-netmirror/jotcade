import {afterEach} from 'vitest'

// A row of long tests without a pause keeps the worker from hearing the answers
// of the main process. After a minute vitest then calls the whole run failed,
// although every test passed. Taken here, before a test can put in a fake clock.
const pause=setImmediate
afterEach(()=>new Promise<void>(done=>{pause(done)}))
