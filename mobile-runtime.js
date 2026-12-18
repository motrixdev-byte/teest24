import {
 BoxGeometry,Color,DynamicDrawUsage,InstancedMesh,Matrix4,
 Float32BufferAttribute,CanvasTexture,Mesh,SRGBColorSpace,RepeatWrapping,
 LinearFilter,LinearMipmapLinearFilter,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Keep the GLB silhouette, tyres and lights at every range. Only small
// decorations are distance-culled, with one instance batch per material.
const trafficTrim=/^(CAR_PinzaFreni|LOGHI_normal_MAP|Dettaglio_Faro|GRIGLIA_NM|Dischi_Freni|Chassis_METAL)$/i;
const trafficFine=/^(LOGHI_RIM|VETRI_defrost_interno|FARI_Poseriori_EXTRA2|GAS_CAP_NM)$/i;
const paintMaterial=/^(carpaint|livrea)$/i;
export function prepareMobileTraffic(def,source,root,count){
 const {size}=source.userData.hardcoreTraffic,batches=[],parts=[],slots=[[],[],[]],groups=new Map(),identity=new Matrix4();
 source.updateMatrixWorld(true);
 source.traverse(object=>{
  if(!object.isMesh)return;
  const {material}=object;
  const geometry=object.matrixWorld.equals(identity)?object.geometry:object.geometry.clone().applyMatrix4(object.matrixWorld);
  const attributes=Object.keys(geometry.attributes).sort().map(name=>{
   const field=geometry.attributes[name];
   return [name,field.array.constructor.name,field.itemSize,field.normalized,field.gpuType].join(':');
  });
  const signature=[material.id,!!geometry.index,...attributes].join('|');
  if(!groups.has(signature))groups.set(signature,{material,geometries:[]});
  groups.get(signature).geometries.push(geometry);
 });
 for(const {material,geometries} of groups.values()){
  if(material.transmission>0)material.transmission=0;
  if(material.transparent){material.transparent=false;material.opacity=1;}
  const painted=paintMaterial.test(material.name);
  if(painted){material.color.set(0xffffff);material.roughness=Math.max(.26,material.roughness);material.metalness=Math.min(.48,material.metalness);}
  const detail=trafficFine.test(material.name)?2:trafficTrim.test(material.name)?1:0;
  const merged=geometries.length>1?mergeGeometries(geometries):null;
  for(const geometry of merged?[merged]:geometries){
   const mesh=new InstancedMesh(geometry,material,count);
   mesh.instanceMatrix.setUsage(DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;
   if(painted){mesh.setColorAt(0,new Color(0xffffff));mesh.instanceColor.setUsage(DynamicDrawUsage);}
   mesh.receiveShadow=true;
   parts.push({mesh,painted,detail});batches.push(mesh);root.add(mesh);
  }
 }
 return {def,size,source,batches,parts,slots,
  plateFront:[0,def.frontY,size[2]*.5+.008],plateRear:[0,def.rearY,-size[2]*.5-.008]};
}

export function mobileVehicleLod(actor,distance,profile){
 const [full,trim]=profile.vehicleLod,prior=actor.lastVehicleLod;
 const detail=distance<full+(prior===2?5:0)?2:distance<trim+(prior>=1?7:0)?1:0;
 actor.lastVehicleLod=detail;
 return detail;
}

export function uploadMobileTraffic(model,matrix,position,rotation,axis,scale){
 const counts=[0,0,0];
 let offset=0;
 for(let detail=2;detail>=0;detail--){
  for(const actor of model.slots[detail]){
   const {x,z}=actor.body.position;
   matrix.compose(position.set(x,.025,z),rotation.setFromAxisAngle(axis,actor.heading),scale);
   for(const part of model.parts){
    if(part.detail>detail)continue;
    part.mesh.setMatrixAt(offset,matrix);
    if(part.painted)part.mesh.setColorAt(offset,actor.paint);
   }
   offset++;
  }
  counts[detail]=offset;
 }
 for(const {mesh,detail} of model.parts){
  mesh.count=counts[detail];
  if(!mesh.count)continue;
  for(const attribute of [mesh.instanceMatrix,mesh.instanceColor]){
   if(!attribute)continue;
   attribute.clearUpdateRanges();
   attribute.addUpdateRange(0,mesh.count*attribute.itemSize);
   attribute.needsUpdate=true;
  }
 }
}

export function mobilePreviewRatio(width,height,nativeRatio,interactive=false){
 const cap=interactive?1.62:1.9;
 const pixels=interactive?1080000:1500000;
 return Math.min(nativeRatio,cap,Math.sqrt(pixels/Math.max(1,width*height)));
}

export function filterMobileTexture(texture,anisotropy){
 const min=texture.isCompressedTexture&&texture.mipmaps.length<2?LinearFilter:LinearMipmapLinearFilter;
 const mipmaps=!texture.isCompressedTexture;
 if(texture.anisotropy===anisotropy&&texture.minFilter===min&&texture.magFilter===LinearFilter&&texture.generateMipmaps===mipmaps)return;
 texture.anisotropy=anisotropy;texture.magFilter=LinearFilter;texture.minFilter=min;
 texture.generateMipmaps=mipmaps;texture.needsUpdate=true;
}

// Replace the shared image in place; existing UVs, materials and scene batches survive a quality change.
export function mobileTextureSurface(draw, size, aniso, repeat=false, colorSpace=SRGBColorSpace){
 const map=new CanvasTexture(draw(size)),maps=new Set([map]);let current=size;
 map.colorSpace=colorSpace;
 if(repeat)map.wrapS=map.wrapT=RepeatWrapping;
 filterMobileTexture(map,aniso);
 return {
  map,
  clone(){const copy=map.clone();maps.add(copy);return copy;},
  update(size,aniso){
   if(size!==current){
    for(const texture of maps)texture.dispose();
    map.image=draw(size);
    for(const texture of maps)texture.needsUpdate=true;
    current=size;
   }
   for(const texture of maps)filterMobileTexture(texture,aniso);
  },
 };
}

export function drawMobileRoad(size,normal=false){
 const canvas=Object.assign(document.createElement('canvas'),{width:size,height:size});
 const c=canvas.getContext('2d'),pixels=c.createImageData(size,size),data=pixels.data;
 let seed=617;
 const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const grids=[4,16,32].map(width=>({width,values:Float32Array.from({length:width*width},noise)}));
 const sample=({width,values},x,y)=>{
  const ix=x*width,iy=y*width,mask=width-1,X=ix|0,Y=iy|0;
  const u=ix-X,v=iy-Y,p=u*u*(3-2*u),q=v*v*(3-2*v);
  const a=Y*width,b=((Y+1)&mask)*width,x0=X,x1=(X+1)&mask;
  return (values[a+x0]*(1-p)+values[a+x1]*p)*(1-q)+(values[b+x0]*(1-p)+values[b+x1]*p)*q;
 };
 const heights=new Float32Array(size*size);
 for(let y=0,k=0;y<size;y++)for(let x=0;x<size;x++,k++){
  const u=x/size,v=y/size,n=noise();
  heights[k]=70+12*sample(grids[0],u,v)+8*sample(grids[1],u,v)
   +5*sample(grids[2],u,v)+22*(n-.5)+(n>.97?24:n<.06?-9:0);
 }
 for(let y=0,k=0;y<size;y++)for(let x=0;x<size;x++,k++){
  const i=k*4,tone=heights[k];
  if(normal){
   const dx=(heights[y*size+(x+1)%size]-heights[y*size+(x+size-1)%size])*.006;
   const dy=(heights[((y+size-1)%size)*size+x]-heights[((y+1)%size)*size+x])*.006;
   const z=127/Math.hypot(dx,dy,1);
   data[i]=128+dx*z;data[i+1]=128+dy*z;data[i+2]=128+z;
  }else{data[i]=tone;data[i+1]=tone+1;data[i+2]=tone+3;}
  data[i+3]=255;
 }
 c.putImageData(pixels,0,0);return canvas;
}

const facadeStyles=[
 {wall:'#c9b8a0',frame:'#e6dacf',glass:'#7292a2',shade:'#293e49',row:4,bays:4,rail:true},
 {wall:'#cbc3a7',frame:'#e9e2c8',glass:'#91a5aa',shade:'#384951',row:3,bays:3,shutter:true},
 {wall:'#596e7c',frame:'#99aab3',glass:'#80a1b5',shade:'#253846',row:6,bays:5,office:true},
 {wall:'#a46d58',frame:'#d6bca4',glass:'#7d9099',shade:'#34434a',row:4,bays:4,brick:true},
 {wall:'#abadab',frame:'#d6d9d5',glass:'#86a2ac',shade:'#354954',row:5,bays:4,office:true},
 {wall:'#dad2c5',frame:'#f0e9de',glass:'#829dab',shade:'#334551',row:4,bays:3,rail:true},
];
export function drawMobileFacades(size){
 const canvas=Object.assign(document.createElement('canvas'),{width:size,height:size});
 const c=canvas.getContext('2d');
 const rect=(x,y,w,h,fill)=>{c.fillStyle=fill;c.fillRect(x,y,w,h);};
 facadeStyles.forEach((s,id)=>{
  c.save();
  c.translate((id%3)*size/3,Math.floor(id/3)*size/2);c.scale(size/3/192,size/2/256);
  c.beginPath();c.rect(0,0,192,256);c.clip();
  rect(0,0,192,256,s.wall);
  for(let y=6;y<251;y+=s.brick?5:16){
   rect(0,y,192,1,s.brick?'#41362f55':'#5d565025');
   if(s.brick)for(let x=(y%2)*9;x<192;x+=18)rect(x,y,1,5,'#54443939');
  }
  const rowHeight=238/s.row,bayWidth=176/s.bays;
  for(let row=0;row<s.row;row++){
   const y=8+rowHeight*row,ledge=y+rowHeight-4;
   rect(4,ledge,184,3,s.frame);rect(4,ledge+3,184,2,'#312b2858');
   for(let bay=0;bay<s.bays;bay++){
    const center=8+(bay+.5)*bayWidth,w=bayWidth*(s.office?.84:s.rail?.65:.55),h=rowHeight*(s.office?.82:.58);
    const left=center-w/2,top=y+rowHeight*.10;
    rect(left-3,top-2,w+6,h+5,s.frame);rect(left-2,top,w+4,h+2,'#27323a');
    const light=c.createLinearGradient(left,top,left+w,top+h);
    light.addColorStop(0,s.glass);light.addColorStop(.48,s.shade);
    light.addColorStop(1,(row*11+bay*7+id)%11===0?'#ab926e':s.glass);
    rect(left,top+1,w,h-1,light);
    rect(left+w*.49,top,1.4,h,'#ced7d36d');rect(left,top+h*.53,w,1,'#161e2577');
    if(s.shutter){rect(left-7,top,4,h,'#526858');rect(left+w+3,top,4,h,'#526858');}
    if(s.rail){
     rect(left-4,top+h-6,w+8,2,'#484e4f');rect(left-5,top+h+2,w+10,3,s.frame);
     for(let x=left-2;x<left+w+2;x+=5)rect(x,top+h-5,1,8,'#4d5655');
    }
    if(!s.office&&row===s.row-1&&bay===Math.floor(s.bays/2)){
     rect(left,top+h*.40,w*.7,h*.85,s.shade); rect(left+w*.47,top+h*.90,2,2,'#c7ae85');
    }
   }
  }
  rect(0,247,192,9,s.frame);rect(0,0,192,5,s.frame);
  rect(0,0,5,256,s.wall);rect(187,0,5,256,s.wall);c.restore();
 });
 return canvas;
}

export function makeMobileBuildings(group,families,material,brightness){
 const parts=[];
 for(let type=0;type<families.length;type++){
  const col=type%3,row=Math.floor(type/3);
  for(const [x,y,z,w,h,d] of families[type]){
   const tint=brightness(),base=y-h/2;
   const add=(cx,cy,cz,width,height,depth,v0,v1)=>{
    const g=new BoxGeometry(width,height,depth).translate(cx,cy,cz);
    const uv=g.attributes.uv,colors=new Float32Array(uv.count*3);
    for(let i=0;i<uv.count;i++){
     const roof=i>=8&&i<16,shade=roof?tint*.70:tint;
     const u=roof?.014:.024+uv.getX(i)*.952;
     const v=roof?.015:.023+(v0+uv.getY(i)*(v1-v0))*.954;
     uv.setXY(i,(col+u)/3,(1-row+v)/2);
     colors[i*3]=colors[i*3+1]=colors[i*3+2]=shade;
    }
    g.setAttribute('color',new Float32BufferAttribute(colors,3));parts.push(g);
   };
   if((type===2||type===4||type===5)&&h>13){
    const step=type===5?.77:.82;
    add(x,base+h*step*.5,z,w,h*step,d,0,step);
    add(x+w*.045,base+h*(1+step)*.5,z-d*.025,w*.83,h*(1-step),d*.82,step,1);
   }else add(x,y,z,w,h,d,0,1);
  }
 }
 if(!parts.length)return;
 const g=mergeGeometries(parts);parts.forEach(part=>part.dispose());
 const mesh=new Mesh(g,material);mesh.receiveShadow=true;group.add(mesh);
}

export function addMobileFacadeRelief(parts,x,z,w,h,d,sideX,sideZ){
 const ledges=h>16?[4.1,h*.57]:[3.8];
 if(sideX){
  const face=x+sideX*(w/2+.035);
  for(const y of ledges)parts.push([face,y,z,.28,.16,d*.92]);
  for(const edge of [-.44,.44])parts.push([face,2.08,z+d*edge,.24,3.96,.19]);
 }
 if(sideZ){
  const face=z+sideZ*(d/2+.035);
  for(const y of ledges)parts.push([x,y,face,w*.92,.16,.28]);
  for(const edge of [-.44,.44])parts.push([x+w*edge,2.08,face,.19,3.96,.24]);
 }
}

export const mobileProfiles = Object.freeze({
 low:    {dpr:1,    px:410000, scale:.83, minScale:.77, fps:30, shadows:false, shadowMap:256, shadowHz:8,  view:140, detailDistance:42, reliefDistance:0,  storefront:53,  vehicleLod:[20,43], trafficTexture:512, shadowRange:0, roadNormal:0,  traffic:8,  parked:2, rain:170, drops:0,  texture:1024, atlas:512,  roadTexture:256, signAtlas:768,  shopAtlas:384, aniso:2},
 medium: {dpr:1.2,  px:560000, scale:.91, minScale:.82, fps:30, shadows:false, shadowMap:512, shadowHz:10, view:175, detailDistance:62, reliefDistance:20, storefront:78,  vehicleLod:[32,64], trafficTexture:768, shadowRange:0, roadNormal:0, traffic:13, parked:4, rain:300, drops:8,  texture:1280, atlas:768,  roadTexture:384, signAtlas:1024, shopAtlas:512, aniso:3},
 high:   {dpr:1.38, px:790000, scale:.98, minScale:.86, fps:60, shadows:true,  shadowMap:512, shadowHz:10, view:215, detailDistance:92, reliefDistance:52, storefront:111, vehicleLod:[54,95], trafficTexture:1024, shadowRange:20, roadNormal:256, traffic:19, parked:5, rain:500, drops:15, texture:1536, atlas:1024, roadTexture:512, signAtlas:1280, shopAtlas:640, aniso:4},
 ultra:  {dpr:1.58, px:1080000,scale:1,   minScale:.90, fps:60, shadows:true,  shadowMap:1024,shadowHz:12, view:255, detailDistance:122,reliefDistance:91, storefront:144, vehicleLod:[80,135],trafficTexture:1536, shadowRange:33, roadNormal:384,traffic:25, parked:7, rain:740, drops:23, texture:2048, atlas:1536, roadTexture:768, signAtlas:1536, shopAtlas:768, aniso:6},
});

export function platformMode(search, location, nativeBridge, navigator, coarsePointer){
 if(location.origin==='https://appassets.androidplatform.net'||
    nativeBridge?.isNativePlatform?.()===true&&nativeBridge.getPlatform?.()==='android')return true;
 const override=new URLSearchParams(search).get('ui');
 if(override==='desktop'||override==='mobile')return override==='mobile';
 return /Android|iPhone|iPad/i.test(navigator.userAgent)||navigator.maxTouchPoints>0&&coarsePointer;
}

export function mobileBudget(base,stage){
 const profile={...base};
 if(stage>=1)profile.drops=0;
 if(stage>=2){profile.shadows=false;profile.shadowMap=256;}
 if(stage>=3)profile.rain=Math.round(profile.rain*.55);
 if(stage>=4){profile.view=Math.max(100,Math.round(profile.view*.79));profile.detailDistance=Math.round(profile.detailDistance*.72);profile.reliefDistance*=.72;profile.storefront=Math.round(profile.storefront*.78);}
 if(stage>=5){profile.traffic=Math.max(5,Math.floor(profile.traffic*.68));profile.parked=Math.min(2,profile.parked);profile.vehicleLod=profile.vehicleLod.map((distance,index)=>index===0?Math.max(20,distance*.78):distance*.78);}
 return profile;
}

export function nextPaint(){
 return new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
}

export async function runWorldSlices(iterator, step){
 let result;
 do{
  await nextPaint();
  result=step(iterator);
 }while(!result.done);
 return result.value;
}

export function createMobileLoading(){
 const node=document.createElement('section');
 node.id='revoraMobileLoading';
 node.hidden=true;
 node.setAttribute('aria-label','Yükleme durumu');
 node.innerHTML='<div class="ml-card"><img class="rvBetaLogo" src="./mobile/oyunlogosu.png" alt=""><p class="ml-brand">MOTRIX</p><h2>Yükleniyor…</h2><p class="ml-status" role="status"></p><progress aria-label="Yükleme sürüyor"></progress><div class="ml-actions"><button type="button">Tekrar dene</button><button type="button">Kapat</button></div></div>';
 document.body.append(node);
 const title=node.querySelector('h2'),status=node.querySelector('.ml-status'),actions=node.querySelector('.ml-actions');
 const [retry,close]=actions.querySelectorAll('button');
 let owner=0;
 return {
  begin(message){
   const ticket=++owner;
   node.hidden=false;node.classList.remove('ml-error');title.textContent='Yükleniyor…';status.textContent=message;
   return ticket;
  },
  step(ticket,message){if(owner===ticket)status.textContent=message;},
  finish(ticket){if(owner===ticket)node.hidden=true;},
  error(ticket,message,again){
   if(owner!==ticket)return;
   node.classList.add('ml-error');title.textContent='Yükleme tamamlanamadı';status.textContent=message;
   retry.onclick=again;close.onclick=()=>{node.hidden=true;};retry.focus();
  },
 };
}

const originalModelSources=new WeakMap();
export function releaseModelTexture(texture){
 const original=originalModelSources.get(texture);
 originalModelSources.delete(texture);
 return original?.data;
}

export async function limitModelTextures(root,limit, active, Source,anisotropy){
 const textures=new Set(),protectedTextures=new Set();
 root.traverse(node=>{
  if(!node.isMesh)return;
  let protectedPart=false;
  for(let owner=node;owner&&owner!==root;owner=owner.parent){
   if(owner.userData.nsPart==='gauge'||owner.userData.nsPart==='plate'){protectedPart=true;break;}
  }
  for(const material of Array.isArray(node.material)?node.material:[node.material]){
   for(const value of Object.values(material))if(value?.isTexture)(protectedPart?protectedTextures:textures).add(value);
  }
 });
 const resized=new Map();
 const replaced=new Set();
 const allTextures=new Set([...textures,...protectedTextures]);
 const replace=(texture,source,original)=>{
  if(texture.source!==original)replaced.add(texture.source);
  texture.dispose();texture.source=source;texture.needsUpdate=true;
 };
 let slice=performance.now();
 try{for(const texture of allTextures){
  if(!active())return false;
  if(texture.isDataTexture||texture.isRenderTargetTexture||texture.isDepthTexture||texture.isCubeTexture)continue;
  if(anisotropy!==undefined)filterMobileTexture(texture,anisotropy);
  if(protectedTextures.has(texture)||texture.isCompressedTexture)continue;
  const original=originalModelSources.get(texture)||texture.source,image=original.data;
  const size=image&&Math.max(image.width,image.height);
  if(!size)continue;
  const old=texture.source;
  if(size<=limit){
   if(old!==original)replace(texture,original,original);
   continue;
  }
  if(Math.max(texture.image.width,texture.image.height)===limit)continue;
  try{
   if(!resized.has(original)){
    const width=Math.max(1,Math.round(image.width*limit/size)),height=Math.max(1,Math.round(image.height*limit/size));
    if(typeof createImageBitmap!=='function')continue;
    const bitmap=await createImageBitmap(image,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'});
    if(!active()){bitmap.close();return false;}
    resized.set(original,new Source(bitmap));
   }
   originalModelSources.set(texture,original);
   replace(texture,resized.get(original),original);
  }catch{
   // Keep the packaged image if the WebView cannot resize this format.
  }
  if(performance.now()-slice>7){await nextPaint();slice=performance.now();}
 }}finally{
  for(const texture of allTextures)replaced.delete(texture.source);
  for(const source of replaced)source.data?.close?.();
 }
 return active();
}
