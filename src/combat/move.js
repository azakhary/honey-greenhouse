import {Vector3,MathUtils} from 'three'
import {azimuth,elevation} from '../camera.js'
import {attack,windup,hasOpening,strikingDistance,stanceDistance} from './patterns.js'
import {interrupt} from './performance.js'

const ramp=MathUtils.smoothstep
const right=new Vector3(Math.cos(azimuth),0,-Math.sin(azimuth))
const near=new Vector3(Math.sin(azimuth),0,Math.cos(azimuth))
const delta=new Vector3(),heading=new Vector3(),screen=new Vector3()
const placement=new Vector3()
const behind=(x,z)=>z<.08&&z>-2.45&&Math.abs(x)<.61

export function bossTarget(out,hero){
  out.copy(hero).addScaledVector(right,2.4).addScaledVector(near,-2.55)
}

export function place(b,hero,bugs,camera,velocity,first){
  const side=b.id%2?1:-1
  if(first){
    const dx=Math.min(4.8,camera.right)*(b.id?.742:-.547)
    const depth=camera.top*(b.id?-.488:-.577)/Math.sin(elevation)
    b.pos.copy(hero).addScaledVector(right,dx).addScaledVector(near,depth)
  }else if(b.boss){
    bossTarget(b.pos,hero)
  }else{
    const width=Math.min(4.2,Math.max(1.775,2.64*innerWidth/innerHeight))
    const course=velocity.lengthSq()>1?Math.atan2(velocity.dot(near),velocity.dot(right)):null
    // On portrait screens the camera can be narrower than Fizzy's range.
    // Sample an arc inside the viewport. Keep a clear landing for the feet,
    // including when the player runs across the whole pack during a cast.
    const seed=course??Math.random()*Math.PI*2
    let accepted=false
    for(let i=0;i<18;i++){
      const angle=course!==null&&i<3?course+side*(.28+Math.random()*.55):seed+i*2.39996323
      const dx=Math.cos(angle),dz=Math.sin(angle)
      const r=Math.min(width*.81/Math.max(.01,Math.abs(dx)),(dz>0?2.38:3.47)/Math.max(.01,Math.abs(dz)),3.1+Math.random()*.77)
      const x=r*dx,z=r*dz
      if(r<1.88||behind(x,z))continue
      placement.copy(hero).addScaledVector(right,x).addScaledVector(near,z)
      const overlaps=bugs.some(other=>other!==b&&other.hp&&
        placement.distanceToSquared(other.pos)<(other.type.r+b.type.r+.33)**2)
      if(overlaps)continue
      b.pos.copy(placement)
      accepted=true
      break
    }
    if(!accepted)return false
  }
  b.root.rotation.y=Math.atan2(hero.x-b.pos.x,hero.z-b.pos.z)
  return true
}

// Steer by the shortest arc and bound yaw velocity, including the frame that
// acquires a locked target. A heavy guardian needs time to shift its support.
const turnRate={beetle:9.8,needle:10.5,fizzy:4.7,shear:8.4,carillon:3.5,camellia:5.4,vesper:4.3}
function turnToward(b,angle,dt){
  const limit=turnRate[b.kind]
  const response=b.boss?10:b.kind==='fizzy'?9:15
  const desired=MathUtils.clamp(angle*response,-limit,limit)
  const settle=4*response
  const damp=1-Math.exp(-settle*dt)
  let step=desired*dt+(b.yawSpeed-desired)*damp/settle
  b.yawSpeed+=(desired-b.yawSpeed)*damp
  if(step*angle>0&&Math.abs(step)>Math.abs(angle)){
    step=angle
    b.yawSpeed=0
  }
  b.root.rotation.y+=step
}
function difference(target,current){
  return Math.atan2(Math.sin(target-current),Math.cos(target-current))
}

// In a fixed isometric view the nearest third of the ring hides the player
// under a guardian. Step around that arc *before* planting the feet. Keep
// the chosen flank through the turn and never steer a telegraphed strike.
function flank(b,x,z,dist){
  const cosine=z/Math.max(.05,dist)
  const limit=b.kind==='carillon'?.19:b.kind==='camellia'?.34:.43
  if(!b.escape&&cosine>limit-.15)b.escape=x<0?-1:1
  if(cosine<limit-.38)b.escape=0
  if(b.escape&&x*b.escape<-1.07)b.escape*=-1
  // A continuous retreat should not kite a ready attacker forever. Once
  // well off-axis the guardian can plant and the player can dodge normally.
  return (cosine<limit||Math.abs(x)>1.88&&cosine<.53)&&dist>1.46
}
function stepAside(b,x,z,dist,speed){
  const d=Math.max(.24,dist)
  const sweep=ramp(z/d,-.17,.46)*(1-ramp(dist,4.45,7.2))
  const avoid=1-ramp(dist,1,1.84)
  const side=b.escape||Math.sign(x)||1
  // Orbit with the same momentum as the approach, rather than strafing
  // through the body if the player reverses on the ground.
  const turn=sweep*speed*1.26
  heading.addScaledVector(right,side*(turn*Math.max(.12,z/d)+avoid*1.54))
  heading.addScaledVector(near,-turn*x*side/d-avoid*.62)
  heading.clampLength(0,Math.max(speed*1.39,dist>6?5.7:0))
}

