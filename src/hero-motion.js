import {Matrix4,Vector3,Quaternion,Euler,MathUtils} from 'three'
import {createStride,createPivot} from './stride.js'
import {createGauntlets} from './gauntlets.js'
import {sampler} from './pose-sampler.js'
import {riseAt,respawnSeconds} from './combat/run.js'
import clips from '../motion/poses.json' with {type:'json'}
import rig from '../motion/rig.json' with {type:'json'}

const rest=rig.rest.map(p=>new Vector3(...p))
const up=new Vector3(0,1,0)
const {smoothstep,lerp}=MathUtils
const pose=()=>({q:rest.map(()=>new Quaternion()),hip:new Vector3()})
const leg=i=>(i>=23&&i<=25)||i>=44
const wrap=x=>x-Math.floor(x)

function mix(dst,src,t){
  dst.hip.lerp(src.hip,t)
  for(let i=0;i<47;i++)dst.q[i].slerp(src.q[i],t)
}

function palette(){
  const matrices=rest.map(()=>new Matrix4())
  const pivot=new Vector3(),temp=new Vector3()
  return {matrices,write(p){
    for(let i=0;i<47;i++){
      const v=pivot.copy(i?rest[i]:p.hip)
      v.sub(temp.copy(rest[i]).applyQuaternion(p.q[i]))
      matrices[i].makeRotationFromQuaternion(p.q[i]).setPosition(v)
      if(i)matrices[i].premultiply(matrices[rig.parents[i]])
    }
  }}
}

// Rigid boot heel, welt and toe contact. On the original barefoot rig the
// toes bend separately. Here the entire shoe rolls about its lowest point.
function sole(m,side){
  const e=m.elements
  return e[13]+58*side*e[1]-29*Math.abs(e[1])+Math.min(-39*e[9],145*e[9])
}

function gait(sample,write,matrices){
  const walk=pose(),run=pose(),feet=createStride(rest)
  let phase=0,last=0,pace=0
  return {get phase(){return phase}, play(dest,{dt,time,distance,speed,steer=0}){
    pace+=((speed||0)-pace)*(dt>0?1-Math.exp(-dt*25):0)
    const active=smoothstep(pace,.06,1.86)
    const fast=smoothstep(pace,1.32,3.66)
    // Measured forward displacement of the donor stance on the shorter rig.
    // Crossfade the *stride* as well as the rotations, so a planted boot
    // recedes by the distance actually traveled, even while accelerating.
    const stride=feet.length(dt,steer,speed,lerp(1.72,3.02,fast))
    phase=wrap(phase+Math.max(0,distance-last)/stride)
    last=distance
    sample(dest,clips.idle,time/clips.idle.duration*clips.idle.count)
    if(active){
      sample(walk,clips.walk,phase*clips.walk.count)
      if(fast){
        sample(run,clips.run,phase*clips.run.count)
        mix(walk,run,fast)
      }
      mix(dest,walk,active)
    }
    dest.hip.y=0
    write(dest)
    const ground=-Math.min(sole(matrices[25],1),sole(matrices[46],-1))
    // The donor stores height above its skinned soles. Preserve the airborne
    // arc while the rigid boot rotates through toe-off and heel strike.
    const t=wrap(phase*2)
    const lift=791-89*smoothstep(t,.76,1)
    const flight=smoothstep(t,.46,.67)
    dest.hip.y=Math.max(ground,lerp(ground,lift,flight*fast))
    feet.apply(dest,phase,stride,fast)
  }}
}

