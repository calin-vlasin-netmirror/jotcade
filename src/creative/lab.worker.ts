import {runLab,type Job} from './lab'

self.onmessage=({data}:MessageEvent<Job>)=>{
  try{self.postMessage(runLab(data))}catch{self.postMessage(null)}
}
