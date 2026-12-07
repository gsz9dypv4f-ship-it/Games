// Share two decode slots across simultaneous deck/inspection requests. Each
// GLB can temporarily hold its compressed bytes, mesh and animation textures.
export function boundedAssetQueue(max:number){
  let active=0;
  const pending:Array<()=>void>=[];
  const requested:Array<()=>void>=[];
  const limit=Math.max(1,Math.trunc(max));
  const pump=()=>{
    while(active<limit&&(requested.length||pending.length))(requested.shift()??pending.shift())!();
  };
  return <T>(task:()=>Promise<T>,foreground=false)=>new Promise<T>((resolve,reject)=>{
    (foreground?requested:pending).push(()=>{
      active++;
      void Promise.resolve().then(task).then(resolve,reject).finally(()=>{
        active--;
        pump();
      });
    });
    pump();
  });
}
