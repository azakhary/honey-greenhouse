import * as T from 'three'
import {flightTime} from './patterns.js'

const ease=T.MathUtils.smoothstep

// There is a single mortar slot in the roster. Its pearl uses the same
// vertex-colour material program as the destination pin. Bake the bands and
// a curved reflection into the sphere once, using Fizzy's water colours.
function pearl(){
  const geometry=new T.SphereGeometry(.132,36,22)
  const normals=geometry.attributes.normal
  const color=new T.Color(),lo=new T.Color('#08779e'),hi=new T.Color('#50e1e1')
  const edge=new T.Color('#16485d'),white=new T.Color('#ebffff')
  const colors=new Float32Array(normals.count*3)
  for(let i=0;i<normals.count;i++){
    const x=normals.getX(i),y=normals.getY(i),z=normals.getZ(i)
    color.copy(lo).lerp(hi,.22+.72*ease(y-.23*x,-.25,-.07))
    color.lerp(white,.58*ease(-y,-.03,.77))
    color.lerp(hi,.87*(1-ease(z,.17,.48)))
    color.lerp(edge,1-ease(z,0,.2))
    const glint=Math.hypot((x+.33)*.68,y-.50-.47*(x+.33))
    color.lerp(white,(1-ease(glint,.103,.2))*ease(z,.2,.42))
    color.toArray(colors,i*3)
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,
  }))
  mesh.name='Fizzy • water drop'
  mesh.renderOrder=5
  mesh.visible=false
  return mesh
}

export function createDroplet(camera){
  const mesh=pearl()
  const from=new T.Vector3(),lip=new T.Vector3(),previous=new T.Vector3()
  let owner,prior=-Infinity,interrupted=Infinity,last=0
  function clear(){
    owner=null
    mesh.visible=false
    prior=-Infinity
  }
  function flight(b,time){
    const a=b.swing
    const launch=a.end-flightTime
    if(owner!==a){
      clear()
      owner=a
      interrupted=Infinity
    }
    const age=time-launch
    if(age<-.16||age>flightTime+.116){mesh.visible=false;return}
    // A render step can straddle release. Interpolate across that step,
    // then detach so recoil, knockback and turning never drag the projectile.
    if(prior<launch){
      b.model.muzzle.getWorldPosition(lip)
      if(time>=launch&&Number.isFinite(prior)){
        from.lerpVectors(previous,lip,(launch-prior)/(time-prior))
      }else from.copy(lip)
      previous.copy(lip)
      prior=time
    }
    const u=T.MathUtils.clamp(age/flightTime,0,1)
    const squash=ease(time-a.end,-.028,.05)
    const size=ease(age,-.106,.04)*(1-ease(time-a.end,.008,.116))
    const y=.065
    // The barrel aims along (target range - lip offset, 3.35) at release.
    // Pick the parabola whose tangent at u=0 follows that same bore.
    const height=T.MathUtils.lerp(from.y,y,u)+(3.35+from.y-y)*u*(1-u)
    mesh.position.set(T.MathUtils.lerp(from.x,a.x,u),height,T.MathUtils.lerp(from.z,a.z,u))
    mesh.quaternion.copy(camera.quaternion)
    mesh.scale.set(size*(1+.81*squash),size*(1-.74*squash),size)
    last=mesh.material.opacity=.93*(1-squash*.22)
    mesh.visible=size>.006
  }
  function stop(time){
    if(!mesh.visible)return
    interrupted=Math.min(interrupted,time)
    mesh.material.opacity=last*(1-ease(time-interrupted,0,.09))
    if(mesh.material.opacity<.001)clear()
  }
  return {mesh,flight,stop,clear}
}
