import type {GameDesign} from '../../src/director/types'

type Schema={properties:Record<string,unknown>}
const refusal=/Return unsupported when an explicit [^.]*cannot be expressed here\. Never drop or replace an explicit fact\./

/**
 * What a base is asked for. In a complex order the plan already decided that
 * the core fits, and a second step writes what the base lacks. A refusal here
 * would throw the tested base away because of a rule that belongs to that step.
 */
export function baseStep<T extends Schema>(schema:T,guide:readonly string[],design:GameDesign):{schema:T;guide:string[];input:object}{
  const [first,later]=design.steps
  if(!later)return {schema,guide:[...guide],input:{design}}
  const text=guide.join('\n')
  if(!refusal.test(text))throw Error('The base guide has no rule for refusals')
  return {
    schema:{...schema,properties:{...schema.properties,result:{type:'string',enum:['game','unsafe','rights']}}},
    guide:text.replace(refusal,'This is step one of two: the complete game on the base. laterStep is written afterwards by other code that can add whole systems, so leave its systems out and express every other explicit fact of the request as closely as the base allows. Choose names, figures, counts and numbers that prepare the later step. Never promise a later system in a visible text.').split('\n'),
    input:{design:{...design,steps:[first]},laterStep:{title:later.title,prompt:later.prompt}},
  }
}
