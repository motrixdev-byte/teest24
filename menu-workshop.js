import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Path, PlaneGeometry, PMREMGenerator, PointLight, RepeatWrapping, Scene, Shape, SRGBColorSpace, TorusGeometry,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

function batchMobileWorkshop(room) {
  const sets = new Map();
  room.updateMatrixWorld(true);
  room.traverse(object => {
    if (!object.isMesh || Array.isArray(object.material) || object.material.transparent) return;
    const geometry = object.geometry;
    const format = Object.entries(geometry.attributes).map(([name, value]) => name + value.itemSize).join(',');
    const key = [object.material.id, object.receiveShadow, !!geometry.index, format].join('|');
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(object);
  });
  const unused = new Set();
  for (const objects of sets.values()) {
    if (objects.length < 2) continue;
    const inputs = objects.map(object => object.geometry.clone().applyMatrix4(object.matrixWorld));
    const geometry = mergeGeometries(inputs);
    inputs.forEach(input => input.dispose());
    if (!geometry) continue;
    const batch = new Mesh(geometry, objects[0].material);
    batch.receiveShadow = objects[0].receiveShadow;
    room.add(batch);
    for (const object of objects) {
      unused.add(object.geometry);
      object.removeFromParent();
    }
  }
  room.traverse(object => unused.delete(object.geometry));
  unused.forEach(geometry => geometry.dispose());
}


function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  return result;
}

