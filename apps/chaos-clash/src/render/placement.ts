// Drag-to-deploy visuals: your half glows green, invalid ground (enemy half,
// river) gets a red overlay, plus a see-through preview of the unit itself.
import * as THREE from 'three/webgpu';
import { ARENA, CARDS, type CardId, type Simulation, type Team , type Seat, seatTeam } from '@games/chaos-core';
import { builtUnit, CARD_MODEL, unitDef } from '../models';
import { activeScan, hoverOf, scanHeight, unitScale } from './unitSize';
import { posedGeometry, type Scan } from './scans';
import { texture, uv, vec4 } from 'three/tsl';
import { toWorld, colorOf } from './coords';

const GOOD = new THREE.Color('#3dff8a');
const BAD = new THREE.Color('#ff3d5a');

export class PlacementView {
  private group = new THREE.Group();
  private own: THREE.Mesh;
  private enemy: THREE.Mesh;
  private pockets: THREE.Mesh[] = [];
  private ghostRing: THREE.Mesh;
  private ghostDisc: THREE.Mesh;
  private portalMarks: THREE.InstancedMesh;
  private preview = new THREE.Group();
  private previewMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
  private previewCard: CardId | null = null;
  /** see-through look for the artist's rigged models (their own paint, no vertex colours) */
  private scanPreviewMats = new Map<Scan, THREE.MeshBasicNodeMaterial>();

