import {MathUtils} from 'three'

const {clamp,smoothstep:ease}=MathUtils
const arc=v=>Math.atan2(Math.sin(v),Math.cos(v))
// These are the active arm windows of the authored takes. Bloom follows
// the seed target only until it leaves the hand. The other aimed effects
// already have a fixed world heading on the frame they are triggered.
const throws={
  2:{hold:.168,end:.49,right:true},
  4:{hold:.714,end:1.085},
  5:{hold:.518,end:.907},
  6:{hold:.342,end:.691},
}
export function createFacing(actor){
  let move=actor.rotation.y,aim=move,profile,at=0,rate=0,offset=0,first=false
  let turnEnd=0
  function cast(id,time,direction,spin=0){
    turnEnd=spin
    profile=throws[id]
    at=time
    let delta=arc(direction-actor.rotation.y)
    // For a target straight behind, turn toward the throwing hand.
    if(profile&&Math.abs(delta)>2.86&&(delta>0)===!!profile.right)
      delta-=Math.sign(delta)*Math.PI*2
    aim=move=actor.rotation.y+delta
    first=true
  }
  function update(time,dt,course,bloom,target){
    const age=time-at
    if(age>=turnEnd)turnEnd=0
    if(profile&&age>=profile.end)profile=null
    if(profile===throws[6]&&age<.33){
      const dx=bloom.origin.x-actor.position.x,dz=bloom.origin.z-actor.position.z
      if(dx*dx+dz*dz>.24){
        aim+=clamp(arc(Math.atan2(dx,dz)-aim),-6.4*dt,6.4*dt)
        if(course===undefined)move=aim
      }
    }
    if(course!==undefined)move=course
    else if(target!==undefined&&!profile){
      const current=actor.rotation.y
      // A quiet pivot leads with the head and takes two or three small
      // steps. Explicit movement and a new cast always get the fast servo.
      move=current+clamp(arc(target-current)*.54,-.297,.297)
    }
    const weight=profile?1-ease(age,profile.hold,profile.end):0
    const yaw=actor.rotation.y
    let error=arc(yaw-move)
    if(profile){
      // Let the throwing shoulder lead. Move the hip target continuously
      // even when a drag crosses the heading seam behind the character.
      let twist=arc(aim-move)
      if(Math.abs(twist)>2.62){
        const prior=first?aim-yaw:offset
        if(prior*twist<0)twist=-twist
      }
      const bias=profile.right?-.18:.22
      const wanted=clamp(twist,bias-.94,bias+.94)
      offset=first?wanted:offset+clamp(wanted-offset,-dt*5.7,dt*5.7)
      first=false
      error+=weight*(yaw-aim+offset-error)
    }
    // Match the body's turn rate to the available windup. The .12 s jab
    // can use the throwing shoulder. A longer cast has room to pivot.
    const k=profile===throws[2]?28:profile===throws[4]?13.6:profile===throws[6]?16.2:
      course===undefined&&age<.4?13.6:25
    // While a planted sweep turns, travel still starts immediately. Feed
    // the new course in on the landing instead of doubling the spin speed.
    if(turnEnd){
      const u=age/turnEnd
      const limit=.037+1.1*ease(u,.548,1)+2.1*ease(u,.798,1)
      error=clamp(error,-limit,limit)
    }
    const fall=Math.exp(-k*dt)
    const d=(rate+k*error)*dt
    const step=(error+d)*fall-error
    rate=(rate-k*d)*fall
    actor.rotation.y+=clamp(step,-24*dt,24*dt)
    if(!profile)return 0
    const arcLimit=profile===throws[2]?1.37:.405+.965*ease(age,0,profile===throws[4]?.353:.269)
    const lead=profile===throws[2]?ease(age,0,.114):1
    return weight*lead*clamp(aim-actor.rotation.y,-arcLimit,arcLimit)
  }
  function stop(){
    turnEnd=0
    profile=null
    rate=0
    move=actor.rotation.y
  }
  return {cast,update,stop,get yaw(){return move},get aiming(){return !!profile||turnEnd>0}}
}
