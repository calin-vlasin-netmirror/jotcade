// Portable geometry for the private Blender service. No project source or scripts.
export type XYZ=[number,number,number]
export type FieldRoot={id:string,name:string,kind:string,p:XYZ,r?:XYZ,s?:XYZ,color?:string,parent?:string}
export type FieldMesh={name:string,pos:string,idx?:string,color?:string,uv?:string,material:string,texture?:boolean,glow?:number,opacity?:number,rough?:number,metal?:number,glaze?:string,pattern?:string}
export type FieldInstance={mesh:number,root?:string,m:number[],tint?:string}
export type FieldCapture={version:2,roots:FieldRoot[],meshes:FieldMesh[],instances:FieldInstance[],ground:string,sky:string,sun:string,ambient:number}
export type FieldJob=FieldCapture&{identity:string}
export const fieldContent='application/x-jotcade-field+gzip'
export const fieldResponse='application/x-jotcade-blend+gzip'
export const fieldLimit=20*1024*1024
export const blendLimit=96*1024*1024
