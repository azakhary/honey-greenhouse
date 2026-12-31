import {MathUtils} from 'three'
import {contains} from './combat/patterns.js'

const {smoothstep:ease,clamp}=MathUtils
const arc=x=>Math.atan2(Math.sin(x),Math.cos(x))

// An idle player gets a hint through Honey's eyeline. The controller is
// still the sole owner of movement, casting and damage. A guard pose never
// blocks a hit. Ignore a distant attacker that has already missed.
export function createAttention(hero,encounter,run){
  const actor=hero.root
  const watch={weight:0,look:0,tilt:0,tight:0,yaw:0,turn:0}
  let last=null,until=0,weight=0,direction=0,brace=0
  function update(time,dt,moving){
    let pick=null,next=Infinity
    if(!run.practice&&(run.started||encounter.boss)&&!run.down){
      for(const b of encounter.bugs){
        if(!b.hp)continue
        const a=b.swing
        if(b.boss){
          if(time-b.born>.14)pick=b
          break
        }
        if(a&&!a.resolved&&a.end<next&&contains(a,actor.position)){
          pick=b
          next=a.end
        }
      }
    }
    if(pick){
      // Hold the last target through contact. When attacks overlap the
      // player shouldn't spin to the next foe mid-reaction.
      if(!last?.hp||last===pick||time>=until||pick.boss){
        last=pick
        until=time+.235
      }
    }else if(!last?.hp||time>=until)last=null

    const alert=last&&!moving&&!run.down
    const yaw=actor.rotation.y
    let tilt=0,tight=0
    if(alert){
      const dx=last.pos.x-actor.position.x,dz=last.pos.z-actor.position.z
      const dist=Math.hypot(dx,dz)
      if(dist>.42)direction=yaw+arc(Math.atan2(dx,dz)-yaw)
      tilt=clamp(Math.atan2(1.49-last.type.height*.69,Math.max(.6,dist))*.56,-.21,.33)
      const a=last.swing
      if(a) tight=ease(time-a.start,0,Math.max(.25,a.end-a.start-.14))*(1-ease(time-a.end,.04,.31))
    }
    weight=clamp(weight+dt*(alert?3.35:-6.4),0,1)
    if(run.down)weight=0
    watch.weight=ease(weight,0,1)
    watch.tilt+=(tilt-watch.tilt)*(1-Math.exp(-dt*12))
    brace+=(tight-brace)*(1-Math.exp(-dt*17))
    watch.tight=brace
    watch.target=alert&&!hero.busy?direction:undefined
    return watch
  }
  function follow(dt){
    const yaw=actor.rotation.y
    const desired=watch.target===undefined?0:clamp(arc(direction-yaw),-.85,.85)
    watch.look+=(desired-watch.look)*(1-Math.exp(-dt*18))
    watch.turn=dt>0?arc(yaw-watch.yaw)/dt:0
    watch.yaw=yaw
  }
  return {update,follow}
}
