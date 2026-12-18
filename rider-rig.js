import { Bone, BufferGeometry, Float32BufferAttribute, Group, MathUtils, Matrix4, Quaternion, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';

const { clamp } = MathUtils;
const boneAxis = new Vector3(1, 0, 0);
const fingerAxis = new Vector3(0, 0, 1);
const upAxis = new Vector3(0, 1, 0);
const clutchFallback=[[-.021,.030,.058],[-.039,.027,.053]];
const names = [
  ['Torso', 'Pelvis', 'Neck_1'], ['Head', 'Neck_1', 'Head'],
  ['Right_Upper', 'R_UpperArm', 'R_Forearm'], ['Right_Fore', 'R_Forearm', 'R_Hand'], ['Right_Hand', 'R_Hand', 'R_Finger20'],
  ['Left_Upper', 'L_UpperArm', 'L_Forearm'], ['Left_Fore', 'L_Forearm', 'L_Hand'], ['Left_Hand', 'L_Hand', 'L_Finger20'],
  ['Right_Thigh', 'R_Thigh', 'R_Calf'], ['Right_Shin', 'R_Calf', 'R_Foot'], ['Right_Foot', 'R_Foot', 'R_Toe0'],
  ['Left_Thigh', 'L_Thigh', 'L_Calf'], ['Left_Shin', 'L_Calf', 'L_Foot'], ['Left_Foot', 'L_Foot', 'L_Toe0'],
];

// Keep the entire arm chain. A fixed body-space cut can run through an elbow.
export function makeCockpitArms(source, bones) {
  const arms=['R','L'].map(side=>{
    const chain=new RegExp('(?:^|_)'+side+'_(?:.*arm|.*hand|finger)','i');
    return bones.map(b=>chain.test(b.name));
  });
  return clipRiderSkin(source,(v,side)=>{
    const allowed=arms[side<0?0:1];
    return v.skinIndex.reduce((sum,id,j)=>sum+(allowed[id]?v.skinWeight[j]:0),-.22);
  });
}

function makeJacketSkin(source) {
  return clipRiderSkin(source,(v,side)=>{
    const [x,y]=v.position,width=side*x;
    const opening=MathUtils.lerp(.142,.105,MathUtils.smoothstep(y,.35,.48));
    return Math.min(width,Math.max(width-opening,y-.48));
  });
}

function clipRiderSkin(source,offset) {
  const index=source.index;
  const names=['position','normal','uv','skinIndex','skinWeight'].filter(name=>source.hasAttribute(name));
  const data=Object.fromEntries(names.map(name=>[name,[]]));
  const indices=[],mapped=new Map();
  const vertices=Array.from({length:source.attributes.position.count},(_,i)=>
    Object.fromEntries(names.map(name=>{
      const a=source.getAttribute(name);
      return [name,Array.from({length:a.itemSize},(_,k)=>a.getComponent(i,k))];
    })));
  function intersect(a,b,t) {
    const weights=new Map();
    for(const [vertex,gain] of [[a,1-t],[b,t]]){
      for(let j=0;j<4;j++){
        const id=vertex.skinIndex[j];
        weights.set(id,(weights.get(id)||0)+vertex.skinWeight[j]*gain);
      }
    }
    const keep=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const total=keep.reduce((sum,[,w])=>sum+w,0)||1;
    const out={skinIndex:[],skinWeight:[]};
    for(let j=0;j<4;j++){
      out.skinIndex.push(keep[j]?.[0]||0);
      out.skinWeight.push((keep[j]?.[1]||0)/total);
    }
    for(const name of ['position','normal','uv']){
      if(a[name])out[name]=a[name].map((v,k)=>MathUtils.lerp(v,b[name][k],t));
    }
    return out;
  }
  function triangle(...face){
    for(const vertex of face){
      let id=mapped.get(vertex);
      if(id===undefined){
        id=mapped.size;
        mapped.set(vertex,id);
        for(const name of names)data[name].push(...vertex[name]);
      }
      indices.push(id);
    }
  }
  for(const side of [-1,1]){
    const offsets=vertices.map(v=>offset(v,side));
    for(let i=0;i<index.count;i+=3){
      const face=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      const polygon=[];
      for(let j=0;j<3;j++){
        const a=face[j],b=face[(j+1)%3],x=offsets[a],y=offsets[b];
        if(x>=0)polygon.push(vertices[a]);
        if((x>=0)!==(y>=0)){
          const cut=intersect(vertices[a],vertices[b],x/(x-y));
          polygon.push(cut);
        }
      }
      for(let j=1;j<polygon.length-1;j++)triangle(polygon[0],polygon[j],polygon[j+1]);
    }
  }
  const result=new BufferGeometry();
  for(const name of names){
    const Attribute=name==='skinIndex'?Uint16BufferAttribute:Float32BufferAttribute;
    result.setAttribute(name,new Attribute(data[name],source.getAttribute(name).itemSize));
  }
  result.setIndex(indices);
  result.computeBoundingSphere();
  return result;
}

export function prepareNativeRider(asset) {
  const model = new Group();
  model.name = 'CustomRider';
  model.add(asset);
  const find = name => {
    const bone = asset.getObjectByName('SKEL_' + name);
    if (!bone?.isBone) throw new Error('Karakter eklemi bulunamadı: ' + name);
    return bone;
  };
  const pelvis = find('Pelvis'), spine = find('Spine0'), head = find('Head');
  const world = new Vector3();
  asset.scale.setScalar(.97);
  asset.position.sub(pelvis.getWorldPosition(world));
  const seat = asset.position.clone();
  const hair = asset.getObjectByName('Rider_Hair');
  if (hair) head.attach(hair);
  const upper = asset.getObjectByName('Rider_UpperAndHands');
  const jacket = asset.getObjectByName('Rider_Jacket');
  if (upper && jacket) {
    const exposed=new SkinnedMesh(makeJacketSkin(upper.geometry),upper.material);
    exposed.name='Rider_JacketSkin';
    exposed.bind(upper.skeleton,upper.bindMatrix);
    exposed.bindMode=upper.bindMode;
    asset.add(exposed);
  }

  const links = names.map(([, start, end]) => [find(start), find(end)]);
  const bones = names.map(([name]) => {
    const bone = new Bone();
    bone.name = name;
    model.add(bone);
    return bone;
  });
  const points = links.map(() => [new Vector3(), new Vector3()]);
  const scratch = {
    axis: new Vector3(), bend: new Vector3(), goal: new Vector3(), shift: new Vector3(),
    torso: new Vector3(),
    x: new Vector3(), y: new Vector3(), z: new Vector3(), local: new Vector3(),
    matrix: new Matrix4(), worldQ: new Quaternion(), delta: new Quaternion(),
    parentQ: new Quaternion(), modelQ: new Quaternion(), spineYaw: new Quaternion(),
  };
  const locals = [];
  asset.traverse(bone => {
    if (bone.isMesh) bone.userData.characterPart = bone.name==='Rider_Jacket'||bone.name==='Rider_JacketSkin'?'outfit':'full';
    if (bone.isBone) locals.push([bone, bone.quaternion.clone()]);
  });
  const neutral = new Map(locals);
  const spineRest = spine.getWorldQuaternion(new Quaternion());
  const headRest = head.getWorldQuaternion(new Quaternion());
  const rest = links.map(([start, end], index) => [
    names[index][0], start.getWorldPosition(new Vector3()).toArray(), end.getWorldPosition(new Vector3()).toArray(),
  ]);
  const limbs = [-1, 1].map(side => {
    const prefix = side < 0 ? 'R_' : 'L_';
    const arm = [find(prefix + 'UpperArm'), find(prefix + 'Forearm'), find(prefix + 'Hand')];
    const leg = [find(prefix + 'Thigh'), find(prefix + 'Calf'), find(prefix + 'Foot'), find(prefix + 'Toe0')];
    const fingers = Array.from({length:5}, (_, digit) =>
      Array.from({length:3}, (_, joint) => find(prefix + 'Finger' + digit + joint)));
    return {
      side, arm, leg, fingers, forearmRoll:asset.getObjectByName('RB_'+prefix+'ForeArmRoll'),
      armLengths: arm.slice(1).map(b => b.position.length() * asset.scale.x),
      legLengths: leg.slice(1,3).map(b => b.position.length() * asset.scale.x),
      wrist: new Vector3(), shoulder: new Vector3(), elbow: new Vector3(), knee: new Vector3(),
      ankle: new Vector3(), handQ: new Quaternion(), grip: new Vector3(), error: 0,
      clavicleAnchor:arm[0].position.clone(),
      fingerLengths:fingers.map(chain=>chain.slice(1).map(b=>b.position.length()*asset.scale.x)),
    };
  });

  function localPosition(bone, out) {
    return model.worldToLocal(bone.getWorldPosition(out));
  }

  function applyModelRotation(bone, rotation) {
    bone.parent.getWorldQuaternion(scratch.parentQ).invert();
    model.getWorldQuaternion(scratch.modelQ);
    bone.quaternion.copy(scratch.parentQ).multiply(scratch.modelQ).multiply(rotation);
  }

  function aim(bone, child, target) {
    aimAxis(bone,child.position,target);
  }

  function aimAxis(bone, axis, target) {
    const goal = model.localToWorld(scratch.goal.copy(target));
    bone.parent.worldToLocal(goal).sub(bone.position);
    if (goal.lengthSq() < 1e-8) return;
    const restQ = neutral.get(bone);
    const from = scratch.local.copy(axis).normalize().applyQuaternion(restQ);
    bone.quaternion.copy(scratch.delta.setFromUnitVectors(from, goal.normalize())).multiply(restQ);
  }

  function jointBetween(start, end, lengths, pole, out) {
    const axis = scratch.axis.subVectors(end, start);
    const [upper, lower] = lengths;
    const d = clamp(axis.length(), Math.abs(upper-lower)+.003, upper+lower-.006);
    if (axis.lengthSq() < 1e-8) axis.set(0,0,1);
    axis.normalize();
    const along = (upper*upper - lower*lower + d*d) / (2*d);
    const bend = pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    return out.copy(start).addScaledVector(axis,along)
      .addScaledVector(bend, Math.sqrt(Math.max(0,upper*upper-along*along)));
  }

  function updateDrivers() {
    links.forEach(([a,b], index) => {
      const [start, end] = points[index], proxy = bones[index], [, restStart, restEnd] = rest[index];
      localPosition(a,start);localPosition(b,end);
      const dir = scratch.axis.subVectors(end,start), length = dir.length();
      const restDir = scratch.local.fromArray(restEnd).sub(scratch.goal.fromArray(restStart));
      proxy.position.copy(start);
      proxy.quaternion.setFromUnitVectors(restDir.normalize(),dir.normalize());
      proxy.scale.setScalar(length / Math.max(.02,Math.hypot(...restEnd.map((v,i)=>v-restStart[i]))));
    });
  }

  let posed = true, standing = false;
  function reset() {
    if (!posed) return;
    posed = false;
    standing = false;
    asset.position.copy(seat);
    for (const [bone, q] of locals) bone.quaternion.copy(q);
    for (const limb of limbs) limb.arm[0].position.copy(limb.clavicleAnchor);
    updateDrivers();
  }

  function placeHand(limb, part) {
    const {side, handQ, wrist, grip} = limb;
    const bar = scratch.y.set(-side,0,0).applyQuaternion(part.glove.quaternion).normalize();
    const forward = scratch.x.set(0,-.27,1).applyQuaternion(part.glove.quaternion).normalize();
    const normal = scratch.z.crossVectors(forward,bar).normalize();
    handQ.setFromRotationMatrix(scratch.matrix.makeBasis(forward,bar,normal));
    const reach=side>0?MathUtils.smoothstep(part.clutchContact?.[0][2]??0,.078,.103):0;
    const lift = scratch.local.set(0,.026-reach*.005,-.014+reach*.019).applyQuaternion(part.glove.quaternion);
    grip.copy(part.targetGrip).add(lift);
    wrist.copy(grip).addScaledVector(forward,-.088);
  }

  function curlFingers(limb, clutch, holdingBars=false) {
    for (const [digit, chain] of limb.fingers.entries()) {
      const onLever=holdingBars&&(digit===1||digit===2);
      for (const [joint, bone] of chain.entries()) {
        const base = digit===0 ? .04 : [.14,.33,.20][joint];
        const leverRest=[-.05,-.17,-.09][joint];
        const squeeze=limb.side>0?clutch*[.22,.48,.35][joint]:0;
        const curl=onLever?leverRest+squeeze:base;
        bone.quaternion.copy(neutral.get(bone))
          .multiply(scratch.delta.setFromAxisAngle(fingerAxis,-limb.side*curl));
      }
    }
  }

  const fingerStart=new Vector3(),fingerTarget=new Vector3(),fingerJoint=new Vector3();
  const fingerEnd=new Vector3(),fingerAxisModel=new Vector3(),fingerSegment=new Vector3();
  function fitClutchFingers(limb,part) {
    const pull=part.clutchPull||0;
    for(let digit=1;digit<=2;digit++){
      const [base,middle,tip]=limb.fingers[digit],lengths=limb.fingerLengths[digit];
      const [x,y,z]=part.clutchContact?.[digit-1]??(digit===1?clutchFallback[0]:clutchFallback[1]);
      fingerTarget.set(x+(digit===1?.004:0),y+.006+(1-pull)*.004,z+.008-pull*.013)
        .applyQuaternion(part.glove.quaternion).add(part.targetGrip);
      fingerAxisModel.set(-.07,-.23-.24*pull,1).normalize().applyQuaternion(part.glove.quaternion);
      localPosition(base,fingerStart);
      fingerSegment.subVectors(fingerTarget,fingerStart);
      const extension=MathUtils.smoothstep(fingerSegment.length(),lengths[0]+lengths[1]*1.34,lengths[0]+lengths[1]*1.73);
      fingerAxisModel.lerp(fingerSegment.normalize(),extension).normalize();
      fingerEnd.copy(fingerTarget).addScaledVector(fingerAxisModel,-lengths[1]*.76);
      // Keep the middle joints on the palm side of the contact as the pads pull the lever.
      jointBetween(fingerStart,fingerEnd,lengths,scratch.bend.set(-.17,-.62,-.12).applyQuaternion(part.glove.quaternion),fingerJoint);
      aim(base,middle,fingerJoint);
      aim(middle,tip,fingerEnd);
      aimAxis(tip,fingerSegment.copy(tip.position),fingerTarget);
    }
  }

  function pose(chest, headAim, parts, pull) {
    posed = true;
    standing = false;
    asset.position.copy(seat);
    const torsoDir = scratch.torso.copy(chest).normalize();
    const shoulderYaw=clamp((parts[0].targetGrip.z-parts[1].targetGrip.z)*.95,-.29,.29);
    const spineYaw=scratch.spineYaw.setFromAxisAngle(upAxis,shoulderYaw);
    applyModelRotation(spine,scratch.worldQ.setFromUnitVectors(upAxis,torsoDir).multiply(spineYaw).multiply(spineRest));
    const shift = scratch.shift.set(0,0,0);
    for (const limb of limbs) {
      const part = parts[limb.side<0?0:1];
      limb.arm[0].position.copy(limb.clavicleAnchor);
      placeHand(limb,part);
      localPosition(limb.arm[0],limb.shoulder);
      const reach = scratch.axis.subVectors(limb.wrist,limb.shoulder);
      const maximum = limb.armLengths[0]+limb.armLengths[1]-.032;
      const length = reach.length();
      if (length > maximum) shift.addScaledVector(reach, (length-maximum)/length);
    }
    // Let the shoulders follow the bars before the arms would have to lock or stretch.
    if (shift.lengthSq() > 1e-6) {
      torsoDir.addScaledVector(shift,2.15).normalize();
      applyModelRotation(spine,scratch.worldQ.setFromUnitVectors(upAxis,torsoDir).multiply(spineYaw).multiply(spineRest));
      for (let pass=0;pass<2;pass++) {
        for (const limb of limbs) {
          localPosition(limb.arm[0],limb.shoulder);
          const reach = scratch.axis.subVectors(limb.wrist,limb.shoulder);
          const maximum = limb.armLengths[0]+limb.armLengths[1]-.016;
          const length = reach.length();
          if (length>maximum) asset.position.addScaledVector(reach,(length-maximum)/length);
        }
        asset.position.sub(seat);
        asset.position.y=Math.max(asset.position.y,-.018);
        asset.position.z=clamp(asset.position.z,-.048,.053);
        asset.position.clampLength(0,.12).add(seat);
      }
    }
    const headDir = scratch.axis.copy(headAim).normalize();
    applyModelRotation(head,scratch.worldQ.setFromUnitVectors(upAxis,headDir).multiply(headRest));

    for (const limb of limbs) {
      const part = parts[limb.side<0?0:1], {side,arm,leg} = limb;
      const shoulder = localPosition(arm[0],limb.shoulder);
      const reach = scratch.axis.subVectors(limb.wrist,shoulder), distance=reach.length();
      const extra=clamp(distance-limb.armLengths[0]-limb.armLengths[1]+.009,0,.085);
      if(extra>0){
        shoulder.addScaledVector(reach,extra/distance);
        arm[0].position.copy(arm[0].parent.worldToLocal(model.localToWorld(scratch.goal.copy(shoulder))));
      }
      const pole = scratch.bend.set(side*(.81+.19*pull),-.64,-.26-.23*pull);
      const elbow = jointBetween(shoulder,limb.wrist,limb.armLengths,pole,limb.elbow);
      aim(arm[0],arm[1],elbow);
      aim(arm[1],arm[2],limb.wrist);
      applyModelRotation(arm[2],limb.handQ);
      if (limb.forearmRoll) {
        const wristQ=arm[2].quaternion;
        const twist=2*Math.atan2(wristQ.x,wristQ.w);
        const roll=clamp(Math.atan2(Math.sin(twist),Math.cos(twist))*.53,-.85,.85);
        limb.forearmRoll.quaternion.copy(neutral.get(limb.forearmRoll))
          .multiply(scratch.delta.setFromAxisAngle(boneAxis,roll));
      }
      limb.error = localPosition(arm[2],scratch.local).distanceTo(limb.wrist);
      curlFingers(limb,part.clutchPull||0,true);
      if(side>0)fitClutchFingers(limb,part);

      const hip = localPosition(leg[0],scratch.x), ankle = limb.ankle.copy(part.targetAnkle);
      const knee = jointBetween(hip,ankle,limb.legLengths,scratch.bend.set(side*.24,.12,1),limb.knee);
      aim(leg[0],leg[1],knee);
      aim(leg[1],leg[2],ankle);
      aim(leg[2],leg[3],part.targetToe);
    }
    updateDrivers();
  }

  function poseCrash() {
    posed = true;
    standing = false;
    for (let i=0;i<bones.length;i++) {
      const proxy=bones[i], [start,end]=points[i], [,a,b]=rest[i];
      start.copy(proxy.position);
      end.fromArray(b).sub(scratch.local.fromArray(a)).multiplyScalar(proxy.scale.x).applyQuaternion(proxy.quaternion).add(start);
    }
    asset.position.copy(seat).add(points[0][0]);
    const spineDir=scratch.axis.subVectors(points[0][1],points[0][0]).normalize();
    applyModelRotation(spine,scratch.worldQ.setFromUnitVectors(upAxis,spineDir).multiply(spineRest));
    const headDir=scratch.axis.subVectors(points[1][1],points[1][0]).normalize();
    applyModelRotation(head,scratch.worldQ.setFromUnitVectors(upAxis,headDir).multiply(headRest));
    for (const limb of limbs) {
      const armIndex=limb.side<0?2:5, legIndex=limb.side<0?8:11;
      aim(limb.arm[0],limb.arm[1],points[armIndex][1]);
      aim(limb.arm[1],limb.arm[2],points[armIndex+1][1]);
      aim(limb.arm[2],limb.fingers[2][0],points[armIndex+2][1]);
      aim(limb.leg[0],limb.leg[1],points[legIndex][1]);
      aim(limb.leg[1],limb.leg[2],points[legIndex+1][1]);
      aim(limb.leg[2],limb.leg[3],points[legIndex+2][1]);
    }
  }

  function poseStand() {
    if (standing) return;
    reset();
    standing = true;
    posed = true;
    for (const limb of limbs) {
      const {side,arm,wrist,elbow,armLengths} = limb;
      const shoulder=localPosition(arm[0],limb.shoulder);
      // Stagger the wrists vertically and in depth so the forearms cross without overlap.
      wrist.set(-side*.095,side>0?.37:.31,side>0?.208:.155);
      jointBetween(shoulder,wrist,armLengths,scratch.bend.set(side*.38,-1,.24),elbow);
      aim(arm[0],arm[1],elbow);
      aim(arm[1],arm[2],wrist);
      const across=scratch.x.set(-side,.07,-.21).normalize();
      const thumb=scratch.y.copy(upAxis).addScaledVector(across,-upAxis.dot(across)).normalize();
      scratch.z.crossVectors(across,thumb);
      applyModelRotation(arm[2],scratch.worldQ.setFromRotationMatrix(scratch.matrix.makeBasis(across,thumb,scratch.z)));
      curlFingers(limb,0);
    }
    updateDrivers();
  }

  function eyePosition(out) {
    return head.localToWorld(out.set(.106,.132,0));
  }

  function shoulderPosition(side,out) {
    return limbs[side<0?0:1].arm[0].getWorldPosition(out);
  }

  reset();
  return {model,bones,rest,native:{pose,poseCrash,poseStand,reset,eyePosition,shoulderPosition,limbs}};
}
