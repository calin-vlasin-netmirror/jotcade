// A WebGL canvas may be cleared between animation frames. Redraw its last
// scene synchronously on capture without advancing gameplay or retaining
// the drawing buffer for every frame.
export const redrawForCapture=new WeakMap<HTMLCanvasElement,()=>void>()