// Use the captured quiet stance between gestures.
// Each clip is sampled separately, never interpolating across an edit.
function gestures(sample){
  const order=[clips.lean,clips.fold,clips.palm,clips.step,clips.hop]
  const gesture=pose(),stance=pose()
  let next=0,elapsed=0,clip=null,quiet=0,weight=0
  return (state,{dt,time,speed,guard},blocked)=>{
    const resting=!blocked&&speed<.08
    if(resting&&!guard?.weight)quiet+=dt
    else quiet=0
    weight=MathUtils.clamp(weight+(resting?dt*5:-dt*9),0,1)
    if(!weight||guard?.weight===1){clip=null;return}
    // Ping-pong at eased ends to avoid the captured idle's wrap seam.
    sample(stance,clips.rest,(.5-.5*Math.cos(time*1.95))*(clips.rest.count-1))
    if(!clip&&quiet>1.65){
      clip=order[next++%order.length]
      elapsed=0
    }
    if(clip){
      elapsed+=dt
      const end=(clip.count-1)/24
      sample(gesture,clip,elapsed*24)
      mix(stance,gesture,smoothstep(elapsed,0,.29)*(1-smoothstep(elapsed,end-.28,end)))
      if(elapsed>=end){quiet=0;clip=null}
    }
    mix(state,stance,smoothstep(weight,0,1))
  }
}

// Keep a hit additive. The boots continue their stride and the hero keeps
// her aim and skill timing even when two attacks arrive on the same frame.
function flinches(){
  const kick=new Quaternion(),axis=new Vector3(),parent=new Quaternion()
  let direction=0,age=Infinity
  function layer(q,j,amount){
    q[j].premultiply(kick.setFromAxisAngle(axis,amount))
    axis.applyQuaternion(parent.copy(q[j]).invert())
  }
  return ({q},{hurtAge:t,hurtYaw:yaw,hurtStrength=1},casting)=>{
    if(!(t>=0&&t<.48)){age=Infinity;return}
    if(t<age)direction=yaw
    age=t
    const strength=hurtStrength*(casting?.38:1)
    const catchBlow=t=>smoothstep(t,0,.078)*(1-smoothstep(t,.078,.244))-
      .173*smoothstep(t,.112,.267)*(1-smoothstep(t,.267,.438))
    axis.set(-Math.cos(direction),0,Math.sin(direction)).applyQuaternion(parent.copy(q[0]).invert())
    layer(q,1,.143*catchBlow(t)*strength)
    layer(q,2,.116*catchBlow(t-.017)*strength)
    layer(q,3,.084*catchBlow(t-.034)*strength)
    layer(q,4,-.095*catchBlow(t-.075)*strength)
    const guard=.16*catchBlow(t-.018)*strength
    for(const arm of [6,27]){
      q[arm].premultiply(kick.setFromAxisAngle(stepAxis,-guard))
      q[arm+1].premultiply(kick.setFromAxisAngle(stepAxis,-1.2*guard))
    }
  }
}

// The original backswing rotates through the second half of a full spin.
// Stop at the forward step. Keep a guard with the left gauntlet and punch
// from a bent elbow, then let the plated hand recoil before relaxing.
function createPunch(){
  const e=new Euler(),parent=new Quaternion(),rotation=new Quaternion()
  return ({q},t,running=0)=>{
    const drive=smoothstep(t,.025,.121)*(1-smoothstep(t,.148,.316))
    const lean=smoothstep(t,.021,.153)*(1-smoothstep(t,.167,.436))
    const check=smoothstep(t,.133,.191)*(1-smoothstep(t,.191,.314))
    q[0].setFromAxisAngle(up,-.08+.236*lean)
    q[1].setFromEuler(e.set(.085+.14*lean,-.12+.26*drive,-.044*drive,'YXZ'))
    q[2].setFromEuler(e.set(.064+.039*lean,-.062+.192*drive,-.031*drive,'YXZ'))
    q[3].setFromEuler(e.set(-.068-.064*lean,.065-.185*drive,.028*drive,'YXZ'))
    q[4].setFromEuler(e.set(-.061-.057*lean,.103-.28*drive,.045*drive,'YXZ'))
    parent.copy(q[0]).multiply(q[1]).multiply(q[2]).invert()
    q[27].multiplyQuaternions(parent,rotation.setFromEuler(
      e.set(-.36-1.042*drive+.084*check,-.245+.727*drive,-.132,'YXZ')))
    q[28].setFromEuler(e.set(-1.88+1.744*drive-.175*check,.16-.13*drive,-.03,'YXZ'))
    q[29].setFromEuler(e.set(.12*(1-drive),0,-.08,'YXZ'))
    q[6].multiplyQuaternions(parent,rotation.setFromEuler(
      e.set(-.48+.93*drive,-.51-.095*drive+.227*drive*running,.29+.11*drive,'YXZ')))
    q[7].setFromEuler(e.set(-1.92-.62*drive,-.12,.135,'YXZ'))
    q[8].setFromEuler(e.set(.11,.13,.18,'YXZ'))
  }
}

