import * as T from 'three'
import {createAttention} from './attention.js'
import {createFacing} from './facing.js'
import {azimuth,elevation} from './camera.js'

export function createControls(canvas,camera,hero,fx,marker,audio,bar,encounter,run){
  const floor=new T.Plane(new T.Vector3(0,1,0),0)
  const ray=new T.Raycaster()
  const point=new T.Vector2()
  const target=new T.Vector3()
  const actor=hero.root,at=actor.position
  const diff=new T.Vector3()
  let time=0,speed=0,distance=0,lastHalf=0,aim=false,wantMove=false
  const look=createFacing(actor)
  const focus=createAttention(hero,encounter,run)
  let tapped=null,held=null,downAt=0,drag=false
  const start=new T.Vector2()
  function coords(e){
    point.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight)
  }
  function project(p){
    ray.setFromCamera(point,camera)
    return ray.ray.intersectPlane(floor,p)
  }
  function move(reset){
    project(target)
    marker.place(target,time,reset)
    wantMove=true
    aim=false
  }
  canvas.addEventListener('pointerdown',e=>{
    if(run.down||e.button!==0||held!==null)return
    run.started=true
    audio.unlock()
    canvas.setPointerCapture(e.pointerId)
    held=e.pointerId
    downAt=time
    coords(e)
    start.copy(point)
    drag=false
    tapped=encounter.pick(e.clientX,e.clientY)
    if(!tapped){
      move(true)
      audio.mark()
    }
  })
  canvas.addEventListener('pointermove',e=>{
    if(held!==null&&held!==e.pointerId)return
    coords(e)
    if(held!==null){
      const shiftX=(point.x-start.x)*innerWidth/2,shiftY=(point.y-start.y)*innerHeight/2
      if(Math.hypot(shiftX,shiftY)>(e.pointerType==='touch'?10:6))drag=true
      if(drag)move(false)
    }else aim=e.pointerType==='mouse'
  })
  function release(e){
    if(run.down||held!==e.pointerId)return
    if(e.type==='pointerup'){
      if(drag){coords(e);move(false)}
      else if(tapped){
        const direction=encounter.tap(tapped)
        if(direction!==undefined){
          const ready=Object.keys(fx.remaining).filter(id=>Number(id)<=run.unlocked&&fx.remaining[id]===0)
          const target=tapped.b.hp?tapped.b:encounter.nearest()
          if(ready.length&&target&&(!run.bossDue||encounter.boss)){
            const heading=Math.atan2(target.pos.x-at.x,target.pos.z-at.z)
            cast(Number(ready[Math.floor(Math.random()*ready.length)]),false,heading,target)
          }
        }
      }
    }
    tapped=null
    held=null
    drag=false
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release)
  canvas.addEventListener('pointerleave',()=>{if(held===null)aim=false})
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  window.addEventListener('blur',()=>{tapped=held=null;aim=drag=false})

  function cast(id,keyboard=false,direction,bug){
    if(run.down)return
    audio.unlock()
    if(id>run.unlocked){bar.pulse(id,false);audio.reject();return}
    run.started=true
    let facing=look.yaw
    if(direction!==undefined)facing=direction
    else if((id===2||id===4)&&(!keyboard||(!aim&&!wantMove))){
      facing=encounter.targetYaw(look.yaw)
    }else if(keyboard&&aim&&!wantMove&&(id===2||id===4)){
      project(diff).sub(at)
      if(diff.length()>.3)facing=Math.atan2(diff.x,diff.z)
    }
    if(id>=5&&!bug)bug=encounter.nearest(id<=6?6.5:3.8)
    if(bug&&(id===5||id===6))facing=Math.atan2(bug.pos.x-at.x,bug.pos.z-at.z)
    const ok=fx.cast(id,time,at,facing,bug)
    bar.pulse(id,ok)
    if(!ok){audio.reject();return}
    const spin=hero.cast(id)
    look.cast(id,time,facing,spin)
    audio.cast(id)
  }
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
    const hit=e.code.match(/^(?:Digit|Numpad)([1-8])$/)
    if(hit){e.preventDefault();cast(Number(hit[1]),true)}
  })
  function update(t,dt){
    time=t
    if(run.down){
      speed=0
      look.stop()
      focus.update(time,dt,false)
      held=tapped=null
      aim=drag=wantMove=false
      target.copy(at)
      marker.root.visible=false
      hero.update({time,dt,speed,distance,azimuth:azimuth-actor.rotation.y,elevation,downAge:time-run.deadAt})
      return
    }
    if(held!==null&&(drag||!tapped&&time-downAt>.245)){drag=true;move(false)}
    diff.subVectors(target,at)
    const gap=diff.length()
    if(gap<.025)wantMove=false
    const limit=wantMove?Math.min(time<run.slowUntil?2.8:4.6,Math.sqrt(2*23*gap)):0
    speed=T.MathUtils.clamp(limit,speed-32*dt,speed+28*dt)
    const travel=wantMove?Math.min(gap,speed*dt):0
    const course=travel>0?Math.atan2(diff.x,diff.z):undefined
    if(travel>0){
      at.addScaledVector(diff,travel/gap)
      distance+=travel
      if(travel===gap)wantMove=false
    }
    const guard=focus.update(time,dt,wantMove||speed>.11)
    const twist=look.update(time,dt,course,fx.bloom,guard.target)
    focus.follow(dt)
    marker.update(time,!wantMove)
    const steer=look.aiming&&course!==undefined?course-actor.rotation.y:0
    hero.update({time,dt,speed,distance,twist,steer,guard,azimuth:azimuth-actor.rotation.y,elevation,
      hurtAge:time-run.hurtAt,hurtYaw:run.hurtYaw-actor.rotation.y,hurtStrength:run.hurtStrength})
    const half=Math.floor(2*hero.phase)
    if(half!==lastHalf&&speed>.3)audio.step()
    lastHalf=half
  }
  return {cast,update,get moving(){return held!==null||wantMove||speed>.01}}
}
