import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { isAlternatePalette } from '../accessibility';
import { sampleSkinAttachment } from './skinAttachment';

const CAP = 8;
const assetURL = () => ((import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/')) + 'models/evolution/scrap-bulwark';
type ArmorAsset = { geometry: THREE.BufferGeometry; maps: [THREE.Texture, THREE.Texture, THREE.Texture] };

export async function prepareScrapBulwark(url = assetURL()): Promise<ArmorAsset | null> {
  let geometry: THREE.BufferGeometry | undefined;
  let invalid = false;
  try {
    const gltf = await new GLTFLoader().loadAsync(`${url}.glb`);
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
      if (!(o as THREE.Mesh).isMesh) return;
      const mesh = o as THREE.Mesh;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const maps = new Set<THREE.Texture>();
      for (const m of materials) {
        const map = (m as THREE.MeshStandardMaterial).map;
        if (map) maps.add(map);
        m.dispose();
      }
      for (const map of maps) map.dispose();
      if (geometry || mesh.userData.runtime_binding !== 'forearm.L' || !mesh.geometry.index
          || mesh.geometry.index.count > 3000 || materials.length !== 1) {
        invalid = true;
        mesh.geometry.dispose();
        return;
      }
      geometry = mesh.geometry.applyMatrix4(mesh.matrixWorld);
    });
    if (!geometry || invalid) { geometry?.dispose(); return null; }
    const loader = new THREE.TextureLoader();
    const ready = await Promise.allSettled(['blue', 'red', 'amber'].map(color => loader.loadAsync(`${url}-${color}.png`)));
    const maps = ready.flatMap(r => r.status === 'fulfilled' ? [r.value] : []);
    if (maps.length !== 3) { for (const map of maps) map.dispose(); geometry.dispose(); return null; }
    for (const map of maps) {
      map.colorSpace = THREE.SRGBColorSpace; map.flipY = false;
      map.generateMipmaps = false;
      map.minFilter = map.magFilter = THREE.NearestFilter;
    }
    return { geometry, maps: [maps[0], maps[1], maps[2]] };
  } catch { geometry?.dispose(); return null; }
}

/** Two opaque, unshadowed draws at most; no scan mutation or change to stock instances. */
export class ScrapBulwarkInstances {
  private asset: ArmorAsset | null = null;
  private meshes: [THREE.InstancedMesh, THREE.InstancedMesh] | null = null;
  private readonly counts: [number, number] = [0, 0];
  private readonly bone = new THREE.Matrix4();
  private readonly world = new THREE.Matrix4();
  private readonly instanceWhite = new THREE.Color(1,1,1);
  private disposed = false;

  constructor(private readonly scene: THREE.Scene) { void this.load(); }

  private async load() {
    const asset = await prepareScrapBulwark();
    if (!asset) return;
    if (this.disposed) { asset.geometry.dispose(); asset.maps.forEach(map => map.dispose()); return; }
    this.asset = asset;
    const create = (map: THREE.Texture) => {
      const material = new THREE.MeshStandardMaterial({ map, roughness: 0.43, metalness: 0.155, side: THREE.DoubleSide });
      const mesh = new THREE.InstancedMesh(asset.geometry, material, CAP);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false;
      mesh.setColorAt(CAP - 1, this.instanceWhite); // allocate once at preparation
      mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
      return mesh;
    };
    this.meshes = [create(asset.maps[0]), create(asset.maps[isAlternatePalette() ? 2 : 1])];
    this.meshes[0].name = 'evolution-scrap-bulwark-blue';
    this.meshes[1].name = 'evolution-scrap-bulwark-rival';
  }

  begin() { this.counts[0] = this.counts[1] = 0; }

  write(root: THREE.Matrix4, team: 0 | 1, data: Float32Array, bones: number, bone: number,
    row: number, previous: number, weight: number, tint: THREE.Color) {
    if (!this.meshes || this.counts[0] + this.counts[1] >= CAP
      || !sampleSkinAttachment(this.bone, data, bones, bone, row, previous, weight)) return;
    const i = this.counts[team]++;
    this.meshes[team].setMatrixAt(i, this.world.multiplyMatrices(root, this.bone));
    this.meshes[team].setColorAt(i, tint);
  }

  end() {
    if (!this.meshes || !this.asset) return;
    const mat = this.meshes[1].material as THREE.MeshStandardMaterial;
    // Three uses the same material graph; only switch to the already prepared amber RGB texture.
    mat.map = this.asset.maps[isAlternatePalette() ? 2 : 1];
    for (const team of [0, 1] as const) {
      const mesh = this.meshes[team];
      const count = this.counts[team];
      mesh.visible = count > 0;
      mesh.count = count;
      if (count) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    }
  }

  dispose() {
    this.disposed = true;
    for (const mesh of this.meshes ?? []) {
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose(); mesh.dispose();
    }
    this.asset?.geometry.dispose();
    this.asset?.maps.forEach(map => map.dispose());
    this.meshes = null; this.asset = null;
  }
}
