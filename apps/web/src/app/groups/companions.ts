import type { Player } from './player';

export type Buddy='tomato'|'fries'|'pepper'|'dragon';
export function companions(items:Player['items']){
  const steps=[items.length,items.filter(i=>i.visited).length,items.filter(i=>i.reviewed).length,
    items.filter(i=>i.reviewed && i.visited).length];
  return (['tomato','fries','pepper','dragon'] as const).map((id,i)=>{
    const need=i===3?3:1;
    const count=Math.min(steps[i]!,need);
    return {id,count,need,open:count===need};
  });
}

// The browser handles the coordinates only for this one opt-in check.
// A visit is a self-reported cosmetic achievement, never a payment or score.
export function visitCheck(lat:number,lng:number,coords:Pick<GeolocationCoordinates,'latitude'|'longitude'|'accuracy'>){
  if(!(coords.accuracy>=0 && coords.accuracy<=100))return 'imprecise';
  const r=Math.PI/180;
  const a=Math.sin((coords.latitude-lat)*r/2)**2+Math.cos(lat*r)*Math.cos(coords.latitude*r)*Math.sin((coords.longitude-lng)*r/2)**2;
  return 12742000*Math.asin(Math.sqrt(a))<=150 ? 'ok':'far';
}
export function locateOnce(lat:number,lng:number):Promise<string>{
  return new Promise(resolve=>{
    if(!navigator.geolocation)return resolve('unavailable');
    navigator.geolocation.getCurrentPosition(p=>resolve(visitCheck(lat,lng,p.coords)),
      e=>resolve(e.code===1?'denied':'unavailable'),{enableHighAccuracy:true,timeout:10000,maximumAge:0});
  });
}
