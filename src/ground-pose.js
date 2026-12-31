import {Matrix4,Vector3,MathUtils} from 'three'
import rig from '../motion/rig.json' with {type:'json'}
import {riseAt} from './combat/run.js'

// The plated gloves are longer than the original performer's arms. When
// the hands first catch her they must flex, or they prop both boots up
// in mid-air throughout the seated part of the take.
const pivots=rig.rest.map(v=>new Vector3(...v))
const shoulder=new Vector3(),joint=new Vector3()
const step=MathUtils.smoothstep
const transform=new Matrix4()

// Rotate around a joint, optionally after its parent has moved it.
function turn(matrices,start,end,pivot,angle,dy=0,dz=0){
  const m=transform.makeRotationX(angle)
  const c=m.elements[5],s=m.elements[6],{y,z}=pivot
  m.setPosition(0,y*(1-c)+z*s+dy,z*(1-c)-y*s+dz)
  for(let i=start;i<=end;i++)matrices[i].premultiply(m)
}

function contactSet(count){
  const y=new Float32Array(count),z=new Float32Array(count)
  let used=0
  return {
    reset(){used=0},
    add(a,b){y[used]=a;z[used++]=b},
    height(angle){
      const c=Math.cos(angle),s=Math.sin(angle)
      let low=Infinity
      for(let i=0;i<used;i++)low=Math.min(low,y[i]*c-z[i]*s)
      return low
    }
  }
}

function support(g,matrices,start,target,weight){
  if(!weight)return
  const arm=start===6||start===27
  const pivot=arm?start+1:start
  joint.copy(pivots[pivot]).applyMatrix4(matrices[pivot])
  shoulder.copy(pivots[start]).applyMatrix4(matrices[start])
  const y=joint.y-shoulder.y,z=joint.z-shoulder.z
  const initial=g.height(0)
  // A leg travels down about the hip. An arm folds about the shoulder
  // and elbow in opposite directions to keep the palm beside the body.
  if(arm){
    // Ease the knuckles off the floor as the weight moves onto the heel.
    // A hard clamp here reverses the heavy forearm in a single frame.
    const difference=target-initial,soft=64
    if(difference<=-soft)return
    if(difference<soft)target=initial+(difference+soft)**2/(4*soft)
  }else if(initial<=target)return
  let lo=0,hi=arm?.92:.62
  for(let n=0;n<10;n++){
    const mid=(lo+hi)/2,angle=arm?-mid:mid
    const dy=arm?y*(Math.cos(.75*mid)-1)-z*Math.sin(.75*mid):0
    const low=g.height(angle)+joint.y*(1-Math.cos(angle))+joint.z*Math.sin(angle)+dy
    if(arm?low<target:low>target)lo=mid
    else hi=mid
  }
  const angle=(lo+hi)*.5*weight
  if(arm){
    const bend=.75*angle,c=Math.cos(bend),s=Math.sin(bend)
    turn(matrices,start,start,shoulder,bend)
    turn(matrices,pivot,start+16,joint,-angle,y*(c-1)-z*s,z*(c-1)+y*s)
  }else turn(matrices,start,start+2,joint,angle)
}

// Rivetland's downed takes have no vertical root track. Use the actual
// moving silhouette for the ground plane, including contact on the hands.
export function createGroundPose(proxy){
  const positions=proxy.attributes.position.array,bind=proxy.attributes.orbitBind.array
  function group(bone){
    if(bone===25||bone===46)return bone-2
    if(bone>=7&&bone<=22)return 6
    if(bone>=28&&bone<=43)return 27
    return 0
  }
  const sets=[]
  for(const start of [6,27,23,44]){
    let count=0
    for(let i=0;i<bind.length;i+=4)if(group(bind[i])===start)count++
    sets[start]=contactSet(count)
  }
  function measure(matrices,seat){
    let low=Infinity,hips=Infinity
    for(let i=0,j=0;i<positions.length;i+=3,j+=4){
      const x=positions[i],y=positions[i+1],z=positions[i+2],bone=bind[j],w=bind[j+2]
      const a=matrices[bone].elements,b=matrices[bind[j+1]].elements
      const p=a[1]*x+a[5]*y+a[9]*z+a[13],q=b[1]*x+b[5]*y+b[9]*z+b[13]
      const h=p+(q-p)*w
      low=Math.min(low,h)
      if(!seat)continue
      if(bone===0)hips=Math.min(hips,h)
      const id=group(bone)
      if(id){
        const r=a[2]*x+a[6]*y+a[10]*z+a[14],s=b[2]*x+b[6]*y+b[10]*z+b[14]
        sets[id].add(h,r+(s-r)*w)
      }
    }
    return seat?hips:low
  }
  return function groundPose(matrices,age){
    const arms=step(age,.542,.688)*(1-step(age,riseAt+.235,riseAt+.38))
    const feet=step(age,.605,.888)*(1-step(age,riseAt-.055,riseAt+.235))
    if(arms||feet){
      sets[6].reset();sets[27].reset();sets[23].reset();sets[44].reset()
      const seat=measure(matrices,true)
      const target=MathUtils.lerp(seat,Math.min(seat,sets[44].height(0)),step(age,riseAt-.11,riseAt+.032))
      support(sets[6],matrices,6,target,arms)
      support(sets[27],matrices,27,target,arms*(1-step(age,riseAt+.046,riseAt+.158)))
      support(sets[23],matrices,23,target,feet)
      support(sets[44],matrices,44,target,step(age,.579,.684)*(1-step(age,riseAt-.027,riseAt+.102)))
    }
    const low=measure(matrices,false)
    for(const m of matrices)m.elements[13]-=low
  }
}
