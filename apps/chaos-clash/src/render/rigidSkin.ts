export interface SkinWeights {
  count:number;
  getX(index:number):number;
  getY(index:number):number;
  getZ(index:number):number;
  getW(index:number):number;
}
/** An exact test; nearly rigid skin weights stay on the four-weight path. */
export function isRigidSkin(w:SkinWeights|null|undefined) {
  if(!w||!w.count)return false;
  for(let i=0;i<w.count;i++) if(w.getX(i)!==1||w.getY(i)!==0||w.getZ(i)!==0||w.getW(i)!==0)return false;
  return true;
}
