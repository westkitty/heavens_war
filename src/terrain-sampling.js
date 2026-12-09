// O(1) collision heights from the actual PlaneGeometry grid, including its triangle diagonal.
export function createTerrainSampler(heights,segments,size){
  const row=segments+1,step=size/segments;
  return (x,z)=>{
    const fx=Math.max(0,Math.min(segments-1e-9,(x+size/2)/step));
    const fz=Math.max(0,Math.min(segments-1e-9,(z+size/2)/step));
    const ix=Math.floor(fx),iz=Math.floor(fz),u=fx-ix,v=fz-iz,k=iz*row+ix;
    const a=heights[k],b=heights[k+1],c=heights[k+row],d=heights[k+row+1];
    return u+v<=1?a+u*(b-a)+v*(c-a):d+(1-u)*(c-d)+(1-v)*(b-d);
  };
}
