import site, { StudioStore, ArenaRoom, DuoRoom, RecoveryDrill } from '../staging/site'
import { type Bindings, productionBindings, unavailable } from './isolation'

// Separate SQLite namespaces, even when using the same application logic.
export class ProductionStudio extends StudioStore {
  constructor(ctx:ConstructorParameters<typeof StudioStore>[0],env:Bindings) {
    super(ctx,productionBindings('site',env))
  }
}
export class ProductionArena extends ArenaRoom {
  constructor(ctx:ConstructorParameters<typeof ArenaRoom>[0],env:Bindings) {
    super(ctx,productionBindings('site',env))
  }
}
export class ProductionDuo extends DuoRoom {
  constructor(ctx:ConstructorParameters<typeof DuoRoom>[0],env:Bindings) {
    super(ctx,productionBindings('site',env))
  }
}
export class ProductionDrill extends RecoveryDrill {
  constructor(ctx:ConstructorParameters<typeof RecoveryDrill>[0],env:Bindings) {
    super(ctx,productionBindings('site',env))
  }
}

const disabled = /^\/api\/(?:billing|player\/(?:membership|sponsors?|store)|games\/(?:exchange|sponsors|connect|payouts|refund)|market)(?:\/|$)/
export default {
  async scheduled(event:unknown,env:Bindings) {
    await site.scheduled(event,productionBindings<Parameters<typeof site.scheduled>[1]>('site',env))
  },
  async fetch(req:Request,env:Bindings,ctx?:Parameters<typeof site.fetch>[2]) {
    try {
      const bindings = productionBindings<Parameters<typeof site.fetch>[1]>('site',env)
      if(disabled.test(new URL(req.url).pathname))return new Response(null,{status:404})
      // With the context, work whose page closes meanwhile is still finished.
      return await site.fetch(req,bindings,ctx)
    } catch {return unavailable()}
  }
}
