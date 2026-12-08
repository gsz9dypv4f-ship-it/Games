// A reversible presentation map. Simulation still uses the canonical 29×52 arena.
export const X=[[0,0],[5.8,.122],[14.5,.5],[23.2,.875],[29,1]];
export const Y=[[0,1],[4.75,.975],[10.2,.865],[25,.556],[26,.53],[27,.504],[41.8,.264],[47.25,.157],[52,0]];
function interpolate(v, points) {
  for(let i=1;i<points.length;i++){
    const [a,p]=points[i-1],[b,q]=points[i];
    if(v>=a&&v<=b)return p+(q-p)*(v-a)/(b-a);
  }
  return v<points[0][0]?points[0][1]:points.at(-1)[1];
}
const inverse=points=>points.map(([x,y])=>[y,x]).sort((a,b)=>a[0]-b[0]);
const IX=inverse(X),IY=inverse(Y);
export const screen=(x,y)=>({x:interpolate(x,X),y:interpolate(y,Y)});
export const world=(x,y)=>({x:interpolate(x,IX),y:interpolate(y,IY)});
