import {Vector3} from 'three'
import {createFeedback} from './feedback.js'
import {resolveHits} from './hits.js'
import {makeBug,pose,retire,warmModels,equip} from './cast.js'
import {targetable,arrivalHeight} from './transitions.js'
import {pressGround} from './footprints.js'
import {place,steer,bossTarget} from './move.js'
import {interrupt,react,resetPerformance} from './performance.js'
import {guardians,pack} from './species.js'

export async function createEncounter(scene,hud,camera,hero,fx,audio,shadows,run,samples,helmet){
  const team=run.practice?pack.slice(0,2):pack
  const bugs=await Promise.all(team.map((kind,i)=>{
    const options=i||run.practice?[kind]:[kind,...guardians]
    return makeBug(scene,i,shadows[i],options,samples)
  }))
  const feedback=createFeedback(hud,camera,scene,helmet)
  const previous=new Vector3(),velocity=new Vector3(),delta=new Vector3(),screen=new Vector3()
  const preview={pos:new Vector3(),born:0,deadAt:Infinity}
  let clock=0,nextSpawn=0,boss=null,entrance=Infinity
  const arrivals=[]
  let nextArrival=0
  function spawn(b,kind,first=false){
    equip(b,kind,run,clock,first)
    if(b.boss)b.hp=b.prevHp=Math.round(b.maxHp*run.checkpoint)
    if(!place(b,hero,bugs,camera,velocity,first)){
      retire(b)
      b.returnAt=clock+.19
      return false
    }
    pose(b,clock,0)
    pressGround(b,shadows)
    if(b.boss||!first)audio.enemy(b,'entrance')
    return true
  }
  function clear(){
    arrivals.length=0
    boss=null
    entrance=Infinity
    for(const b of bugs){
      if(b.swing)audio.enemy(b,'cut')
      retire(b)
    }
  }
  function start(){
    clear()
    if(run.down)return
    previous.copy(hero)
    velocity.set(0,0,0)
    if(run.bossDue){entrance=clock+.75;return}
    const newest=run.count-1
    spawn(bugs[0],team[0],true)
    spawn(bugs[newest],team[newest],true)
    nextSpawn=clock+run.stage.pace
  }
  function hit(b,base,crit,push,skill){
    const exposed=b.boss&&clock<b.exposedUntil&&b.swing?.resolved!==false
    const guarded=b.boss&&b.swing&&!b.swing.resolved
    const damage=Math.round(base*run.power*(exposed?1.46:guarded?.77:1))
    b.prevHp=b.hp
    b.hp=Math.max(0,b.hp-damage)
    if(b.boss&&b.hp){
      run.checkpoint=Math.ceil(10*b.hp/b.maxHp)/10
      if(b.prevHp>=.5*b.maxHp&&b.hp<.5*b.maxHp)b.challengeQueued=true
    }
    if(skill.id===5&&!b.boss){
      if(b.stunnedUntil<=clock)b.stunAt=clock
      b.stunnedUntil=skill.at+skill.length
    }
    if(!b.hp||b.stunnedUntil>clock){
      interrupt(b,clock)
      audio.enemy(b,'cut')
    }
    delta.subVectors(b.pos,skill.id===1?hero:skill.origin)
    if(skill.id===2||skill.id===4||delta.lengthSq()<.001)delta.copy(skill.aim)
    delta.normalize()
    react(b,clock,crit,delta,skill.id)
    // Striking creatures brace against lighter hits. A stun still breaks
    // their attack and carries its original momentum into the reaction.
    if(!b.boss)b.impulse.addScaledVector(delta,push*(b.swing?2.2:11)*(crit?1.35:1))
    if(!b.hp){
      run.kills++
      b.deadAt=clock
      b.returnAt=clock+(run.practice?1.1+Math.random()*.94+b.id*.35:1.16)
      const level=run.level
      run.earn(b.reward,b.boss)
      if(level!==run.level||b.boss)audio.reward(b.boss)
      if(b.boss){
        run.checkpoint=1
        nextSpawn=clock+1.35
        boss=null
      }else if(!run.bossDue&&!bugs.some(other=>other.hp)){
        // A quick clear earns a breath, never an empty nine-second field.
        nextSpawn=Math.min(nextSpawn,clock+1.17)
      }
    }
    audio.impact(crit,!b.hp,b)
    feedback.hit(b,damage,crit,clock)
  }
  function dismiss(){
    if(boss||entrance!==Infinity||!run.bossDue)return
    entrance=clock+.96
    for(const b of bugs)if(b.hp){
      b.hp=0
      b.deadAt=clock
      interrupt(b,clock)
      audio.enemy(b,'cut')
    }
  }
  function director(){
    if(run.practice){
      for(const b of bugs)if(clock>=b.returnAt)spawn(b,'beetle')
      return
    }
    if(run.bossDue){
      if(boss)return
      dismiss()
      if(clock>=entrance){
        clear()
        entrance=Infinity
        boss=bugs[0]
        spawn(boss,guardians[run.level-4])
      }
      return
    }
    if(!run.started)return
    // Keep the per-level pace, but let each silhouette enter on its own
    // beat. A busy landing site is retried without displacing a live foe.
    if(!arrivals.length){
      if(clock<nextSpawn)return
      for(let i=0;i<run.count;i++){
        const b=bugs[i]
        if(!b.hp&&(!b.active||clock>=b.returnAt))arrivals.push(b)
      }
      nextSpawn=clock+(arrivals.length?arrivals.length*run.stage.pace:.12)
      nextArrival=clock
    }
    if(arrivals.length&&clock>=nextArrival){
      const b=arrivals.shift()
      if(!spawn(b,team[b.id]))arrivals.push(b)
      nextArrival=clock+.133+.033*(b.id%3)
    }
  }
  function update(time,dt){
    clock=time
    if(run.down)return
    if(dt>0)velocity.subVectors(hero,previous).multiplyScalar(1/dt)
    previous.copy(hero)
    director()
    // Settle the player's contacts against the same visible poses before
    // any enemy advances. A killing blow or stun wins a tie. If a pack has
    // just yielded to the guardian, none of its later slots may retaliate.
    for(const b of bugs)if(targetable(b,time))resolveHits(b,hero,fx,time,dt,hit)
    dismiss()
    for(const b of bugs){
      if(!b.active)continue
      if(b.hp>0){
        steer(b,hero,bugs,camera,run,audio,time,dt)
        if(run.down){
          clear()
          feedback.clear()
          fx.clear()
          return
        }
        if(!b.boss&&b.outside>.33&&!b.swing&&clock>b.stunnedUntil){
          // Keep the damage when a beetle catches up off camera.
          if(place(b,hero,bugs,camera,velocity,false)){
            b.outside=0
            b.born=time
            resetPerformance(b)
            b.escape=0
            b.wait=time+.31
            b.next=time+.95
          }else b.outside=.14
        }
      }
      pose(b,time,dt)
      pressGround(b,shadows)
      if(b.state.support)audio.support(b,b.pos.distanceTo(hero))
      if(!b.hp&&!b.root.visible&&time>b.deadAt+1.1)b.active=false
    }
    feedback.draw(bugs,clock)
  }
  function nearest(limit=Infinity){
    let best=limit*limit,chosen
    for(const b of bugs){
      if(!targetable(b,clock))continue
      const distance=b.pos.distanceToSquared(hero)
      if(distance<best){
        best=distance
        chosen=b
      }
    }
    return chosen
  }
  function targetYaw(fallback){
    const b=nearest()
    return b?Math.atan2(b.pos.x-hero.x,b.pos.z-hero.z):fallback
  }
  function pick(x,y){
    let best=null,score=1
    for(const b of bugs){
      if(!targetable(b,clock))continue
      screen.copy(b.pos)
      screen.y=b.type.height*.44+b.lift
      screen.project(camera)
      const scale=innerHeight/(2*camera.top)
      const rx=Math.max(42,scale*(b.type.r+.22))
      const ry=Math.max(38,scale*(.22+b.type.height*.46))
      const dx=(x-(screen.x+1)*innerWidth/2)/rx,dy=(y-(1-screen.y)*innerHeight/2)/ry
      if(dx*dx+dy*dy<score){
        score=dx*dx+dy*dy
        best={b,born:b.born}
      }
    }
    return best
  }
  function tap({b,born}){
    if(!targetable(b,clock)||b.born!==born||run.down)return
    const yaw=Math.atan2(b.pos.x-hero.x,b.pos.z-hero.z)
    const crit=Math.random()<.23
    const damage=Math.round((106+Math.random()*85)*(crit?1.8:1))
    hit(b,damage,crit,.105,{id:1,aim:delta})
    return yaw
  }
  return {bugs,update,nearest,targetYaw,pick,tap,start,warm:paint=>warmModels(bugs,()=>feedback.warm(paint)),
    get boss(){return boss},
    get focus(){
      if(entrance<Infinity){
        preview.kind=guardians[run.level-4]
        preview.born=entrance
        preview.lift=arrivalHeight(preview.kind)
        bossTarget(preview.pos,hero)
        return preview
      }
      const lead=bugs[0]
      return lead.active&&lead.boss?lead:null
    },
    get performing(){
      return entrance<Infinity||bugs.some(b=>b.active&&(
        b.swing||b.state.challenge>=0||clock<b.born+(b.boss?1.29:.62)||clock-b.deadAt>=0||clock-b.hurt<.25))
    },
    get danger(){return !!boss||bugs.some(b=>b.swing)},
    get kills(){return run.kills}}
}