// Use the jab's starting guard, so the hands don't have to drop before
// the first punch. Let the visor see the target before the feet turn.
function readyPose(){
  const guard=pose(),punch=createPunch(),pivot=createPivot(rest)
  const tilt=new Quaternion()
  return (state,{guard:g,time,dt})=>{
    if(!g?.weight){pivot(guard,null,dt);return}
    const {look,tight}=g
    const breath=Math.sin(3.6*time)
    punch(guard,0)
    guard.hip.set(12*Math.sin(2.88*time),749+7*breath-22*tight,14*tight)
    guard.q[1].multiply(tilt.setFromAxisAngle(up,.17*look))
    guard.q[2].multiply(tilt.setFromAxisAngle(up,.22*look))
    guard.q[2].multiply(tilt.setFromAxisAngle(stepAxis,.078*tight+.022*breath))
    guard.q[3].multiply(tilt.setFromAxisAngle(up,.24*look))
    guard.q[4].multiply(tilt.setFromAxisAngle(up,.43*look))
    guard.q[4].multiply(tilt.setFromAxisAngle(stepAxis,g.tilt-.048*tight))
    guard.q[6].premultiply(tilt.setFromAxisAngle(stepAxis,.411-.295*tight+.051*breath))
    // Keep space for the visor as it dips toward smaller enemies.
    const lower=.74*Math.max(0,g.tilt+.18)
    guard.q[27].premultiply(tilt.setFromAxisAngle(stepAxis,.219-.377*tight-.028*breath+lower))
    guard.q[27].premultiply(tilt.setFromAxisAngle(up,.451+.095*tight))
    guard.q[28].premultiply(tilt.setFromAxisAngle(up,.168))
    guard.q[29].multiply(tilt.setFromAxisAngle(stepAxis,-.15-.14*tight))
    pivot(guard,g,dt)
    mix(state,guard,g.weight)
  }
}

