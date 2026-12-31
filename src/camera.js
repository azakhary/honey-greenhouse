import * as T from 'three'
import {riseAt,respawnSeconds} from './combat/run.js'

export const elevation=.625
export const azimuth=-.74
const eye=new T.Vector3(Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.cos(azimuth)*Math.cos(elevation))
const right=new T.Vector3(Math.cos(azimuth),0,-Math.sin(azimuth))
const up=new T.Vector3().crossVectors(eye,right)
const ramp=(t,a,b)=>T.MathUtils.smoothstep(t,a,b)
export function createView(renderer){
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,150)
  const origin=new T.Vector3(),aim=new T.Vector3(),subject=new T.Vector3()
  const from=new T.Vector3(),body=new T.Vector3()
  let zoom=5.28,aspect=1,fallHeight=0
  function resize(){
    const w=innerWidth,h=innerHeight
    aspect=w/h
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(2600000/(w*h))))
    renderer.setSize(w,h,false)
  }
  // Keep the view on the fatal contact as the arena empties. Ease in
  // across the fall, then pull back with the same beat as the score.
  function recovery(hero,centre,age,dt){
    if(!fallHeight){
      fallHeight=zoom
      from.copy(origin)
      body.copy(centre)
    }
    const close=Math.max(3.27,2.92/aspect)
    const normal=Math.max(5.28,3.55/aspect)
    const lift=ramp(age,riseAt-.07,respawnSeconds)
    const push=ramp(age,0,1.29)
    // Interpolate magnification in log space. Otherwise a wide view
    // entering a fall has a much faster finish than a close one.
    zoom=fallHeight*(close/fallHeight)**push*(normal/close)**lift
    body.lerp(centre,dt?1-Math.exp(-dt*10):1)
    subject.copy(body).addScaledVector(up,zoom*.066)
    aim.copy(hero)
    aim.y=.73
    origin.copy(from).lerp(subject,ramp(age,0,.727)).lerp(aim,lift)
    project()
  }
  function update(hero,fx,time,dt,boss,downAge=-1,centre=hero){
    if(downAge>=0)return recovery(hero,centre,downAge,dt)
    fallHeight=0
    const {claw,strike}=fx
    const b=time-fx.burstAt,h=time-claw.at,s=time-strike.at
    let height=Math.max(5.28,3.55/aspect)
    aim.copy(hero)
    aim.y=.73
    // Widen before the crown rises. Lead the claw as it travels instead
    // of losing the landing beyond the bottom edge of the screen.
    const burst=ramp(b,.01,.5)*(1-ramp(b,1.16,1.99))
    height+=(Math.max(9.48,9.05/aspect)-height)*burst
    aim.y+=burst*.7
    const hit=ramp(s,0,.21)*(1-ramp(s,.8,1.24))
    const reach=ramp(h,.37,1.55)
    const hand=ramp(h,0,.42)*(1-ramp(h,1.93,2.86))
    function focus(amount,pad){
      const dist=subject.distanceTo(hero)
      amount*=1-ramp(dist,9,16)
      aim.lerp(subject,amount*.5)
      subject.sub(hero)
      const width=(Math.abs(subject.dot(right))+pad)/aspect
      const span=(Math.abs(subject.dot(up))+pad*.8)/.75
      const fit=Math.max(width,span,5.5)
      height+=Math.max(0,fit-height)*amount
    }
    if(hit>0){
      subject.copy(strike.origin).addScaledVector(strike.aim,1.38)
      subject.y=.8
      focus(hit,4.89)
    }
    if(hand>0){
      subject.copy(claw.origin).addScaledVector(claw.aim,reach*6.21)
      subject.y=2.22-1.7*reach
      focus(hand,6.67)
    }
    function frameSpell(slot,rise,hold,end,span,lift){
      const age=time-slot.at
      if(age<0||age>=end)return
      const weight=ramp(age,0,rise)*(1-ramp(age,hold,end))
      subject.copy(slot.origin)
      subject.y=lift
      focus(weight,span)
    }
    frameSpell(fx.bell,.29,1.52,2.32,6.95,2.3)
    frameSpell(fx.bloom,.66,1.45,2.19,6.5,2.28)
    frameSpell(fx.wheel,.32,.88,1.53,7.45,1.08)
    frameSpell(fx.storm,.38,1.4,2.26,8.55,1.85)
    if(boss){
      subject.copy(boss.pos)
      subject.y=2.2+.38*(boss.lift||0)
      // Follow the actual fall, even though rewards are granted on contact.
      const weight=ramp(time-boss.born,-.608,-.025)*(1-ramp(time-boss.deadAt,.82,1.274))
      const pad=boss.kind==='carillon'?6.36:boss.kind==='camellia'?6.87:7.15
      focus(weight,pad)
      // Leave space between the moth's raised wing and the fixed title.
      if(boss.kind==='vesper')aim.y+=.64*weight
      height=T.MathUtils.lerp(height,Math.max(height,pad+1.4,7.9/aspect),weight)
    }
    const track=dt?1-Math.exp(-dt*9.8):1
    zoom=T.MathUtils.lerp(zoom,height,dt?1-Math.exp(-dt*(height>zoom?14:5.6)):1)
    origin.lerp(aim,track)
    project()
  }
  function project(){
    camera.position.copy(origin).addScaledVector(eye,38).addScaledVector(up,-zoom*.066)
    camera.lookAt(aim.copy(camera.position).sub(eye))
    camera.left=-(camera.right=aspect*zoom*.5)
    camera.bottom=-(camera.top=zoom*.5)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  resize()
  return {camera,resize,update}
}
