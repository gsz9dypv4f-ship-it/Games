import * as THREE from 'three/webgpu';
import { attribute, float, fract, hash, normalView, positionGeometry, positionViewDirection, smoothstep } from 'three/tsl';

const FIELD = 'snapErosion';
const fields = new WeakMap<THREE.InstancedMesh, THREE.InstancedBufferAttribute>();
/** Same pose/mesh, no transparency sorting or duplicate model draw. Cut finer
 *  ash holes starting on the receding face (silhouette) and advancing inward. */
export function snapDissolveMaterial(material: THREE.NodeMaterial) {
  const progress = attribute(FIELD, 'float');
  const edge = float(1).sub(normalView.dot(positionViewDirection).abs().saturate());
  // Stable in the bind geometry while the scene/camera moves.
  const p = positionGeometry.mul(32).floor();
  const coarse = hash(p.x.add(p.y.mul(89)).add(p.z.mul(617)));
  const fine = hash(fract(positionGeometry.x.mul(238)).mul(173).add(p.z.mul(67)));
  const bias = coarse.mul(.54).add(fine.mul(.16)).add(edge.mul(.30));
  material.opacityNode = smoothstep(-.025,.025,float(1.07).sub(progress.mul(1.14)).sub(bias));
  material.alphaTest = .5;
}

/** Instance-data wrapper: share position/index/etc. with the immutable cached
 *  source. Only the one-float erosion buffer belongs to this draw. */
export function snapDissolveGeometry(base: THREE.BufferGeometry, capacity: number, own?: THREE.InstancedBufferAttribute) {
  const g = new THREE.BufferGeometry();
  g.index = base.index;
  g.attributes = { ...base.attributes };
  g.morphAttributes = base.morphAttributes;
  g.morphTargetsRelative = base.morphTargetsRelative;
  g.groups = base.groups;
  g.drawRange = base.drawRange;
  g.boundingBox = base.boundingBox;
  g.boundingSphere = base.boundingSphere;
  const attr = own ?? new THREE.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute(FIELD,attr);
  return { geometry:g, attr };
}
export function bindSnapDissolve(mesh: THREE.InstancedMesh, attr:THREE.InstancedBufferAttribute) { fields.set(mesh,attr); }
export function snapDissolveAt(mesh: THREE.InstancedMesh, i:number, k:number) {
  const a=fields.get(mesh);
  if(a && a.getX(i)!==k){a.setX(i,k);a.needsUpdate=true;}
}
