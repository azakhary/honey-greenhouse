import {Vector3,Quaternion,MathUtils} from 'three'

const tau=2*Math.PI
const {lerp,smoothstep:ease}=MathUtils
const metres=1.75/1500
const rocker=new Vector3(1,0,0),up=new Vector3(0,1,0)
const lower=(a,b)=>.5*(a+b-Math.sqrt((a-b)**2+14**2))

// The donor only runs straight ahead. During an aimed cast, place each
// boot along the actual line of travel and solve its knee toward the front
// of the armour. Leave the captured run untouched when facing forward.
function makeLeg(rest,i,side){
  const hip=new Vector3(),ankle=new Vector3(),ray=new Vector3(),knee=new Vector3()
  const thigh=rest[i+1].clone().sub(rest[i]),shin=rest[i+2].clone().sub(rest[i+1])
  const a=thigh.length(),b=shin.length(),limit=a+b-9
  thigh.normalize()
  shin.normalize()
  const parent=new Quaternion(),child=new Quaternion(),boot=new Quaternion()
  const inverseHip=new Quaternion()
  function plant(q,phase,stride,x,z,run){
    hip.copy(rest[i]).sub(rest[0]).applyQuaternion(q[0])
    const angle=tau*(phase+(side>0?0:.5)-.113)
    const wave=Math.cos(angle)
    // The first two harmonics give a nearly linear support path. The
    // return happens on the raised half, clear of the planted boot.
    const along=-Math.sin(angle)*(1+(1-wave)/3)*stride/(metres*tau)
    const lift=1-ease(wave,-.48,.852)
    const out=side*x
    const width=80+159*Math.abs(x)+along*out
    // Keep the feet in their own lanes even on a full lateral stride.
    ankle.x=side*lower(-lower(-width,-48),495)
    ankle.z=along*z+8-16*lift
    const roll=(.067+.31*run)*lift
    ankle.y=133*Math.cos(roll)+157*Math.sin(roll)+(78+77*run)*lift
    boot.setFromAxisAngle(up,.18*x+.077*side)
    boot.multiply(child.setFromAxisAngle(rocker,roll))
    const dx=ankle.x-hip.x,dz=ankle.z-hip.z
    return ankle.y-hip.y+Math.sqrt(Math.max(0,limit*limit-dx*dx-dz*dz))
  }
  function solve(q,height,weight){
    hip.y+=height
    ray.subVectors(ankle,hip)
    const d=ray.length(),k=(a*a-b*b+d*d)/(2*d)
    ray.multiplyScalar(1/d)
    knee.set(.18*side,0,1)
    knee.addScaledVector(ray,-knee.dot(ray)).setLength(Math.sqrt(Math.max(0,a*a-k*k)))
    knee.addScaledVector(ray,k)
    ray.multiplyScalar(d).sub(knee)
    parent.setFromUnitVectors(thigh,knee.normalize())
    child.setFromUnitVectors(shin,ray.normalize())
    q[i].slerp(inverseHip.copy(q[0]).invert().multiply(parent),weight)
    q[i+1].slerp(parent.invert().multiply(child),weight)
    q[i+2].slerp(child.invert().multiply(boot),weight)
  }
  function stand(q,x,y,z,turn,pitch){
    hip.copy(rest[i]).sub(rest[0]).applyQuaternion(q[0])
    ankle.set(x,133*Math.cos(pitch)+145*Math.sin(pitch)+y,z)
    boot.setFromAxisAngle(up,turn).multiply(child.setFromAxisAngle(rocker,pitch))
    return ankle.y-hip.y+Math.sqrt(Math.max(0,limit*limit-(x-hip.x)**2-(z-hip.z)**2))
  }
  return {plant,stand,solve}
}
export function createStride(rest){
  const left=makeLeg(rest,23,1),right=makeLeg(rest,44,-1)
  let x=0,z=1,w=0
  function length(dt,steer,speed,stride){
    const track=1-Math.exp(-dt*16)
    x=lerp(x,Math.sin(steer),track)
    z=lerp(z,Math.cos(steer),track)
    const cross=ease(speed,.84,2.2)*ease(1-z,.007,.42)
    w=lerp(w,cross,1-Math.exp(-dt*17))
    return stride*(1-w*.349)
  }
  function apply(p,phase,stride,fast){
    if(w<.001)return
    const a=left.plant(p.q,phase,stride,x,z,fast)
    const b=right.plant(p.q,phase,stride,x,z,fast)
    const bounce=1-Math.cos(tau*2*(phase-.113))
    const height=lower(lower(a,b),705+19*bounce)
    p.hip.y=lerp(p.hip.y,height,w)
    left.solve(p.q,height,w)
    right.solve(p.q,height,w)
  }
  return {length,apply}
}

// The heels remain in world space while the visor follows a threat. Pick up
// the trailing boot, aim a fraction ahead of the turn and set it down before
// picking up the other one. This uses the same knees as the running stride.
export function createPivot(rest){
  const legs=[makeLeg(rest,23,1),makeLeg(rest,44,-1)]
  const heading=[0,0]
  let active=-1,t=0,to=0,from=0,reset=true
  function plant(p,i,u){
    const side=1-2*i
    const step=Math.sin(u*Math.PI)**2
    const x=129*side,z=122*side-11
    const c=Math.cos(heading[i]),s=Math.sin(heading[i])
    return legs[i].stand(p.q,c*x+s*z-p.hip.x,step*32,c*z-s*x-p.hip.z,
      heading[i]+side*.16,step*.094)
  }
  return (p,g,dt)=>{
    if(!g?.weight){reset=true;return}
    const turn=dt*MathUtils.clamp(g.turn,-6,6)
    if(reset||Math.abs(g.turn)>6){
      heading[0]=heading[1]=0
      active=-1
      reset=false
    }else{
      for(let i=0;i<2;i++)heading[i]=MathUtils.clamp(heading[i]-turn,-.94,.94)
      if(active>=0){
        from-=turn
        to-=turn
        t=Math.min(1,t+dt/.145)
        heading[active]=lerp(from,to,ease(t,0,1))
        if(t===1)active=-1
      }
    }
    if(active<0){
      const next=Math.abs(heading[0])>Math.abs(heading[1])?0:1
      if(Math.abs(heading[next])>.19){
        active=next
        from=heading[next]
        to=MathUtils.clamp(g.turn*.192,-.78,.78)
        t=0
      }
    }
    const a=plant(p,0,active===0?t:0)
    const b=plant(p,1,active===1?t:0)
    p.hip.y=lower(lower(a,b),p.hip.y)
    legs[0].solve(p.q,p.hip.y,1)
    legs[1].solve(p.q,p.hip.y,1)
  }
}
