export const recipes = [
  {name:'Cookies', price:4, yield:4, cost:[1,1,0], steps:['mix','bake','display']},
  {name:'Croissant', price:6, yield:3, cost:[2,1,0], steps:['mix','fold','bake','display']},
  {name:'Bolo de morango', price:8, yield:4, cost:[1,1,1], steps:['mix','bake','frost','display']}
] as const
export const ingredients=['Farinha','Manteiga','Morangos']
export const tools = {
  mix:{label:'Misturar', seconds:2, place:1},
  fold:{label:'Modelar', seconds:2, place:1},
  bake:{label:'Assar', seconds:6, place:2},
  frost:{label:'Cobrir e cortar', seconds:2, place:1},
  display:{label:'Expor', seconds:0, place:3}
}
export type Step=keyof typeof tools
export type Point={x:number,y:number}
export const spots=[
  {x:52,y:84},{x:180,y:84},{x:308,y:84},{x:180,y:198},
  {x:68,y:293},{x:292,y:293},{x:68,y:411},{x:292,y:411}
]
export const stops=spots.map(({x,y},i)=>i<4?{x,y:i===3?157:131}:{x:x<180?128:232,y})
export const door={x:180,y:489}
export function path(from:Point,to:Point){
  const route:Point[]=[]
  // The counter divides kitchen and dining area. Cross at either end.
  if((from.y<198)!==(to.y<198)){
    const x=from.x+to.x<=360?36:324
    const down=from.y<198
    if(!down && from.y>245) route.push({x:from.x,y:245})
    route.push({x,y:down?149:245},{x,y:down?245:149})
    if(down && to.y>245) route.push({x:to.x,y:245})
  }
  route.push({...to})
  return route
}
export function walk(p:Point,route:Point[],distance:number){
  while(route.length){
    const dx=route[0].x-p.x,dy=route[0].y-p.y,d=Math.hypot(dx,dy)
    if(distance<d){p.x+=dx*distance/d;p.y+=dy*distance/d;return}
    distance-=d
    Object.assign(p,route.shift())
  }
}
