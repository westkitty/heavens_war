// Celestial finishing layer: shared procedural assets and bounded, instanced scenery.
import * as THREE from 'three';
import { mulberry32 } from './util.js';

let plates;
export function armorTexture() {
  if (plates) return plates;
  const c=document.createElement('canvas'); c.width=c.height=512;
  const x=c.getContext('2d'), r=mulberry32(702);
  x.fillStyle='#939ca7';x.fillRect(0,0,512,512);
  for(let row=0;row<16;row++) for(let col=0;col<8;col++){
    const px=col*64+(row%2)*32, py=row*32, v=120+Math.floor(r()*48);
    x.fillStyle=`rgb(${v},${v+5},${v+10})`;x.fillRect(px+1,py+1,62,30);
    x.fillStyle='rgba(225,239,250,.25)';x.fillRect(px+2,py+2,60,1);
    x.fillStyle='#38434e';x.fillRect(px+4,py+5,2,2);x.fillRect(px+57,py+25,2,2);
    if(r()<.2){x.fillStyle='#3b4652';for(let k=0;k<5;k++)x.fillRect(px+10+k*7,py+11,3,12);}
    if(r()<.08){x.fillStyle='#c9ad72';x.fillRect(px+6,py+24,15,2);}
  }
  plates=new THREE.CanvasTexture(c); plates.wrapS=plates.wrapT=THREE.RepeatWrapping;
  plates.colorSpace=THREE.SRGBColorSpace; plates.anisotropy=4;return plates;
}
export function detailHull(bow,stern,L,S,side,hm,dm,am){
  // Two draw calls per hull, with details attached to the actual breaking sections.
  const r=mulberry32(side?942:561), box=new THREE.BoxGeometry(1,1,1), o=new THREE.Object3D();
  for(const [section,start] of [[bow,-.14],[stern,-.44]]){
    const armor=new THREE.InstancedMesh(box,hm,48);
    for(let i=0;i<48;i++){
      const row=Math.floor(i/4), lane=i%4;
      o.position.set((lane-1.5)*11*S,(side?21:14)*S,start*L+row*L*.027);
      o.scale.set((8+r()*2)*S,(1.2+r()*2)*S,(9+r()*5)*S);
      o.rotation.set(0,0,side?(lane<2?-.12:.12):0);o.updateMatrix();armor.setMatrixAt(i,o.matrix);
    }
    section.add(armor);
    const ribs=new THREE.InstancedMesh(box,dm,24);
    for(let i=0;i<24;i++){
      const sign=i%2?1:-1;
      o.position.set(sign*25*S,0,start*L+Math.floor(i/2)*L*.026);
      o.scale.set(4*S,side?46*S:32*S,2*S);o.rotation.set(0,0,sign*.08);o.updateMatrix();ribs.setMatrixAt(i,o.matrix);
    }section.add(ribs);
  }
}
export function finishWorld(scene,world){
  const r=mulberry32(872), o=new THREE.Object3D();
  // A dark atmospheric dome replaces the empty black backdrop; no full-screen post pass.
  const sky=new THREE.Mesh(new THREE.SphereGeometry(20000,32,20),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false, uniforms:{},
    vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 vP;void main(){vec3 d=normalize(vP);float h=max(d.y,0.);vec3 c=mix(vec3(.012,.031,.049),vec3(.002,.005,.016),smoothstep(0.,.72,h));float dusk=pow(max(0.,dot(d,normalize(vec3(-.7,.10,-1.)))),12.);c+=vec3(.035,.018,.009)*dusk;gl_FragColor=vec4(c,1.);}`
  }));sky.renderOrder=-20;scene.add(sky);
  // Terrain: world-scale microstrata, mineral variations and slope-dependent shading.
  world.terrain.material.onBeforeCompile=sh=>{
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRock;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRock=position;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vRock;').replace('#include <color_fragment>',`#include <color_fragment>
      float strata=sin(vRock.y*.095+sin(vRock.x*.013)*2.+sin(vRock.z*.009)*3.);
      float grit=fract(sin(dot(floor(vRock.xz*.22),vec2(12.9898,78.233)))*43758.5453);
      diffuseColor.rgb*=.78+.16*strata+.13*grit;
    `);
  };
  // Living city: narrow transit lanes, moving lights, layered civic terraces.
  const traffic=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0xffd29a}),180);
  traffic.frustumCulled=false;world.city.add(traffic);
  const cars=Array.from({length:180},()=>({lane:Math.floor(r()*19)-9,p:r()*1100-550,s:9+r()*20,axis:r()>.5}));
  const roadMat=new THREE.MeshBasicMaterial({color:0x8da8b2,transparent:true,opacity:.16});
  const roads=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),roadMat,38);
  for(let i=0;i<38;i++) {const a=i<19;o.position.set(a?(i-9)*48:0,1,a?0:(i-28)*48);o.scale.set(a?2:1040,1,a?1040:2);o.rotation.set(0,0,0);o.updateMatrix();roads.setMatrixAt(i,o.matrix);}world.city.add(roads);
  const stone=new THREE.MeshStandardMaterial({color:0x283b4b,roughness:.65,metalness:.3});
  const trim=new THREE.MeshBasicMaterial({color:0x6bafc1});
  for(let i=0;i<3;i++){
    const terrace=new THREE.Mesh(new THREE.CylinderGeometry(62-i*13,70-i*13,8,8),stone);terrace.position.set(0,4+i*9,0);world.observatory.add(terrace);
    const rail=new THREE.Mesh(new THREE.TorusGeometry(65-i*13,.4,4,64),trim);rail.rotation.x=Math.PI/2;rail.position.y=9+i*9;world.observatory.add(rail);
  }
  const posts=new THREE.InstancedMesh(new THREE.CylinderGeometry(.5,.5,8,5),stone,48);
  for(let i=0;i<48;i++){const a=i/48*Math.PI*2;o.position.set(Math.cos(a)*65,5,Math.sin(a)*65);o.scale.set(1,1,1);o.updateMatrix();posts.setMatrixAt(i,o.matrix);}world.observatory.add(posts);
  const oldUpdate=world.update;
  world.update=(dt,t)=>{oldUpdate(dt,t);for(let i=0;i<cars.length;i++){const c=cars[i];c.p=(c.p+dt*c.s+550)%1100-550;const edge=Math.sqrt(Math.max(0,570*570-c.lane*c.lane*48*48));const p=Math.max(-edge,Math.min(edge,c.p));o.position.set(c.axis?c.lane*48:p,3,c.axis?p:c.lane*48);o.scale.set(c.axis?1.3:5,1,c.axis?5:1.3);o.updateMatrix();traffic.setMatrixAt(i,o.matrix);}traffic.instanceMatrix.needsUpdate=true;};
}

export function finishEffects(scene,fx){
  // Recycled blast-pressure rings; only large detonations receive this emphasis.
  const geometry=new THREE.RingGeometry(.86,1,64), pool=[];
  for(let i=0;i<12;i++){
    const material=new THREE.MeshBasicMaterial({color:0xf4bb78,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending});
    const mesh=new THREE.Mesh(geometry,material);mesh.visible=false;scene.add(mesh);pool.push({mesh,t:9,size:1});
  }
  let head=0;
  const explode=fx.explosion;
  fx.explosion=(p,opts={})=>{explode(p,opts);if((opts.scale||1)<1.7)return;const ring=pool[head++%pool.length];ring.t=0;ring.size=opts.scale;ring.mesh.position.copy(p);ring.mesh.rotation.set(Math.PI*.5+.15,0,0);ring.mesh.visible=true;ring.mesh.material.color.set(opts.flashColor||0xf4bb78);};
  const update=fx.update,reset=fx.reset;
  fx.update=(dt,t)=>{update(dt,t);for(const p of pool){if(!p.mesh.visible)continue;p.t+=dt;const life=p.t/1.6;if(life>=1){p.mesh.visible=false;continue;}p.mesh.scale.setScalar((15+Math.pow(life,.65)*130)*p.size);p.mesh.material.opacity=.24*(1-life)*(1-life);}};
  fx.reset=()=>{reset();for(const p of pool)p.mesh.visible=false;};
}
