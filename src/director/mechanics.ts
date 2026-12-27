/** Observable rules chosen from the creator's brief before generating code. */
export const MAX_MECHANICS=12
export const MAX_MECHANIC_QUOTE=240
export const MAX_MECHANIC_RULE=160
export const mechanicOperators=['lt','lte','eq','gte','gt'] as const
export const proofControls=['any','left','right','up','down','a','b','c','tap'] as const
export const mechanicControls=[...proofControls,'idle'] as const
export const stateEffects=['increase','decrease','change'] as const
const effects=[...stateEffects,'blocked','won','lost','cycle'] as const
export type Mechanic={
  quote:string
  rule:string
  effect:typeof effects[number]
  control:typeof mechanicControls[number]
  field:string
  /** A creator-specified threshold on the actual state at victory or defeat. */
  condition?:{field:string,op:typeof mechanicOperators[number],value:number}
}

// Same scalar paths as Creative interaction checks, without pulling the
// simulator into the design reader. Endings have their own field below.
export const mechanicFieldPattern=String.raw`^(score|stage|s\.[A-Za-z_]\w*(\.[A-Za-z_]\w*|\[(0|[1-9][0-9]{0,3})\])*)$`
const fieldName=new RegExp(mechanicFieldPattern)
function text(value:unknown,limit:number){
  return typeof value==='string'&&value.trim().length>0&&value.length<=limit&&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)
}
function statePath(field:unknown){
  if(typeof field!=='string'||field.length>80||!fieldName.test(field))return false
  const path=field.split(/[.[]/)
  return path.length<=25&&path.every(key=>key!=='prototype'&&!Object.hasOwn(Object.prototype,key))
}
function validCondition(condition:Mechanic['condition']){
  return !!condition&&typeof condition==='object'&&!Array.isArray(condition)&&Object.keys(condition).length===3&&
    ['field','op','value'].every(key=>Object.hasOwn(condition,key))&&statePath(condition.field)&&
    mechanicOperators.includes(condition.op)&&Number.isFinite(condition.value)&&Math.abs(condition.value)<=Number.MAX_SAFE_INTEGER
}
function validMechanic(value:unknown):value is Mechanic{
  if(!value||typeof value!=='object'||Array.isArray(value))return false
  const conditional=Object.hasOwn(value,'condition')
  if(Object.keys(value).length!==(conditional?6:5)||
    !['quote','rule','control','effect','field'].every(key=>Object.hasOwn(value,key)))return false
  const {quote,rule,control,effect,field,condition}=value as Mechanic
  if(!text(quote,MAX_MECHANIC_QUOTE)||!text(rule,MAX_MECHANIC_RULE)||
    !mechanicControls.includes(control)||!effects.includes(effect))return false
  if(effect==='won'||effect==='lost')return field===effect&&(!conditional||validCondition(condition))
  if(effect==='cycle'&&control!=='idle'||effect==='blocked'&&control==='idle')return false
  return !conditional&&statePath(field)
}
export function isMechanics(value:unknown):value is Mechanic[]{
  if(!Array.isArray(value)||!value.length||value.length>MAX_MECHANICS)return false
  const rules=new Set<string>()
  for(const item of value){
    if(!validMechanic(item))return false
    rules.add(item.rule.trim().toLowerCase().replace(/\s+/g,' '))
  }
  return rules.size===value.length
}
