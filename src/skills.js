import * as T from 'three'
import {ThreeVfxLightManager} from 'nixie-fx/three'
import {loadKit} from './nixie.js'

import {rivetSkills,createRivet} from './rivet/index.js'

const honey=[
  {id:1,name:'Sweep',asset:'honey-arc',cooldown:1.15,delay:0,scale:1,reach:0},
  {id:2,name:'Strike',asset:'honey-slash',cooldown:2.1,delay:.12,scale:.82,reach:1.71},
  {id:3,name:'Burst',asset:'honey-charge',cooldown:3.8,delay:.32,scale:.77,reach:0},
  {id:4,name:'Claw',asset:'honey-claw',cooldown:5.6,delay:0,scale:.69,reach:2.42}
]

export const skills=[...honey,...rivetSkills]

function position(instance,origin,yaw,scale){
  const root=instance.root
  // The effect export faces +X, the actor faces +Z.
  root.position.copy(origin)
  root.rotation.y=yaw-Math.PI/2
  root.scale.setScalar(scale)
  root.updateMatrixWorld(true)
}

export async function createSkills(scene,camera,onProgress,renderer){
  const [{runtime,definitions,restoreTextures},rivet]=await Promise.all([loadKit(scene,camera,onProgress,renderer),createRivet(scene,camera)])
  const lights=ThreeVfxLightManager.forScene(scene,4)
  const slots=honey.map(spec=>{
    const definition=definitions.get(spec.asset)
    if(!definition)throw Error('Missing '+spec.asset)
    const effect=runtime.createEffect(definition,{seed:1,autoStart:false})
    effect.pause()
    effect.root.visible=false
    lights.add(effect)
    if(spec.id===1){
      for(const [name,value] of Object.entries({radius:1.87,start:128,sweep:-325,arrive:.48,ease:1.75})){
        effect.setParameter(name,value)
      }
    }
    return {...spec,effect,length:definition.timeline.duration,at:-100,origin:new T.Vector3(),aim:new T.Vector3(),started:false}
  })
  const all=slots.concat(rivet.slots)
  const remaining=Object.fromEntries(skills.map(s=>[s.id,0]))
  const breath=new T.Matrix4().makeScale(.52,.52,.52)
  const burst=new T.Vector4(0,0,0,1)
  const claw=slots[3]
  const strike=slots[1]
  function cast(id,time,hero,yaw,bug){
    const s=all[id-1]
    if(time<s.at+s.cooldown)return false
    s.at=time
    remaining[id]=s.cooldown
    s.yaw=yaw
    s.aim.set(Math.sin(yaw),0,Math.cos(yaw))
    s.origin.copy(hero).addScaledVector(s.aim,s.reach)
    s.started=false
    if(s.part)rivet.begin(s,hero,bug)
    return true
  }
  function update(time,hero){
    rivet.update(time,hero,remaining)
    burst.z=0
    for(const s of slots){
      const {effect,id}=s
      const age=time-s.at
      const t=(age-s.delay)*(id===1?.84:1)
      remaining[id]=Math.max(0,s.cooldown-age)
      if(t<0||t>=s.length){
        if(effect.root.visible){
          effect.seek(0)
          effect.root.visible=false
        }
        continue
      }
      if(!s.started){
        // Burst belongs to the caster at the bottom of her crouch. Once
        // released, the pool, hand and strike stay where they were cast.
        if(id===3)s.origin.copy(hero)
        position(effect,s.origin,s.yaw,s.scale)
        if(id===2){
          // The jet points along +Z in the strike project's local space.
          effect.root.rotation.y=s.yaw+.18
          effect.root.updateMatrixWorld(true)
          effect.setSlot('breath',breath.setPosition(hero.x,1.1,hero.z))
        }
        effect.seek(0)
        s.started=true
      }
      if(id===1)position(effect,hero,s.yaw,1)
      if(id===3)burst.set(s.origin.x,s.origin.z,t*60,s.scale)
      effect.root.visible=true
      effect.advanceTo(t)
    }
    lights.update(0,camera)
  }
  // Exercise actual draws during loading, including the delayed slam.
  function warm(draw){
    for(const s of slots){
      position(s.effect,s.origin,0,s.scale)
      s.effect.root.visible=true
    }
    for(const age of [.103,.39,.63,1.56]){
      for(const s of slots)s.effect.advanceTo(Math.min(age,s.length-.01))
      lights.update(0,camera)
      draw()
    }
    for(const s of slots){s.effect.seek(0);s.effect.root.visible=false}
    lights.update(0,camera)
    rivet.warm(draw)
  }
  function clear(){
    for(const s of all){
      s.at=-100
      remaining[s.id]=0
      if(s.active){s.part.end();s.active=false}
      if(s.part){
        s.bug=null
        s.impact=s.locked=false
        s.cast.target=undefined
      }
      if(s.effect?.root.visible){s.effect.seek(0);s.effect.root.visible=false}
    }
    burst.z=0
    rivet.uniforms.spellLamp.value.w=0
    lights.update(0,camera)
  }
  const [bell,bloom,wheel,storm]=rivet.slots
  return {cast,update,warm,clear,link:rivet.link,uniforms:rivet.uniforms,bell,bloom,wheel,storm,restoreTextures,remaining,burst,claw,strike,sweep:slots[0],charge:slots[2],get burstAt(){return slots[2].at}}
}
