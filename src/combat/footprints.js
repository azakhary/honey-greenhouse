import {Vector3,MathUtils} from 'three'

const ease=MathUtils.smoothstep
const at=new Vector3()

// A guardian has the field to itself. Reuse the party's seven contact
// entries for individual talons, striking bells and the falling body.
export function pressGround(b,slots){
  if(!b.boss){
    const s=b.state
    const airborne=b.kind==='needle'?.88*(1-s.dead)*(.97-.38*s.attack-.39*s.stun):
      b.kind==='beetle'?.47*s.open:b.kind==='shear'?.36*s.attack:0
    const weight=b.opacity*(1-ease(b.lift,0,.46))*(1-airborne)
    b.shadow.set(b.pos.x,b.pos.z,weight,b.type.r/.29)
    return
  }
  let i=0
  for(const {node,y,z,width,rim} of b.model.contacts){
    node.updateWorldMatrix(true,false)
    at.set(0,y,z).applyMatrix4(node.matrixWorld)
    // As the bell tips its brass lip reaches the ground before the centre.
    if(rim){
      const vertical=node.matrixWorld.elements[5]/b.root.scale.x
      at.y-=b.root.scale.x*rim*Math.sqrt(Math.max(0,1-vertical*vertical))
    }
    const weight=b.opacity*(1-ease(at.y,.006,rim?.32:.248))
    slots[i++].set(at.x,at.z,weight,width*b.root.scale.x)
  }
  const settle=ease(b.state.dead,.33,.67)
  slots[i++].set(b.pos.x,b.pos.z,b.opacity*settle,b.kind==='camellia'?2.19:2.78)
  while(i<slots.length)slots[i++].z=0
}
