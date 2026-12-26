import ai, { StagingQuota } from '../staging/ai'
import { type Bindings, productionBindings, unavailable } from './isolation'

export class ProductionQuota extends StagingQuota {
  constructor(ctx:ConstructorParameters<typeof StagingQuota>[0],env:Bindings) {
    super(ctx,productionBindings('ai',env))
  }
}

export default {
  async fetch(req:Request,env:Bindings) {
    try {
      const bindings = productionBindings<Parameters<typeof ai.fetch>[1]>('ai',env)
      if(new URL(req.url).origin !== 'https://ai.internal')return new Response(null,{status:404})
      return await ai.fetch(req,bindings)
    } catch {return unavailable()}
  }
}
