import {Matrix4,Vector3} from 'three/webgpu';
export interface BrassBindSocket { index:number; point:readonly [number,number,number] }
type SampleAffine=(out:Matrix4,data:Float32Array,bones:number,bone:number,row:number,previous:number,weight:number)=>boolean;
export interface BrassRenderSkin { data:Float32Array; bones:number; row:number; previous:number; previousWeight:number; rootScanM:Matrix4 }
/** Resolve the bell from the exact same 3x4 bone row and actor matrix currently sent to packSkin.
 * Supply the real game sampleSkinAttachment function. Use the metadata only for the verified asset SHA.
 * Points are already normalized bind-space: do not multiply by another inverse bind.
 * Cache the three resulting world positions per live caster in UnitRenderer at writeSkin time. */
export class BrassBellPose {
 private readonly scratch=new Matrix4();
 constructor(private readonly sample:SampleAffine) {}
 project(out:Vector3,socket:BrassBindSocket,pose:BrassRenderSkin):boolean {
  if(!this.sample(this.scratch,pose.data,pose.bones,socket.index,pose.row,pose.previous,pose.previousWeight))return false;
  out.set(socket.point[0],socket.point[1],socket.point[2]).applyMatrix4(this.scratch).applyMatrix4(pose.rootScanM);
  return Number.isFinite(out.x)&&Number.isFinite(out.y)&&Number.isFinite(out.z);
 }
}
