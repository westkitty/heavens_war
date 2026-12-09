// Second finishing pass: designed silhouettes, animated propulsion, civic architecture.
import * as THREE from 'three';
import {mulberry32} from './util.js';
import {armorTexture} from './finish.js';

export function refineHull(hull, name) {
  const {bow,stern,side,length:L}=hull, S=L/560;
  const shell=new THREE.MeshStandardMaterial({color:side?0x684840:0x688291,metalness:.4,roughness:.67,envMapIntensity:.32,map:armorTexture(),bumpMap:armorTexture(),bumpScale:.12});
  const inset=new THREE.MeshStandardMaterial({color:0x121f2b,metalness:.6,roughness:.54});
  const light=new THREE.MeshBasicMaterial({color:side?0xe77b49:0x89d8e8});
  const o=new THREE.Object3D();
  // Purposeful broad silhouettes: cathedral buttresses vs serrated raider blades.
  const shape=new THREE.Shape();shape.moveTo(-.5,-.5);shape.lineTo(.5,-.5);shape.lineTo(.5,.5);shape.lineTo(-.5,.5);shape.closePath();
  const beveled=new THREE.ExtrudeGeometry(shape,{depth:1,bevelEnabled:true,bevelThickness:.045,bevelSize:.045,bevelSegments:1,steps:1});beveled.translate(0,0,-.5);
  const armor=new THREE.InstancedMesh(beveled,shell,side?12:8);
  for(let i=0;i<armor.count;i++){
    const sign=i%2?1:-1, row=Math.floor(i/2);
    o.position.set(sign*(side?39+row*3:37+row*3)*S,(side?12:0)*S,(.24-row*.082)*L);
    o.rotation.set(side?.13:0,sign*(side?-.32:.30),sign*(side?.48:-.16));
    o.scale.set((side?10:35)*S,(side?28:5)*S,(side?40:78)*S);o.updateMatrix();armor.setMatrixAt(i,o.matrix);
  }bow.add(armor);
  // Lit flank apertures, instanced so the window rhythm is readable at fleet scale.
  const ports=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),light,72);
  for(let i=0;i<72;i++){
    const sideSign=i%2?1:-1, row=Math.floor(i/2);
    o.position.set(sideSign*22.7*S,-3*S,(.30-row*.012)*L);o.rotation.set(0,0,0);o.scale.set(.7*S,1.4*S,2.4*S);o.updateMatrix();ports.setMatrixAt(i,o.matrix);
  }bow.add(ports);
  // Engine collars and exhaust geometry replace the flat-sprite-only silhouette.
  const plumeMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
    uniforms:{uTime:{value:0},uColor:{value:new THREE.Color(side?0xff8451:0x77d9fa)}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float uTime;uniform vec3 uColor;varying vec2 vUv;void main(){float fade=pow(1.-vUv.y,1.65);float band=.72+.28*sin(vUv.y*68.-uTime*9.);float a=fade*band*.22;gl_FragColor=vec4(uColor*(1.+fade*.7),a);}`});
  const plumeGeo=new THREE.ConeGeometry(9*S,110*S,12,1,true);
  const collarGeo=new THREE.TorusGeometry(10*S,2*S,6,20);
  for(const e of hull.engines){
    const collar=new THREE.Mesh(collarGeo,inset);collar.position.copy(e.sprite.position);stern.add(collar);
    const nozzle=new THREE.Mesh(new THREE.TorusGeometry(7*S,.7*S,4,20),light);nozzle.position.copy(e.sprite.position);nozzle.position.z-=1*S;stern.add(nozzle);
    const plume=new THREE.Mesh(plumeGeo,plumeMaterial);plume.rotation.x=-Math.PI/2;plume.position.copy(e.sprite.position);plume.position.z-=55*S;stern.add(plume);
  }
  hull.plumeMaterial=plumeMaterial;
  // Painted registry is part of the hull, not an obstructive screen-space label.
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,512,128);ctx.fillStyle=side?'#db956c':'#c2dde4';ctx.font='500 36px Arial';ctx.textAlign='center';ctx.fillText(name.toUpperCase(),256,56);ctx.fillStyle=side?'#bd754d':'#90afbb';ctx.fillRect(72,78,368,3);ctx.font='16px monospace';ctx.fillText(side?'HOST // SIEGE DIVISION':'AEON // CELESTIAL DEFENSE',256,108);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const decal=new THREE.Mesh(new THREE.PlaneGeometry(42*S,10.5*S),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  decal.rotation.x=-Math.PI/2;decal.position.set(0,19.2*S,L*.065);decal.userData.ownedTexture=texture;bow.add(decal);
}

export function refineCity(world,scene){
  // Tiled mineral microrelief provides normal response without extra terrain geometry.
  const rock=document.createElement('canvas');rock.width=rock.height=128;const rockCtx=rock.getContext('2d'),pixels=rockCtx.createImageData(128,128);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    // Periodic sin/cos domain: no seams at repeated texture boundaries.
    const a=x/128*Math.PI*2,b=y/128*Math.PI*2;
    const value=Math.round(128+28*Math.sin(5*a+Math.sin(3*b))+17*Math.cos(9*b+2*Math.cos(4*a))+9*Math.sin(19*a+11*b));
    const k=(y*128+x)*4;pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=value;pixels.data[k+3]=255;
  }
  rockCtx.putImageData(pixels,0,0);const rockMap=new THREE.CanvasTexture(rock);rockMap.wrapS=rockMap.wrapT=THREE.RepeatWrapping;rockMap.repeat.set(16,16);rockMap.anisotropy=4;world.terrain.material.bumpMap=rockMap;world.terrain.material.bumpScale=.6;

  const buildings=world.cityBuildings, mat=buildings.material;
  // Keep windows on walls only, and retain a consistent storey scale on tall towers.
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float vFacade;varying float vFloors;').replace('#include <begin_vertex>',`#include <begin_vertex>
      vFacade=1.-abs(normal.y);vFloors=1.;
      #ifdef USE_INSTANCING
      vFloors=clamp(length(instanceMatrix[1].xyz)/70.,.5,5.);
      #endif`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vFacade;varying float vFloors;').replace('#include <emissivemap_fragment>',`#ifdef USE_EMISSIVEMAP
      vec2 facadeUv=vEmissiveMapUv;facadeUv.y*=vFloors;
      totalEmissiveRadiance*=texture2D(emissiveMap,facadeUv).rgb*vFacade*.65;
      #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
      totalEmissiveRadiance*=pow(clamp(vColor.r,0.,1.),1.8);
      #endif
      #endif`);
  };
  const roofMat=new THREE.MeshStandardMaterial({color:0x223644,roughness:.65,metalness:.35});
  const roofs=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),roofMat,buildings.count);
  const vents=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x52636b,roughness:.65}),buildings.count);
  const r=mulberry32(421), matrix=new THREE.Matrix4(), p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3(),o=new THREE.Object3D();
  for(let i=0;i<buildings.count;i++){
    buildings.getMatrixAt(i,matrix);matrix.decompose(p,q,s);
    o.quaternion.copy(q);o.position.set(p.x,p.y+s.y+.7,p.z);o.scale.set(s.x*1.07,1.4,s.z*1.07);o.updateMatrix();roofs.setMatrixAt(i,o.matrix);
    o.position.y+=2;o.position.x+=s.x*.16;o.scale.set(s.x*.28,2+r()*3,s.z*.35);o.updateMatrix();vents.setMatrixAt(i,o.matrix);
  }world.city.add(roofs,vents);
  // A civic sanctuary anchors downtown with terraces and illuminated ceremonial rings.
  const stone=new THREE.MeshStandardMaterial({color:0x36505b,roughness:.5,metalness:.3});
  const civic=new THREE.Group();civic.position.set(0,0,70);world.city.add(civic);
  for(let i=0;i<4;i++){
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(75-i*12,81-i*12,8,8),stone);mesh.position.y=4+i*8;civic.add(mesh);
  }
  const ringMat=new THREE.MeshBasicMaterial({color:0xbda77a});
  for(const radius of [96,106]){const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,.7,4,96),ringMat);ring.rotation.x=Math.PI/2;ring.position.y=2;civic.add(ring);}
  // Localized warm city haze, not a screen-covering layer or a new light per building.
  const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');const g=ctx.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(225,168,89,.13)');g.addColorStop(.4,'rgba(126,142,162,.06)');g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const tex=new THREE.CanvasTexture(c);
  for(let i=0;i<3;i++){const haze=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));haze.position.copy(world.WORLD.cityCenter);haze.position.y=80+i*110;haze.scale.set(1550-i*160,350+i*60,1);scene.add(haze);}
}