export function steer(b,hero,bugs,camera,run,audio,clock,dt){
  const s=b.state
  delta.subVectors(hero,b.pos)
  const dist=delta.length()
  const x=-delta.dot(right),z=-delta.dot(near)
  const free=!b.boss||flank(b,x,z,dist)
  const look=dist>.035?Math.atan2(delta.x,delta.z):b.root.rotation.y
  delta.normalize()
  const age=2*(clock-b.nextFlight)
  if(age>1.55)b.nextFlight=clock+3.3+Math.random()*3.5
  const stunned=clock<b.stunnedUntil
  if(stunned&&b.swing){
    interrupt(b,clock)
    audio.enemy(b,'cut')
  }
  // Half health is a change of stance, never a surprise attack. Finish a
  // committed blow and find room to show it. Don't interrupt its warning
  // or start a second one over the guardian's answer.
  const signal=b.challengeQueued&&!b.swing&&free&&dist<5.8&&clock>b.born+1.32
  if(signal&&b.velocity.lengthSq()<.44){
    b.challengeAt=clock
    b.challengeQueued=false
    b.wait=clock+1.32
    b.next=Math.max(b.next,clock+1.59)
    audio.enemy(b,'challenge')
  }
  // Move into the picture before winding up. A blow that has already
  // been signalled keeps its original destination even if the camera turns.
  screen.copy(b.pos).project(camera)
  const edge=b.boss?0:Math.max(Math.abs(screen.x),screen.y,-screen.y*1.2)
  const onScreen=edge<.925
  const ready=onScreen&&!signal&&!run.practice&&run.started&&!stunned&&!b.swing&&
    dist<strikingDistance(b)&&clock>=b.next-.22
  // Hysteresis through the last fraction of the step. Without it a moving
  // target could straddle the flank threshold and keep a knight braking.
  if(ready&&free)b.plantUntil=clock+.23
  const approach=ready&&(free||clock<b.plantUntil)
  if(approach&&clock>=b.next&&!b.cancelled&&hasOpening(b,bugs,clock)&&(!b.boss||b.velocity.lengthSq()<.42)&&
    Math.abs(difference(look,b.root.rotation.y))<.68){
    windup(b,hero,clock,run.clears)
    audio.enemy(b,'gather')
  }
  const striking=attack(b,hero,run,clock,audio)
  const base=stanceDistance(b)+.19*Math.sin(clock*1.4+b.phase)
  const reach=MathUtils.lerp(base,.87,ramp(edge,.69,.98))
  const speed=b.type.speed*(1+.046*(b.level-1))
  const forward=MathUtils.clamp((dist-reach)*1.9,-.86,b.boss&&dist>6?5.7:speed)
  const orbit=(.21+.32*Math.sin(clock*1.8+b.phase))*(b.id%2?1:-1)
  heading.set(delta.x*forward+delta.z*orbit,0,delta.z*forward-delta.x*orbit)
  for(const other of bugs){
    if(!other.hp||other===b||b.boss)continue
    delta.subVectors(b.pos,other.pos)
    const gap=delta.length(),minGap=b.type.r+other.type.r+.26
    if(gap<minGap)heading.addScaledVector(delta.normalize(),(minGap-gap)*4.4)
  }
  if(b.boss){
    // After two close blows Carillon carries his weight out to one
    // side to make space for the hollow ring. Plant before the preview.
    if(b.kind==='carillon'&&b.sequence%3===2&&!striking&&dist<3.64){
      const side=x<0?-1:1
      const open=(1-ramp(Math.abs(x),1.5,2.62))*(1-ramp(dist,3.13,3.64))
      heading.addScaledVector(right,side*open*1.614)
    }
    if(b.escape||dist<1.84)stepAside(b,x,z,dist,speed)
  }else{
    if(!b.escape&&behind(x,z))b.escape=Math.abs(x)<.06?(b.id%2?1:-1):Math.sign(x)
    if(z>.14||z<-2.55||Math.abs(x)>.73)b.escape=0
    if(b.escape){
      const lateral=b.escape*heading.dot(right)
      heading.addScaledVector(right,b.escape*Math.max(0,1.55-lateral))
    }
  }
  if(b.kind==='beetle'){
    const open=b.escape||approach||striking||stunned?0:ramp(age,0,.35)*(1-ramp(age,1.02,1.49))*(1-s.hit)
    const before=s.open
    s.open+=(open-s.open)*(1-Math.exp(-dt*26))
    if(before<.42&&s.open>=.42&&clock-b.airborneAt>1){
      b.airborneAt=clock
      audio.enemy(b,'wings')
    }
    if(s.open<.0001)s.open=0
  }
  if(!stunned){
    let face=b.swing?.aim??look
    if(!striking&&!approach&&b.kind==='beetle'&&heading.lengthSq()>.01)
      face=Math.atan2(heading.x,heading.z)
    const holding=clock-b.challengeAt<1.16||clock>=b.restAt&&clock-b.restAt<1.08
    turnToward(b,holding?0:difference(face,b.root.rotation.y),dt)
  }else b.yawSpeed=0
  if(!striking){
    const brake=approach?1-ramp(clock-b.next,-.22,0):1
    const move=stunned||signal||clock<b.wait?0:brake*(b.boss?1:ramp(clock-b.hurt,.095,.28)*(1-.91*s.open))
    heading.multiplyScalar(move)
    b.velocity.lerp(heading,1-Math.exp(-dt*(stunned?28:b.boss?9:16)))
    b.pos.addScaledVector(b.velocity,dt)
  }
  // Signed lateral offset avoids a sudden flip as a dodging player
  // passes behind the attacker. At arm's length, ease through the origin.
  b.tracking=Math.sin(look-b.root.rotation.y)*ramp(dist,.13,.72)
  screen.copy(b.pos).project(camera)
  const off=Math.abs(screen.x)>1.1||Math.abs(screen.y)>1.14
  b.outside=off?b.outside+dt:0
}
