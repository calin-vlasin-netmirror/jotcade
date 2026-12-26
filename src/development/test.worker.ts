import {checkAll} from './check'
self.onmessage=({data:{project,tests}})=>self.postMessage(checkAll(project,tests))