export function refineFeedback(scene,fx){
  const marker=new THREE.Group();scene.add(marker);marker.visible=false;
  const material=new THREE.MeshBasicMaterial({color:0xabe4ec,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending});
  const ring=new THREE.Mesh(new THREE.RingGeometry(46,47,64),material);ring.rotation.x=-Math.PI/2;marker.add(ring);
  const outer=new THREE.Mesh(new THREE.RingGeometry(59,61,64,1,0,Math.PI*.35),material);
  outer.rotation.x=-Math.PI/2;marker.add(outer);
  const positions=[];for(let i=0;i<4;i++){const a=i*Math.PI/2;positions.push(Math.cos(a)*70,0,Math.sin(a)*70,Math.cos(a)*87,0,Math.sin(a)*87);}
  marker.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3)),new THREE.LineBasicMaterial({color:0xb6e1e8,transparent:true,opacity:.75})));
  let age=9;const previous=fx.markerAt;fx.markerAt=(p,color)=>{previous(p,color);marker.position.copy(p);marker.position.y+=5;age=0;marker.visible=true;};
  const update=fx.update;fx.update=(dt,t)=>{update(dt,t);if(!marker.visible)return;age+=dt;if(age>2.2){marker.visible=false;return;}marker.scale.setScalar(1+Math.exp(-age*6)*.45);outer.rotation.z=t*.8;material.opacity=Math.min(1,(2.2-age)*2)*.65;};
  const reset=fx.reset;fx.reset=()=>{reset();marker.visible=false;};
}

export function refineLighting(renderer,scene){
  // Small, prefiltered procedural reflection field. Generated once; no runtime reflection capture.
  const faces=[];
  for(let face=0;face<6;face++){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const ctx=canvas.getContext('2d');
    const gradient=ctx.createLinearGradient(0,0,0,64);
    gradient.addColorStop(0,face===2?'#607c97':'#213649');gradient.addColorStop(.46,face===0?'#b19b7a':'#536a7e');gradient.addColorStop(.58,'#263d52');gradient.addColorStop(1,'#080e18');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);faces.push(canvas);
  }
  const cube=new THREE.CubeTexture(faces);cube.colorSpace=THREE.SRGBColorSpace;cube.needsUpdate=true;
  const pmrem=new THREE.PMREMGenerator(renderer);const target=pmrem.fromCubemap(cube);scene.environment=target.texture;cube.dispose();pmrem.dispose();
}
