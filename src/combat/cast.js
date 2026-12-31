import {prepareTransitions,transition} from './transitions.js'
import {Group,Vector3} from 'three'
import {beetleScale} from '../scale.js'
import {createBeetle} from '../beetle/index.js'
import {createModel as needle} from '../creatures/needle.js'
import {createModel as fizzy} from '../creatures/fizzy.js'
import {createModel as shear} from '../creatures/shear.js'
import {createModel as carillon} from '../creatures/carillon.js'
import {createModel as camellia} from '../creatures/camellia.js'
import {createModel as vesper} from '../creatures/vesper.js'
import {types} from './species.js'
import {createPerformance,resetPerformance,perform} from './performance.js'

const factories={beetle:createBeetle,needle,fizzy,shear,carillon,camellia,vesper}


// Every slot only loads the species it can actually host. Swapping is a
// visibility change, including for the slot that becomes a guardian.
export async function makeBug(scene,id,shadow,options,samples){
  const root=new Group(),models=new Map()
  scene.add(root)
  for(const kind of options){
    const model=await factories[kind]()
    prepareTransitions(model,types[kind].boss,samples)
    if(kind==='beetle')model.root.scale.setScalar(beetleScale)
    model.root.visible=false
    models.set(kind,model)
    root.add(model.root)
  }
  const phase=id*2.73
  const state=createPerformance(phase)
  const b={id,models,root,shadow,pos:root.position,phase,velocity:new Vector3(),impulse:new Vector3(),state}
  retire(b)
  return b
}
export function retire(b){
  b.hp=0
  b.swing=null
  b.boss=false
  b.root.visible=false
  b.shadow.set(0,0,0,1)
  b.returnAt=Infinity
  b.deadAt=-Infinity
  b.active=false
  if(b.model)b.model.root.visible=false
}
export function warmModels(bugs,paint){
  for(const b of bugs){
    b.root.visible=true
    for(const model of b.models.values()){
      model.root.visible=true
      model.update(b.state)
      if(model.membrane)model.membrane.visible=true
    }
  }
  paint()
  for(const b of bugs){
    b.root.visible=b.active
    for(const model of b.models.values()){
      model.root.visible=b.active&&model===b.model
      if(model.membrane)model.membrane.visible=false
    }
  }
}
export function equip(b,kind,run,time,first){
  retire(b)
  b.active=true
  b.kind=kind
  b.type=types[kind]
  b.boss=!!b.type.boss
  b.level=run.level
  b.model=b.models.get(kind)
  b.model.root.visible=true
  b.model.tint?.(run.stage.color)
  b.root.visible=true
  b.root.name=kind+' '+b.id
  resetPerformance(b)
  b.last={}
  b.deadAt=Infinity
  b.born=first?-1:time
  b.exposedUntil=0
  b.stunnedUntil=-1
  b.wait=time+(first?b.id?1.97:1.42:b.boss?.996:.38)
  b.next=b.boss?time+1.76:b.wait+.56+Math.random()*.65
  b.nextFlight=time+(first?2.3+1.76*b.id:1.3+Math.random()*2)
  b.outside=b.sequence=b.escape=b.lift=0
  b.parity=b.id%2?1:-1
  b.damage=run.stage.damage
  b.reward=b.boss?run.stage.prize:Math.round(run.stage.xp*b.type.xp)
  b.maxHp=b.hp=b.prevHp=Math.round(b.boss?b.type.hp*(1+.16*run.clears):run.stage.armor*b.type.hp*(.91+Math.random()*.18))
}
export function pose(b,time,dt){
  if(!b.resetPose&&dt===0)return
  const s=b.state
  const decay=Math.exp(-11*dt)
  b.pos.addScaledVector(b.impulse,(1-decay)/11)
  b.impulse.multiplyScalar(decay)
  if(!b.hp){
    b.pos.addScaledVector(b.velocity,(1-decay)/11)
    b.velocity.multiplyScalar(decay)
    s.open*=Math.exp(-14*dt)
  }
  perform(b,time,dt)
  transition(b,time-b.born,time-b.deadAt)
  if(!b.root.visible&&!b.resetPose)return
  // The golden beetle is the one model authored above its in-world size.
  if(b.kind==='beetle'){
    const {speed,forward,side,stepX,stepZ}=s
    s.speed/=beetleScale
    s.forward/=beetleScale
    s.side/=beetleScale
    s.stepX/=beetleScale
    s.stepZ/=beetleScale
    s.support=b.model.update(s)??0
    s.speed=speed
    s.forward=forward
    s.side=side
    s.stepX=stepX
    s.stepZ=stepZ
  }else s.support=b.model.update(s)??0
  b.resetPose=false
}