  constructor(scene: THREE.Scene) {
    const zoneMat = (c: THREE.Color, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
    const halfDepth = ARENA.riverMin - 0.5;
    this.own = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width - 1, halfDepth).rotateX(-Math.PI / 2), zoneMat(GOOD, 0.13));
    // red covers the river and the whole enemy half
    this.enemy = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width - 1, ARENA.height - halfDepth - 0.5).rotateX(-Math.PI / 2), zoneMat(BAD, 0.3));
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width / 2 - 0.6, 4).rotateX(-Math.PI / 2), zoneMat(GOOD, 0.16));
      this.pockets.push(p);
      this.group.add(p);
    }
    this.ghostRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GOOD, transparent: true, opacity: 0.95, depthWrite: false }));
    this.ghostDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GOOD, transparent: true, opacity: 0.22, depthWrite: false }));
    this.portalMarks = new THREE.InstancedMesh(new THREE.RingGeometry(0.75, 0.9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3df2', transparent: true, opacity: 0.9, depthWrite: false }), 40);
    this.portalMarks.frustumCulled = false;
    this.group.add(this.own, this.enemy, this.ghostRing, this.ghostDisc, this.portalMarks, this.preview);
    for (const m of this.group.children) m.renderOrder = 5;
    this.group.visible = false;
    scene.add(this.group);
  }

  /** Start showing placement help for a card. */
  /** `seat`: who is placing (= the team in 1v1) */
  show(card: CardId, sim: Simulation, seat: Seat) {
    const team = seatTeam(seat);
    const def = CARDS[card];
    const isSpell = def.kind === 'spell';
    this.group.visible = true;
    const ownCenter = team === 0 ? (ARENA.riverMin - 0.5) / 2 + 0.25 : ARENA.height - ((ARENA.riverMin - 0.5) / 2 + 0.25);
    const enemyCenter = team === 0 ? (ARENA.height + ARENA.riverMin - 0.5) / 2 : (ARENA.height - ARENA.riverMin + 0.5) / 2;
    this.own.position.copy(toWorld(ARENA.width / 2, ownCenter, 0.03));
    this.enemy.position.copy(toWorld(ARENA.width / 2, enemyCenter, 0.03));
    this.own.visible = !isSpell;
    // the Mecha Shark tunnels anywhere: the enemy half isn't shaded as off-limits for it
    this.enemy.visible = !isSpell && !sim.cardEffects(seat, card).deployAnywhere;
    // lane pockets unlocked by destroyed enemy side towers
    const enemyTeam = team === 0 ? 1 : 0;
    for (let lane = 0; lane < 2; lane++) {
      const side = sim.entities.find((e) => e.kind === 'tower' && e.team === enemyTeam && e.towerType === 'side' && e.lane === lane);
      const open = !isSpell && (!side || !side.alive);
      const p = this.pockets[lane];
      p.visible = open;
      const yHome = ARENA.riverMax + 2.5;
      p.position.copy(toWorld(lane === 0 ? ARENA.width / 4 : (ARENA.width * 3) / 4, team === 0 ? yHome : ARENA.height - yHome, 0.04));
    }
    const r = isSpell ? (card === 'portal' ? def.spell!.pickup! : def.spell!.radius * (sim.cardEffects(seat, card).radiusMult ?? 1)) : Math.max(0.6, def.unit!.radius * 1.4);
    this.ghostRing.scale.setScalar(r);
    this.ghostDisc.scale.setScalar(r);
    // Portal: ring every unit it could pick up
    let n = 0;
    if (card === 'portal') {
      for (const e of sim.entities) {
        if (!e.alive || e.team !== team || e.kind !== 'unit' || n >= 40) continue;
        this.portalMarks.setMatrixAt(n++, new THREE.Matrix4().makeTranslation(toWorld(e.x, e.y, 0.06)).multiply(new THREE.Matrix4().makeScale(e.radius * 1.6, 1, e.radius * 1.6)));
      }
    }
    this.setPreview(card, team);
    this.portalMarks.count = n;
    this.portalMarks.instanceMatrix.needsUpdate = true;
    this.ghostRing.visible = this.ghostDisc.visible = false;
  }

  /** Move the ghost; colour it by validity. */
  move(x: number, y: number, valid: boolean) {
    const p = toWorld(x, y, 0.06);
    this.ghostRing.position.copy(p);
    this.ghostDisc.position.copy(p).setY(0.05);
    const c = valid ? GOOD : BAD;
    (this.ghostRing.material as THREE.MeshBasicMaterial).color.copy(c);
    (this.ghostDisc.material as THREE.MeshBasicMaterial).color.copy(c);
    this.ghostRing.visible = this.ghostDisc.visible = true;
    this.preview.visible = this.preview.children.length > 0;
    this.preview.position.copy(p).setY(0);
    this.previewMat.color.setRGB(1, valid ? 1 : 0.35, valid ? 1 : 0.35);
  }

  hideGhost() {
    this.ghostRing.visible = this.ghostDisc.visible = false;
    this.preview.visible = false;
  }

  /** See-through copy of the unit(s) the card will spawn. */
  private setPreview(card: CardId, team: Team) {
    this.preview.visible = false;
    if (this.previewCard === card) return;
    this.previewCard = card;
    this.preview.clear();
    const kind = CARD_MODEL[card];
    const unit = CARDS[card].unit;
    if (!kind || !unit) return;
    const def = unitDef(kind);
    const count = unit.count ?? 1;
    // the artist's rigged models: the model itself, standing in its idle pose
    const scan = activeScan(kind);
    const rigged = scan?.skin ? scan : null;
    const scale = rigged ? scanHeight(rigged, unit.radius) : unitScale(kind, unit.radius);
    let mat = rigged ? this.scanPreviewMats.get(rigged) : undefined;
    if (rigged && !mat) {
      mat = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
      mat.colorNode = vec4(texture(rigged.map, uv()).rgb, 1); // (the atlas alpha is shade, not opacity)
      this.scanPreviewMats.set(rigged, mat);
    }
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = count > 1 ? 0.55 : 0;
      const g = new THREE.Group();
      if (rigged) g.add(new THREE.Mesh(posedGeometry(rigged, 'idle', 0), mat));
      else for (const part of builtUnit(kind, 'low')) {
        const geo = part.lit[colorOf(team)] ?? part.lit[0];
        const glow = part.glow[colorOf(team)];
        if (geo) g.add(new THREE.Mesh(geo, this.previewMat));
        if (glow) g.add(new THREE.Mesh(glow, this.previewMat));
      }
      g.scale.setScalar(scale);
      g.position.set(Math.cos(a) * r, hoverOf(kind), Math.sin(a) * r);
      void def;
      // face the enemy
      g.rotation.y = team === 0 ? Math.PI : 0;
      this.preview.add(g);
    }
    for (const c of this.preview.children) c.traverse((o) => { o.renderOrder = 6; });
  }

  hide() {
    this.group.visible = false;
    this.preview.visible = false;
  }

  dispose() {
    this.group.removeFromParent();
  }
}
