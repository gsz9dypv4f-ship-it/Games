import * as T from 'three';

const plus = (x, y, z) => new T.Vector3(x,y,z);
export function arenaProjection(spec) {
  const {width,height,riverCenter}=spec;
  return {
    toWorld:(x,y,lift=0)=>plus(x-width/2,lift,riverCenter-y),
    fromWorld:v=>({x:v.x+width/2,y:riverCenter-v.z}),
    contains:p=>!!p&&p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height,
  };
}

export function fitArenaCamera(spec, aspect) {
  const map=arenaProjection(spec), camera=new T.PerspectiveCamera(aspect<1?32:37,aspect,.1,350);
  const direction=plus(0,.86,.51).normalize();
  const points=[0,spec.width].flatMap(x=>[0,spec.height].map(y=>map.toWorld(x,y)));
  // Fit the field corners plus the far towers' tops, rather than only the ground plane.
  for (const t of spec.homeTowers) {
    points.push(map.toWorld(t.x,spec.height-t.y,3.1), map.toWorld(t.x,t.y,3.1));
  }
  let lo=10, hi=220, hit=0;
  const place=d=>{camera.position.copy(direction).multiplyScalar(d);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);};
  for(let i=0;i<24;i++){
    const d=(lo+hi)/2;place(d);
    hit=Math.max(...points.map(v=>{const p=v.clone().project(camera);return Math.max(Math.abs(p.x),Math.abs(p.y));}));
    if(hit>.89)lo=d;else hi=d;
  }
  place(hi);return camera;
}

export function unprojectToBoard(spec,camera,u,v) {
  const map=arenaProjection(spec), ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(2*u-1,1-2*v),camera);
  const p=ray.ray.intersectPlane(new T.Plane(plus(0,1,0),0),plus(0,0,0));
  if(!p)return null;
  return map.fromWorld(p);
}

const stone=new T.MeshStandardMaterial({color:0xd7ccb2,roughness:.85});
const oak=new T.MeshStandardMaterial({color:0xc58b56,roughness:.92});
const river=new T.MeshStandardMaterial({color:0x379cab,roughness:.73});
const turf=[0x77a555,0x8eb267].map(color=>new T.MeshStandardMaterial({color,roughness:1}));
const faction=[0x478de3,0xc45152].map(color=>new T.MeshStandardMaterial({color,roughness:.66}));
const box=(w,h,d,m)=>new T.Mesh(new T.BoxGeometry(w,h,d),m);

export function makeArenaScene(spec) {
  const map=arenaProjection(spec), scene=new T.Scene();
  scene.background=new T.Color(0x162c34);
  scene.add(new T.HemisphereLight(0xffefd5,0x4987a1,2.2));
  const sun=new T.DirectionalLight(0xffe5b8,2.0);sun.position.set(-12,28,17);scene.add(sun);
  const add=(label,m,x,y,lift)=>{m.name=label;m.position.copy(map.toWorld(x,y,lift));scene.add(m);};
  const land=(label,from,to)=>{
    const m=box(spec.width,.55,to-from,turf[0]); add(label,m,spec.mid,(from+to)/2,-.275);
    for(let x=0;x<spec.width;x+=3)for(let y=from;y<to;y+=3){
      if(((x/3+Math.round((y-from)/3))%2)===0){
        const w=Math.min(3,spec.width-x),d=Math.min(3,to-y);
        add('grass-tile',box(w,.01,d,turf[1]),x+w/2,y+d/2,-.002);
      }
    }
  };
  land('blue-bank',0,spec.riverMin);land('red-bank',spec.riverMax,spec.height);
  const depth=spec.riverMax-spec.riverMin;
  add('river',box(spec.width,.19,depth,river),spec.mid,spec.riverCenter,-.24);
  for(const [lane,x] of spec.bridges.entries()){
    const w=spec.bridgeHalfWidth*2;
    add('bridge-'+lane,box(w,.17,depth,oak),x,spec.riverCenter,-.085);
    const count=Math.ceil(depth/.45);
    for(let i=1;i<count;i++) add('joint',box(w,.014,.03,stone),x,spec.riverMin+i*depth/count,.011);
  }
  return scene;
}

export function makeEntityMarker(e, spec) {
  const g=new T.Group(), team=faction[e.team];
  if(e.kind==='tower'){
    const king=e.towerType==='main',w=king?2.3:1.85,h=king?2.8:2.25;
    const base=box(w,.34,w,stone);base.position.y=.17;g.add(base);
    const body=box(w*.82,h-.32,w*.82,team);body.position.y=h*.5;g.add(body);
    const cap=box(w,.32,w,stone);cap.position.y=h-.14;g.add(cap);
    for(const x of [-.37,.37])for(const z of [-.37,.37]){
      const notch=box(.29,.23,.29,team);notch.position.set(x*w,h+.05,z*w);g.add(notch);
    }
  }else{
    const r= Math.max(.35,e.radius);
    const body=new T.Mesh(new T.SphereGeometry(r,10,7),team);
    body.position.y=e.flying?1.85:r;g.add(body);
  }
  g.name=e.kind+'-'+e.id;g.position.copy(arenaProjection(spec).toWorld(e.x,e.y));return g;
}
