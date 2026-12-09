// Pure, bounded observatory evidence model. No invented casualties or predicted impacts.
export const SECTOR_NAMES = ['North grid','North-east grid','South-east grid','South grid','South-west grid','North-west grid'];
export function sectorAt(x,z,cx=0,cz=-1500){
  const angle=(Math.atan2(x-cx,-(z-cz))+Math.PI/6+Math.PI*2)%(Math.PI*2);
  return Math.floor(angle/(Math.PI/3))%6;
}
export function createRecord({cityMax=1000,cx=0,cz=-1500,limit=48}={}){
  let sequence=0;
  const record={sectors:[],events:[],impactCount:0,impactDamage:0,version:0};
  record.add=(type,title,detail,time=0,position=null)=>{
    const event={id:++sequence,type,title:String(title),detail:String(detail),time:Number.isFinite(time)?time:0,
      position:position?{x:position.x,y:position.y||0,z:position.z}:null};
    record.events.unshift(event);if(record.events.length>limit)record.events.length=limit;record.version++;return event;
  };
  record.reset=()=>{
    record.sectors=SECTOR_NAMES.map((name,i)=>{const a=i*Math.PI/3;return {id:i,name,max:cityMax/6,hp:cityMax/6,
      x:cx+Math.sin(a)*340,z:cz-Math.cos(a)*340,lastImpact:null,band:4};});
    record.events.length=0;record.impactCount=0;record.impactDamage=0;sequence=0;record.version++;
  };
  record.damage=(amount,position,cause,time=0)=>{
    if(!Number.isFinite(amount)||amount<=0)return 0;
    const remaining=record.sectors.reduce((n,s)=>n+s.hp,0),applied=Math.min(amount,remaining);
    if(applied<=0)return 0;
    const local=position&&Number.isFinite(position.x)&&Number.isFinite(position.z);
    const first=local?sectorAt(position.x,position.z,cx,cz):0;
    let rest=applied;
    // Unlocated bombardment is city-wide; measured wreckage starts at the actual impact sector.
    if(!local){for(const s of record.sectors){const take=applied*(s.hp/remaining);s.hp=Math.max(0,s.hp-take);}rest=0;}
    for(let j=0;j<6&&rest>1e-9;j++){
      const s=record.sectors[(first+j)%6],take=Math.min(rest,s.hp);s.hp-=take;rest-=take;
      if(take>0&&local)s.lastImpact={x:position.x,y:position.y||0,z:position.z};
    }
    for(const s of record.sectors)if(s.hp<1e-9)s.hp=0;
    if(cause==='wreckage'){record.impactCount++;record.impactDamage+=applied;}
    for(const s of record.sectors){
      const band=Math.ceil(Math.max(0,s.hp/s.max)*4);
      if(band<s.band){s.band=band;record.add('grid',s.name+(band===0?' / signal lost':' / grid failing'),
        `${Math.round(s.hp/s.max*100)}% infrastructure integrity. ${cause==='wreckage'?'Wreckage confirmed at ground level.':'Bombardment damage confirmed.'}`,time,s.lastImpact||{x:s.x,y:0,z:s.z});}
    }
    record.version++;return applied;
  };
  record.total=()=>record.sectors.reduce((n,s)=>n+s.hp,0);
  record.reset();return record;
}