// The four garden skills have their own 60 Hz gestures. Contact times
// are the NixieFX beats. Each take eases away only after its follow-through.
const garden=[
  [clips.bellDrop,.5,.157,.85,1.27],
  [clips.acornToss,.33,.142,.44,.78],
  [clips.lineCut,.36,.164,.67,1.08],
  [clips.stormCall,.9,.164,1.32,1.84],
]
// Cut straight from a committed swing to the jab. Spend more of its
// short travel time at an even speed, with rounded acceleration at
// either end. An idle jab gets the complete guard and wind-up.
function handoff(t){
  const v=Math.min(t,1-t)
  const ramp=1/7
  const s=(v<ramp?v*v/(2*ramp):v-ramp/2)/(1-ramp)
  return t<.5?s:1-s
}
function casts(sample){
  const punch=createPunch(),gauntlets=createGauntlets()
  const take=pose(),start=pose(),turn=new Quaternion(),shoulder=new Quaternion()
  let id=0,age=0,travel=0,running=false,link=false
  function cast(number,from){
    // Align the existing physical gestures to each imported contact.
    link=id!==0&&number===2
    id=number
    age=0
    running=travel>.47
    start.hip.copy(from.hip)
    for(let i=0;i<47;i++)start.q[i].copy(from.q[i])
    if(!id)travel=0
    // A sweep can be interrupted at the back of a full revolution. Pass
    // the animated pelvis heading to the actor, with an equal and opposite
    // change in local space. The next turn now starts where Honey faces.
    const {x,y,z,w}=start.q[0]
    const yaw=Math.atan2(2*(w*y+x*z),1-2*(x*x+y*y))
    const transfer=yaw*smoothstep(Math.abs(yaw),.34,1.27)
    turn.setFromAxisAngle(up,-transfer)
    start.q[0].premultiply(turn)
    start.hip.applyQuaternion(turn)
    from.q[0].copy(start.q[0])
    from.hip.copy(start.hip)
    return transfer
  }
  const axis=new Vector3(),offset=new Quaternion()
  function point(q,base,drive,angle){
    // Split the correction around world up at the animated spine pivots.
    // Work on the incoming take so chaining keeps the outgoing pose intact.
    axis.copy(up).applyQuaternion(offset.copy(q[0]).slerp(base,drive).invert())
    q[1].premultiply(turn.setFromAxisAngle(axis,angle*.54))
    axis.applyQuaternion(offset.copy(q[1]).invert())
    q[2].premultiply(turn.setFromAxisAngle(axis,angle*.46))
  }
  function apply(dst,dt,speed,twist=0){
    travel=lerp(travel,smoothstep(speed,.1,2.15),1-Math.exp(-dt*22))
    if(!id)return
    age+=dt
    const t=age
    // The middle of the sweep crosses half a revolution. Interpolating
    // half a planted spin with a running pelvis there switches arcs in a
    // single frame. Commit the take to its original supporting stance
    // through the turn, then rejoin the stride on the forward-facing part.
    const spin=id===1||id===8
    const committed=spin?smoothstep(t,0,.094)*(1-smoothstep(t,.325,.463)):0
    const drive=lerp(travel,running?1:0,committed)
    let blend,release
    if(id===1){
      sample(take,clips.sweep,35-t*69)
      blend=.123;release=1-smoothstep(t,.41,.684)
    }else if(id===2){
      sample(take,clips.strike,1+11*smoothstep(t,0,.175)+1.9*smoothstep(t,.169,.273))
      punch(take,link?Math.max(t,.101):t,drive)
      blend=link?.125:.114;release=1-smoothstep(t,.207,.493)
    }else if(id===3){
      sample(take,clips.crouch,7+t*14/.32)
      // The capture brings bare palms together. Leave room for the
      // plated fingers and teal pads as the hands reach the ground.
      const open=.47-.216*smoothstep(t,.18,.32)
      for(const j of [6,27]){
        shoulder.copy(take.q[0]).multiply(take.q[1]).multiply(take.q[2]).multiply(take.q[j-1])
        const yaw=j===6?open:-open-.424*smoothstep(t,.356,.517)
        const pitch=j===6?.16:.09+.53*smoothstep(t,.382,.53)
        turn.setFromAxisAngle(up,yaw).multiply(shoulder).premultiply(shoulder.invert())
        take.q[j].premultiply(turn)
        take.q[j].premultiply(turn.setFromAxisAngle(stepAxis,-pitch*smoothstep(t,.207,.32)))
      }
      blend=.145;release=1-smoothstep(t,.385,.74)
    }else if(id>=5){
      const [clip,contact,inTime,hold,finish]=garden[id-5]
      sample(take,clip,t*clip.cue/contact)
      gauntlets(take.q,id,t,drive)
      blend=inTime;release=1-smoothstep(t,hold,finish)
    }else{
      const key=t<.58?t*37/.58:37+(t-.58)*94/(1.483-.58)
      sample(take,clips.cast,key)
      blend=.12;release=1-smoothstep(t,1.58,1.96)
    }
    if(release<=0){id=0;return}
    const u=Math.min(1,t/blend)
    const a=link?handoff(u):smoothstep(u,0,1)
    // The opposite gauntlet has no contact deadline. Let it keep coming
    // around the ribs as the jab plants, especially when breaking a spin.
    const cover=id===2?smoothstep(t,0,.242):a
    // Steer immediately. Preserve the running legs under a cast and pass
    // the missing root twist into the spine. The planted version uses
    // the full motion, including the low crouch.
    turn.copy(dst.q[0]).invert().multiply(take.q[0])
    // Both Sweep and Storm turn past half a revolution. A run keeps the
    // pelvis in stride, so limit the shoulder turn to its natural arc.
    if(spin)turn.setFromAxisAngle(up,.64*2*turn.y*turn.w)
    take.q[1].slerp(turn.multiply(take.q[1]),drive)
    if(twist)point(take.q,dst.q[0],drive,twist)
    const body=release*(1-drive)
    dst.hip.lerp(take.hip.lerp(start.hip,1-a),body)
    // Let a moving push-off carry through the spin before the next footfall.
    if(!running&&committed)dst.hip.y+=76*committed*travel*smoothstep(t,.064,.245)
    for(let i=0;i<47;i++){
      const w=i===0||leg(i)?body:release
      take.q[i].slerp(start.q[i],1-(i>=5&&i<=22?cover:a))
      dst.q[i].slerp(take.q[i],w)
    }
    if(id===3&&drive){
      // Round the knee when the cast rejoins the stride.
      const clearance=drive*smoothstep(t,.454,.581)*(1-smoothstep(t,.581,.721))
      dst.q[27].premultiply(turn.setFromAxisAngle(rollAxis,-.126*clearance))
    }
  }
  return {cast,apply,get busy(){return !!id},get spin(){return (id===1||id===8)&&!running?.564:0}}
}
const stepAxis=new Vector3(1,0,0),rollAxis=new Vector3(0,0,1)

