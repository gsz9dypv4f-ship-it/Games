// Small Classic fallback geometries, intentionally distinct and independently team-painted.
// Enamel uses the keyframed and packed original models.
import { ease, type Kit, type ModelDef, type PartSpec } from './kit';
const panel = 'panel';
const ink = '#252045', enamel = '#fff4d0';
type V = [number, number, number];
function part(k: Kit, name: string, pivot: V, build: () => void): PartSpec {
  build();
  return { name, pivot, pieces: k.take() };
}
function shape(build: ModelDef['build'], height: number, color: string, type: 'drive' | 'walk' | 'guard'): ModelDef {
  return { build, height, scale: 1, death: 'shatter', debris: [color, enamel, ink], anim(s, o) {
    const swing = ease.strike(s.attack, .42), beat = Math.sin(s.phase);
    o.chassis = { py: .035 * Math.sin(s.time * 3) + Math.abs(beat) * s.move * .10, rx: -.14 * swing + (s.special ? .10 : 0), rz: beat * s.move * .10 };
    o.signature = { rx: swing * -.66, ry: type === 'drive' ? .3 * beat * s.move : .09 * Math.sin(s.time * 2), pz: swing * .12 };
  } };
}
const riftjawLeviathan = shape(k => [
  part(k, 'chassis', [0,.54,0], () => {
    k.cyl(.32,.40,.72,panel,[0,.53,0],[Math.PI / 3,0,0],8);
    for (const x of [-.31,.31]) k.box(.31,.20,.58,ink,[x,.13,.16]);
    for (let i=0;i<5;i++) k.cone(.15,.45 + i*.04,i%2?'#a884ff':'#63f9f2',[0,.88+i*.04,.22-i*.18],[.35,0,0],4);
    k.limb([0,.42,-.18],[0,.26,-.95],.13,'#7759da');
  }),
  part(k, 'signature', [0,.62,.31], () => {
    k.box(.62,.26,.50,panel,[0,.68,.47],undefined,false,.07);
    k.box(.51,.10,.43,'#644ee7',[0,.52,.57]);
    for (const x of [-.20,0,.20]) k.cone(.045,.18,enamel,[x,.56,.68],[Math.PI,0,0],4);
    for (const x of [-.22,.22]) k.sphere(.07,'#77ffee',[x,.76,.70],undefined,true);
  })
], 1.28, '#6af9f5','walk');
const pinballPunk = shape(k => [
  part(k,'chassis',[0,.41,0],() => {
    k.cyl(.41,.41,.24,panel,[0,.45,0],[0,0,Math.PI/2],12);
    k.torus(.36,.075,ink,[.11,.45,0],[0,Math.PI/2,0]);
    k.torus(.36,.075,ink,[-.11,.45,0],[0,Math.PI/2,0]);
    k.box(.70,.18,.38,'#f528a7',[0,.77,.03],undefined,false,.04);
  }),
  part(k,'signature',[0,.88,0],() => {
    k.blob(.27,panel,[0,1.00,0]);
    k.box(.35,.10,.19,'#55fcf3',[0,1.02,.19],undefined,true,.03);
    k.cone(.072,.18,'#f7da4e',[.14,1.26,-.05],[.1,0,-.38],5);
  })
],1.38,'#fc49ae','drive');
const grudgeGorilla = shape(k => [
  part(k,'chassis',[0,.71,0],() => {
    for (const x of [-.28,.28]) k.box(.31,.32,.43,ink,[x,.16,.12]);
    k.blob(.51,panel,[0,.73,.02],[.96,1.02,.68]);
    k.box(.49,.19,.11,'#f7b455',[0,.69,.38],undefined,false,.025);
  }),
  part(k,'signature',[0,.84,0],() => {
    k.blob(.28,'#ad5547',[0,1.15,.25]);
    k.box(.33,.16,.20,enamel,[0,1.10,.43],undefined,false,.045);
    for (const x of [-.49,.49]) {
      k.limb([x*.78,.94,0],[x, .54,.16],.15,'#a45336');
      k.box(.36,.34,.36,panel,[x,.42,.20],undefined,false,.07);
    }
  })
],1.41,'#f7a34c','guard');
const wreckingDuchess = shape(k => [
  part(k,'chassis',[0,.29,0],() => {
    k.box(.87,.28,.60,panel,[0,.50,.03],undefined,false,.075);
    for(const x of [-.40,.40]) for(const z of [-.19,.22]) k.cyl(.22,.22,.13,ink,[x,.26,z],[0,0,Math.PI/2],10);
    k.box(.34,.22,.2,'#ef83c6',[0,.78,-.04],undefined,false,.05);
    k.blob(.22,'#ffe9a4',[0,1.01,-.08]);
    for(const x of [-.14,0,.14]) k.cone(.055,.15,'#ffd34b',[x,1.25,-.08],[0,0,x*2],5);
  }),
  part(k,'signature',[0,.68,.19],() => {
    k.limb([0,.67,.10],[0,.98,.46],.065,'#a969dd');
    k.blob(.29,'#bf64e9',[0,.43,.57]);
    k.torus(.24,.04,'#fff1b0',[0,.44,.58]);
  })
],1.34,'#f291d6','drive');
const mimicMuncher = shape(k => [
  part(k,'chassis',[0,.31,0],() => {
    for(const x of [-.32,.32]) k.cyl(.12,.16,.26,panel,[x,.18,.17],[0,0,x*.6],5);
    k.box(.73,.29,.66,panel,[0,.44,.01],undefined,false,.07);
    k.box(.58,.17,.45,ink,[0,.61,.15],undefined,false,.045);
    for (const x of [-.23,0,.23]) k.cone(.054,.16,enamel,[x,.67,.40],undefined,4);
  }),
  part(k,'signature',[0,.67,-.23],() => {
    k.box(.73,.23,.63,'#9761ee',[0,.78,.03],undefined,false,.07);
    k.box(.44,.12,.14,panel,[0,.79,.31],undefined,false,.025);
    for (const x of [-.15,.15]) k.sphere(.056,'#b6ff59',[x,.89,.29],undefined,true);
  })
],1.08,'#b3fa64','walk');
const boomerangBakery = shape(k => [
  part(k,'chassis',[0,.40,0],() => {
    k.box(.88,.28,.66,'#ffb35d',[0,.23,0],undefined,false,.08);
    k.box(.73,.56,.53,panel,[0,.65,-.03],undefined,false,.065);
    k.box(.50,.30,.08,ink,[0,.66,.27],undefined,false,.05);
    k.box(.82,.12,.68,enamel,[0,1.0,-.02],undefined,false,.05);
    for(const x of [-.22,.22]) k.cyl(.13,.13,.14,'#ef6a39',[x,1.11,0],undefined,8);
  }),
  part(k,'signature',[0,.69,.31],() => {
    k.flat([[-.32,.13],[-.13,.26],[.24,.15],[.34,-.06],[.20,-.13],[.04,.06],[-.16,.06]],.12,'#e6903a',[0,.69,.44]);
    k.box(.14,.05,.09,enamel,[.06,.84,.50],undefined,false,.025);
  })
],1.24,'#ff984d','guard');
export const EXPANSION_MODELS = { riftjawLeviathan, pinballPunk, grudgeGorilla, wreckingDuchess, mimicMuncher, boomerangBakery };
