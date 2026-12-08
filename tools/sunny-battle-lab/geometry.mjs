// Shared top-down projection and pointer inverse, in world coordinates.
export function makeProjection({width,height}) {
  return Object.freeze({
    screen:(x,y)=>({x:.05+.90*x/width,y:.04+.92*(1-y/height)}),
    world:(x,y)=>({x:(x-.05)*width/.90,y:(1-(y-.04)/.92)*height}),
  });
}
