/** True when the browser can render the 3D map (WebGL2 or WebGL). */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

// Avoid software WebGL for the city layer. Keep the lightweight HTML mascots.
let hardware:boolean|undefined;
export function fastWebGL2():boolean {
  if(hardware!==undefined) return hardware;
  if(typeof WebGL2RenderingContext==='undefined') return false;
  try {
    const gl=document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:true});
    hardware=!!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return hardware;
  } catch { return false; }
}