export function heroMotion(data){
  const sample=sampler(data),{matrices,write}=palette()
  const move=gait(sample,write,matrices),skills=casts(sample),state=pose()
  const idle=gestures(sample),react=flinches(),ready=readyPose()
  const fall=pose(),extra=pose(),start=pose()
  let wasDown=false
  function recover(age){
    const stop=clips.knocked.duration/1.25
    // Let the arms take the weight before the push. Overlap the two
    // recordings where both hands are still supporting the body.
    const prepare=riseAt-.23
    if(age<prepare){
      sample(fall,clips.knocked,age*1.25*(clips.knocked.count-1)/clips.knocked.duration)
      if(age>stop-.1){
        sample(extra,clips.dazed,(age-stop)*clips.dazed.count/clips.dazed.duration)
        mix(fall,extra,smoothstep(age,stop-.1,stop+.25))
      }
      mix(fall,start,1-smoothstep(age,0,.16))
    }else{
      const u=(age-prepare)/(respawnSeconds-prepare)
      sample(fall,clips.rise,u*(clips.rise.count-1))
      if(age<riseAt){
        sample(extra,clips.dazed,(age-stop)*clips.dazed.count/clips.dazed.duration)
        mix(fall,extra,1-smoothstep(age,prepare,riseAt))
      }
      mix(fall,state,smoothstep(u,.80,1))
    }
    mix(state,fall,1)
  }
  return {
    matrices,
    joint(i,out){return out.copy(rest[i]).applyMatrix4(matrices[i])},
    get phase(){return move.phase},
    get busy(){return skills.busy},
    get spin(){return skills.spin},
    cast(id){return skills.cast(id,state)},
    update(input){
      const down=input.downAge>=0
      // Fall in the current heading, including a lethal hit halfway
      // through a spin. Hand that heading to the actor before blending
      // into the fall so neither the torso nor the feet reverse instantly.
      const transfer=down&&!wasDown?skills.cast(0,state):0
      if(down&&!wasDown)mix(start,state,1)
      wasDown=down
      move.play(state,input)
      idle(state,input,down||skills.busy)
      ready(state,input)
      if(down)recover(input.downAge)
      else{
        skills.apply(state,input.dt,input.speed,input.twist)
        react(state,input,skills.busy)
      }
      write(state)
      const low=Math.min(sole(matrices[25],1),sole(matrices[46],-1))
      if(low<0)for(const m of matrices)m.elements[13]-=low
      return transfer
    }
  }
}
