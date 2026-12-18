
import {Matrix4,Vector3,MathUtils} from 'three';

const start=-.75, step=.14, bins=15;
const solidParts=new Set(['body','gauge','steering','frame','fairing','tank']);

export function createMobileCameraGuard(){
 const roof=new Float32Array(bins).fill(-Infinity);
 const transform=new Matrix4(),inverse=new Matrix4(),sample=new Vector3(),local=new Vector3();
 const lensDir=new Vector3(),armA=new Vector3(),armB=new Vector3(),edge=new Vector3(),delta=new Vector3();
 const lastBike=new Vector3();
 let horizon=0,extReady=false,lastMode=-1;

 function readBike(root){
  roof.fill(-Infinity);
  root.updateWorldMatrix(true,true);
  inverse.copy(root.matrixWorld).invert();
  for(const part of root.children){
   if(!solidParts.has(part.userData.nsPart))continue;
   part.traverse(mesh=>{
    const positions=mesh.geometry?.attributes.position;
    if(!mesh.isMesh||!positions)return;
    transform.multiplyMatrices(inverse,mesh.matrixWorld);
    for(let i=0;i<positions.count;i++){
     sample.fromBufferAttribute(positions,i).applyMatrix4(transform);
     if(Math.abs(sample.x)>.27||sample.y<.68)continue;
     const bin=Math.floor((sample.z-start)/step);
     if(bin>=0&&bin<bins)roof[bin]=Math.max(roof[bin],sample.y);
    }
   });
  }
 }
 function clear(localLens,near,eyeBlend,aspect,rig,chassis){
  if(eyeBlend<.005)return localLens;
  const pad=Math.min(.15,near*(1.3+.32*aspect)+.026);
  const bin=Math.floor((localLens.z-start)/step);
  let top=-Infinity;
  for(let i=Math.max(0,bin-1);i<=Math.min(bins-1,bin+1);i++)top=Math.max(top,roof[i]);
  if(Number.isFinite(top))localLens.y=Math.max(localLens.y,top+pad);
  if(!rig?.limbs)return localLens;
  for(const limb of rig.limbs){
   const arm=limb.arm;
   for(let joint=0;joint<2;joint++){
    chassis.worldToLocal(arm[joint].getWorldPosition(armA));
    chassis.worldToLocal(arm[joint+1].getWorldPosition(armB));
    edge.subVectors(armB,armA);delta.subVectors(localLens,armA);
    const t=MathUtils.clamp(delta.dot(edge)/Math.max(edge.lengthSq(),1e-5),0,1);
    sample.copy(armA).addScaledVector(edge,t);
    const radius=pad+(joint===0?.065:.056);
    const planar=(localLens.x-sample.x)**2+(localLens.z-sample.z)**2;
    if(planar<radius*radius&&Math.abs(localLens.y-sample.y)<radius)
     localLens.y=Math.max(localLens.y,sample.y+Math.sqrt(radius*radius-planar));
   }
  }
  return localLens;
 }
 return {
  readBike,
  reset(){horizon=0;extReady=false;lastMode=-1;},
  prepare(lens,pitch,blend,near,aspect,rig,chassis){
   const lift=MathUtils.smoothstep(pitch,.17,1.09)*blend;
   lens.y+=.105*lift;lens.z+=.16*lift;
   return clear(lens,near,blend,aspect,rig,chassis);
  },
  finish(camera,chassis,rig,blend,dt){
   if(blend>.005){
    chassis.worldToLocal(local.copy(camera.position));
    clear(local,camera.near,blend,camera.aspect,rig,chassis);
    camera.position.copy(chassis.localToWorld(local));
   }
   lensDir.set(0,0,-1).applyQuaternion(camera.quaternion);
   const elevation=Math.asin(MathUtils.clamp(lensDir.y,-1,1));
   const correction=(elevation-MathUtils.clamp(elevation,-.24,.09))*blend;
   horizon=MathUtils.damp(horizon,correction,Math.abs(correction)>Math.abs(horizon)?15:9,dt);
   if(Math.abs(horizon)>.001)camera.rotateX(-horizon);
  },
  exterior(camera,bike,desired,mode,dt){
   delta.subVectors(bike.position,lastBike);
   if(!extReady||mode!==lastMode||delta.lengthSq()>64)camera.position.copy(desired);
   else camera.position.add(delta).lerp(desired,1-Math.exp(-7*dt));
   lastBike.copy(bike.position);lastMode=mode;extReady=true;
   edge.subVectors(camera.position,bike.position);
   if(edge.lengthSq()<9)camera.position.copy(desired);
  },
 };
}