export function createMenuWorkshop(renderer, captureReflections) {
  const room = new Group();
  room.name = 'Revora_Workshop';
  room.visible = false;
  const standard = (color, roughness = .75, metalness = .08) => new MeshStandardMaterial({color, roughness, metalness});
  const wall = standard(0x706c65, .87), frame = standard(0x242731, .58), rubber = standard(0x191b1d, .93);
  const zinc = standard(0xb7bfc7, .28, .72), red = standard(0x6e2024, .42, .30);
  const worktop = standard(0x51463c, .79), slots = standard(0x252b30);
  const stripe = new MeshBasicMaterial({color:0x9d6837});
  const led = new MeshStandardMaterial({color:0xfff1dc,emissive:0xffebcf,emissiveIntensity:.48,roughness:.56});
  const redLed = new MeshStandardMaterial({color:0xe37763,emissive:0xff4830,emissiveIntensity:.50,roughness:.5});
  const cube = new BoxGeometry();
  function box(material, x, y, z, w, h, d, parent=room) {
    const object = new Mesh(cube, material);
    object.position.set(x,y,z);
    object.scale.set(w,h,d);
    parent.add(object);
    return object;
  }
  function panel(map, width, height, x, y, z, lit=false) {
    const material=lit?new MeshStandardMaterial({map,roughness:.7}):new MeshBasicMaterial({map,toneMapped:false});
    const object = new Mesh(new PlaneGeometry(width,height),material);
    object.position.set(x,y,z);
    object.rotation.y = Math.PI;
    room.add(object);
    return object;
  }
  const tile = texture(512,512,c=>{
    c.fillStyle='#5f605e';c.fillRect(0,0,512,512);
    for(let i=0;i<145;i++){
      const x=(i*137+i*i*37)%499,y=(i*67+i*i*17)%499,r=15+(i*13)%56;
      const patch=c.createRadialGradient(x,y,0,x,y,r);
      patch.addColorStop(0,i%3?'#302d2721':'#a8a59a24');patch.addColorStop(1,'#00000000');
      c.fillStyle=patch;c.fillRect(x-r,y-r,r*2,r*2);
    }
    const pixels=c.getImageData(0,0,512,512);
    for(let i=0;i<pixels.data.length;i+=4){
      const grain=((Math.imul(i+331,2246822519)>>>17)%17)-8;
      for(let k=0;k<3;k++)pixels.data[i+k]+=grain;
    }
    c.putImageData(pixels,0,0);
    c.strokeStyle='#333330';c.lineWidth=2;c.strokeRect(0,0,512,512);
    c.strokeStyle='#c1bdb235';c.lineWidth=1;c.strokeRect(2,2,508,508);
  });
  tile.wrapS=tile.wrapT=RepeatWrapping;
  tile.repeat.set(6,5);
  const floor=new Mesh(new PlaneGeometry(17,15),new MeshStandardMaterial({map:tile,bumpMap:tile,bumpScale:.017,roughness:.46,metalness:.10}));
  floor.rotation.x=-Math.PI/2;floor.position.set(0,-.015,-1);
  floor.receiveShadow=true;
  room.add(floor);
  const concrete=tile.clone();
  concrete.repeat.set(4,1);
  wall.map=concrete;
  wall.bumpMap=concrete;
  wall.bumpScale=.010;
  box(wall,0,2.32,4.20,16,4.65,.24);
  box(frame,0,.61,4.04,16,1.22,.13);
  box(stripe,0,1.23,3.96,16,.027,.02);
  for(const side of [-1,1])box(wall,side*7.96,2.32,-1,.25,4.65,10.5);
  box(frame,0,4.42,-.12,16,.25,8.4);
  for(const z of [-2.4,1.5,3.22]){
    box(slots,0,4.21,z,15.6,.2,.19);
    for(const x of [-3.5,2.8]){
      box(frame,x,4.07,z,4.37,.10,.3);
      box(led,x,4.012,z,4.23,.027,.14);
    }
  }
  for(const x of [-6.7,-4.05,3.8,6.7]){
    box(frame,x,2.29,3.96,.17,4.44,.2);
    box(zinc,x,2.29,3.837,.025,4.18,.026);
  }
  // Powder-coated drawers, recessed pulls and a perforated steel tool board.
  box(frame,1.22,.54,3.39,3.4,1.02,.84);
  box(worktop,1.22,1.08,3.31,3.65,.13,1.03);
  for(const x of [.08,1.22,2.36])for(const y of [.24,.47,.70,.91]){
    box(red,x,y,2.953,1.07,.18,.065);box(rubber,x,y+.044,2.912,.43,.049,.018);
    box(zinc,x,y+.027,2.894,.40,.017,.028);
  }
  const pegboard=texture(384,192,c=>{
    c.fillStyle='#464d50';c.fillRect(0,0,384,192);
    for(let y=10;y<190;y+=12)for(let x=10;x<380;x+=12){
      c.fillStyle='#25282a';c.beginPath();c.arc(x,y,1.38,0,Math.PI*2);c.fill();
      c.fillStyle='#b8b9b22d';c.fillRect(x-1,y+2,3,1);
    }
  });
  box(frame,1.23,1.77,3.966,3.04,1.24,.13);
  panel(pegboard,2.96,1.17,1.23,1.77,3.894,true).receiveShadow=true;
  const spannerOutline=new Shape();
  spannerOutline.moveTo(-.042,-.146);
  spannerOutline.quadraticCurveTo(-.064,-.19,-.035,-.218);
  spannerOutline.quadraticCurveTo(0,-.245,.035,-.218);
  spannerOutline.quadraticCurveTo(.064,-.19,.036,-.146);
  spannerOutline.lineTo(.020,.101);spannerOutline.lineTo(.052,.139);spannerOutline.lineTo(.054,.207);
  spannerOutline.lineTo(.029,.219);spannerOutline.lineTo(.029,.176);
  spannerOutline.lineTo(0,.152);spannerOutline.lineTo(-.026,.175);spannerOutline.lineTo(-.026,.220);
  spannerOutline.lineTo(-.054,.204);spannerOutline.lineTo(-.054,.144);
  spannerOutline.lineTo(-.022,.103);spannerOutline.closePath();
  const ringHole=new Path();ringHole.absarc(0,-.194,.023,0,Math.PI*2,true);spannerOutline.holes.push(ringHole);
  const spanner=new ExtrudeGeometry(spannerOutline,{depth:.018,bevelEnabled:true,bevelThickness:.003,bevelSize:.003,bevelSegments:1,curveSegments:10});
  for(let i=0;i<7;i++){
    const wrench=new Mesh(spanner,zinc),size=.87+i*.108;
    wrench.position.set(2.31-i*.245,1.97-size*.13,3.838);
    wrench.scale.setScalar(size);wrench.rotation.z=(i%3-1)*.055;wrench.castShadow=true;
    room.add(wrench);
  }
  const screwdriver=new CylinderGeometry(.026,.023,.16,12),shaft=new CylinderGeometry(.007,.007,.21,9);
  for(const [x,y,color] of [[.38,1.82,red],[.16,1.67,rubber],[-.05,1.84,red]]){
    const grip=new Mesh(screwdriver,color),tip=new Mesh(shaft,zinc);
    grip.position.set(x,y,3.804);tip.position.set(x,y-.172,3.805);grip.castShadow=true;
    room.add(grip,tip);
    box(zinc,x,y-.263,3.805,.021,.045,.009);
  }
  const pliers=new Group();pliers.position.set(.60,1.78,3.804);room.add(pliers);
  for(const side of [-1,1]){
    const jaw=box(zinc,side*.025,.084,0,.029,.153,.021,pliers);
    jaw.rotation.z=side*.16;jaw.castShadow=true;
    const handle=box(red,side*.043,-.075,0,.047,.184,.038,pliers);
    handle.rotation.z=side*.26;handle.castShadow=true;
  }
  const hinge=new Mesh(new CylinderGeometry(.024,.024,.04,12),zinc);
  hinge.rotation.x=Math.PI/2;pliers.add(hinge);
  box(frame,1.23,2.37,3.73,3.16,.09,.39);
  box(led,1.23,2.316,3.55,2.91,.018,.066);
  for(let i=0;i<6;i++){
    const x=-.15+i*.24;
    box(i%3===0?red:slots,x,1.25,3.68,.143,.22,.135);
    box(zinc,x,1.375,3.68,.062,.027,.06);
  }
  // Backlit wall sign and a separate, understated technical print.
  const sign=texture(1024,352,c=>{
    c.fillStyle='#121922';c.fillRect(0,0,1024,352);
    c.strokeStyle='#303e4e';c.lineWidth=4;c.strokeRect(20,20,984,312);
    c.textAlign='center';c.textBaseline='middle';c.font='700 131px Arial';
    if('letterSpacing' in c)c.letterSpacing='15px';
    c.shadowColor='#98cbff72';c.shadowBlur=10;c.fillStyle='#e6f2ff';c.fillText('MOTRIX',512,176,845);
    c.shadowColor='#ff605779';c.shadowBlur=8;c.fillStyle='#f57261';c.font='700 43px Arial';
    c.shadowBlur=0;
  });
  box(frame,1.24,3.11,3.97,3.72,1.33,.17);
  panel(sign,3.60,1.23,1.24,3.11,3.872);
  box(redLed,1.24,2.445,3.839,3.61,.021,.025);
  const print=texture(448,352,c=>{
    c.fillStyle='#18293a';c.fillRect(0,0,448,352);c.strokeStyle='#344b5e';c.lineWidth=1;
    for(let x=24;x<435;x+=20){c.beginPath();c.moveTo(x,20);c.lineTo(x,332);c.stroke();}
    for(let y=20;y<340;y+=20){c.beginPath();c.moveTo(23,y);c.lineTo(427,y);c.stroke();}
    c.lineWidth=3;c.strokeStyle='#92aec1';
    for(const x of [108,342])for(const r of [49,34,6]){c.beginPath();c.arc(x,231,r,0,Math.PI*2);c.stroke();}
    c.beginPath();c.moveTo(108,231);c.lineTo(186,218);c.lineTo(269,147);c.lineTo(342,231);c.lineTo(305,126);c.lineTo(328,113);c.moveTo(269,147);c.lineTo(229,115);c.lineTo(183,129);c.lineTo(155,169);c.lineTo(194,196);c.lineTo(257,185);c.moveTo(155,169);c.lineTo(96,161);c.lineTo(82,150);c.lineTo(180,151);c.stroke();
    c.strokeStyle='#64859a';c.lineWidth=1;c.strokeRect(20,17,407,316);
  });
  box(frame,-1.65,2.71,3.98,1.75,1.44,.14);
  panel(print,1.56,1.25,-1.65,2.71,3.899);
  for(const y of [.51,1.43,2.38])box(zinc,-3.95,y,3.50,1.59,.065,.85);
  for(const x of [-4.74,-3.17])box(frame,x,1.47,3.55,.07,2.96,.73);
  const tyre=new TorusGeometry(.34,.102,8,32);
  for(const x of [-4.42,-3.92,-3.43])for(const y of [.98,1.90]){
    const object=new Mesh(tyre,rubber);
    object.position.set(x,y,3.48);object.rotation.y=.94;room.add(object);
  }
  const drum=new Mesh(new CylinderGeometry(.29,.29,.85,20),red);
  drum.position.set(3.64,.43,3.14);room.add(drum);
  for(const y of [.18,.69]){
    const hoop=new Mesh(new CylinderGeometry(.304,.304,.027,20),zinc);hoop.position.set(3.64,y,3.14);room.add(hoop);
  }
  const caseShell=standard(0x303b43,.64),tray=standard(0x161b20,.93);
  function toolCase(x,z,yaw,open){
    const group=new Group();group.position.set(x,0,z);group.rotation.y=yaw;room.add(group);
    box(caseShell,0,.078,0,.83,.147,.52,group);
    for(const side of [-1,1]){
      box(rubber,side*.352,.078,0,.105,.159,.533,group);
      box(zinc,side*.242,.082,-.270,.073,.066,.027,group);
    }
    box(rubber,0,.095,-.330,.24,.032,.038,group);
    for(const side of [-1,1])box(rubber,side*.106,.094,-.295,.035,.036,.084,group);
    if(!open){
      box(caseShell,0,.178,0,.83,.062,.52,group);
      for(let i=-3;i<=3;i++)box(rubber,i*.095,.213,0,.020,.013,.42,group);
      return;
    }
    box(tray,0,.153,-.012,.63,.024,.42,group);
    const lid=box(caseShell,0,.371,.358,.83,.46,.067,group);
    lid.rotation.x=-.43;lid.castShadow=true;
    const lining=box(tray,0,.369,.317,.66,.365,.026,group);lining.rotation.x=-.43;
    const socket=new CylinderGeometry(.030,.034,.065,12),inner=new CylinderGeometry(.017,.017,.004,8);
    for(let i=0;i<7;i++){
      const sleeve=new Mesh(socket,zinc),hole=new Mesh(inner,rubber),size=.72+i*.096,posX=-.252+i*.084;
      sleeve.position.set(posX,.188+size*.016,-.086);
      sleeve.scale.setScalar(size);hole.scale.setScalar(size);
      hole.position.set(posX,sleeve.position.y+.034*size,-.086);group.add(sleeve,hole);
    }
    const ratchet=new Mesh(shaft,zinc);ratchet.position.set(-.014,.184,.087);ratchet.rotation.z=Math.PI/2;group.add(ratchet);
    box(rubber,-.114,.186,.087,.15,.03,.034,group);
    const ratchetHead=new Mesh(new CylinderGeometry(.036,.036,.024,14),zinc);
    ratchetHead.position.set(.099,.186,.087);group.add(ratchetHead);
  }
  const openCase=[-.05,-1.02],closedCase=[.92,-1.18];
  toolCase(...openCase,-.22,true);
  toolCase(...closedCase,.31,false);
  const contact=texture(128,128,c=>{
    const shade=c.createRadialGradient(64,64,5,64,64,63);
    shade.addColorStop(0,'#000000ce');shade.addColorStop(.45,'#0000009c');shade.addColorStop(1,'#00000000');
    c.fillStyle=shade;c.fillRect(0,0,128,128);
  });
  const shadow=new Mesh(new PlaneGeometry(1.52,2.65),new MeshBasicMaterial({map:contact,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  shadow.rotation.set(-Math.PI/2,0,-.95);shadow.position.y=.007;room.add(shadow);
  const stance=shadow.clone();stance.scale.set(.48,.31,1);stance.position.set(-.98,.008,.68);room.add(stance);
  for(const [x,z] of [openCase,closedCase]){
    const caseShadow=shadow.clone();caseShadow.scale.set(.70,.30,1);caseShadow.position.set(x,.006,z);room.add(caseShadow);
  }
  room.add(new HemisphereLight(0xc1cad5,0x514336,1.08));
  const key=new DirectionalLight(0xffe9d0,2.05);key.position.set(-3,4.2,-3.8);room.add(key,key.target);
  key.castShadow=captureReflections;
  key.shadow.mapSize.set(1024,1024);key.shadow.bias=-.0007;key.shadow.normalBias=.028;
  Object.assign(key.shadow.camera,{left:-5,right:5,bottom:-4.7,top:4.7,near:.3,far:16});
  key.shadow.camera.updateProjectionMatrix();
  const fill=new DirectionalLight(0xbdd2e6,1.06);fill.position.set(3,3.6,2.4);room.add(fill,fill.target);
  const benchLight=new PointLight(0xffe4bf,7,5,2);benchLight.position.set(1.23,2.25,3.22);if(captureReflections)room.add(benchLight);
  const glow=new PointLight(0xff7757,3,3.5,2);glow.position.set(1.25,2.54,3.64);if(captureReflections)room.add(glow);
  if(!captureReflections)batchMobileWorkshop(room);
  if(captureReflections){
    const reflectionScene=new Scene();
    reflectionScene.background=new Color(0x20242a);
    room.visible=true;room.position.y=-1.25;reflectionScene.add(room);
    const pmrem=new PMREMGenerator(renderer);
    try{room.userData.reflection=pmrem.fromScene(reflectionScene,.075,.12,19);}
    catch(error){console.warn('Atölye yansıması hazırlanamadı',error);}
    finally{pmrem.dispose();reflectionScene.remove(room);room.position.y=0;room.visible=false;}
  }
  return room;
}
