// Original, inexpensive stand-in. The team panels and asymmetric gauntlet are
// intentional readability landmarks, not a commitment to the final character.
import { ease, type Kit, type ModelDef, type PartPose, type PartSpec } from './kit';
const part=(k:Kit,name:string,pivot:[number,number,number],draw:()=>void):PartSpec=>{
  draw();
  return {name,pivot,pieces:k.take()};
};

const GOLD = '#cf994f', LIGHT = '#ffe6a6', STONE = '#596074', DARK = '#253049';
export const TITAN_GAUNTLET_PIVOT: [number, number, number] = [.67, 2.18, 0];
export const TITAN_SNAP_POINT: [number, number, number] = [.96, 1.26, .31];
export const TITAN_CHARGE_SECONDS = 1.5;

/** Same channel drives the stock pose, and its effect socket. */
export function titanGauntletPose(seconds: number, released: boolean): PartPose {
  const lift = Math.min(1, Math.max(0, seconds / .8));
  const eased = lift * lift * (3 - 2 * lift);
  const settle = released ? Math.max(0, 1 - seconds / .46) : 1;
  const fingerFlick = released ? Math.max(0, 1 - seconds / .115) : 0;
  return { rx: -2.14 * (released ? settle : eased) - .16 * fingerFlick,
    rz: .72 * (released ? settle : eased), ry: -.13 * (released ? settle : eased) };
}

export function titanSnapDigits(seconds:number, released:boolean):Record<'snapFinger'|'snapThumb',PartPose> {
  const gather=Math.min(1,Math.max(0,seconds/.75));
  const flick=released?Math.max(0,1-seconds/.15):0;
  return {
    snapFinger:{rz:released?-.56*flick:-.38*gather,rx:released?-.97*flick:.48*gather},
    snapThumb:{rz:released?.27*flick:.57*gather,rx:released?-.46*flick:0},
  };
}

export const titanModel: ModelDef = {
  height: 3, scale: 1, death:'shatter', debris:[STONE,GOLD,DARK], gait:{legLen:.92,swing:.38},
  build(k) {
    return [
      part(k,'body',[0,1.13,0],()=>{
        k.sculpt(.62,STONE,[0,1.66,0],{scale:[1,1.17,.68],taper:.69,bulge:.18,seg:10});
        k.flat([[-.6,.38],[0,.29],[.6,.38],[.45,-.2],[0,-.43],[-.45,-.2]],.12,'team',[0,1.77,.42],[-.12,0,0]);
        k.flat([[-.47,.36],[0,.22],[.47,.36],[.4,-.33],[0,-.54],[-.4,-.33]],.085,'teamD',[0,1.66,-.39]);
        k.flat([[0,.23],[.15,0],[0,-.25],[-.15,0]],.04,GOLD,[0,1.78,.51]);
        k.box(.88,.18,.69,GOLD,[0,1.18,0],undefined,false,0);
      }),
      part(k,'head',[0,2.29,0],()=>{
        k.sculpt(.33,STONE,[0,2.56,.03],{scale:[.87,1.2,.95],taper:.75,seg:10});
        k.flat([[-.26,.06],[-.21,.23],[0,.34],[.21,.23],[.26,.06],[.19,.01],[0,.12],[-.19,.01]],.10,GOLD,[0,2.64,.22]);
        k.light(.28,.038,.055,'#ffdfac',[0,2.57,.344]);
      }),
      ...([-1,1] as const).map(side=>part(k,side===1?'armL':'armR',[side*.67,2.18,0],()=>{
        k.limb([side*.61,2.16,0],[side*.92,1.65,.03],.23,DARK,.17);
        k.flat([[-.34,.09],[0,.25],[.31,.09],[.25,-.2],[-.26,-.19]],.56,'team',[side*.70,2.11,0],[0,0,side*-.1]);
        if(side===1){
          k.box(.57,.55,.54,GOLD,[.96,1.51,.10],undefined,false,.075);
          k.box(.54,.17,.55,LIGHT,[.96,1.68,.10],undefined,false,0);
          k.flat([[0,.16],[.13,0],[0,-.16],[-.13,0]],.045,'#f7af65',[.96,1.49,.398],undefined,true);
          for(const off of [-.18,.18])k.box(.14,.22,.31,LIGHT,[.96+off,1.23,.14],undefined,false,.018);
        }else k.box(.37,.38,.39,DARK,[side*.92,1.44,.12],undefined,false,.065);
      })),
      part(k,'snapFinger',[.96,1.33,.14],()=>{
        k.box(.14,.22,.31,LIGHT,[.96,1.23,.14],undefined,false,.018);
      }),
      part(k,'snapThumb',[.69,1.46,.10],()=>{
        k.box(.16,.26,.26,GOLD,[.68,1.40,.27],[0,0,-.45],false,.018);
      }),
      ...([-1,1] as const).map(side=>part(k,side===1?'legL':'legR',[side*.31,1.23,0],()=>{
        k.limb([side*.29,1.31,0],[side*.39,.35,.025],.215,STONE,.16);
        k.flat([[-.20,.25],[.20,.25],[.16,-.24],[-.16,-.24]],.10,'team',[side*.39,.61,.21]);
        k.box(.42,.30,.64,DARK,[side*.39,.18,.105],undefined,false,.055);
      })),
    ];
  },
  anim(state, out) {
    const step = Math.sin(state.phase) * state.move * .38;
    const strike = ease.strike(state.attack,.58);
    out.legL={rx:step};out.legR={rx:-step};
    out.body={py:Math.abs(step)*.13+Math.sin(state.time*2)*.026,rx:strike*.16};
    out.head={rx:-strike*.15};
    out.armL={rx:-step*.56};
    out.armR={rx:step*.65-strike*1.25,rz:.08+strike*.3};
  },
};
