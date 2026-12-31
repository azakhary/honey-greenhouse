import {createGroundPose} from './ground-pose.js'
import * as T from 'three'
import {outline} from './scale.js'
import {hairMaterial,ink} from './character/hair.js'
import {bodyPaint,bodyInk} from './character/skin.js'
import {celMaterial,inkMaterial,visorMaterial} from './character/armor.js'
import {rigMaterial} from './character/rig.js'
import {heroMotion} from './hero-motion.js'

// motion/honey.bin packs each material into one indexed mesh. The typed
// views share the file buffer, including the separate silhouette for the sun.
async function read(url){
  const r=await fetch(url)
  if(!r.ok)throw Error('Cannot load '+url.pathname)
  return r.arrayBuffer()
}
function unpack(data){
  const size=new DataView(data).getUint32(0,true)
  const layout=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,size)))
  const start=4+Math.ceil(size/4)*4
  const types={Float32Array,Uint32Array,Uint16Array,Uint8Array}
  function attribute(n,offset,count,type){
    return new T.BufferAttribute(new types[type](data,start+offset,count),n)
  }
  const result={}
  for(const [name,{index,attrs}] of Object.entries(layout)){
    const g=new T.BufferGeometry()
    for(const [key,attr] of Object.entries(attrs))g.setAttribute(key,attribute(...attr))
    g.setIndex(attribute(1,...index))
    result[name]=g
  }
  return result
}

export async function createHero(){
  const [poses,model]=await Promise.all([
    read(new URL('../motion/poses.bin',import.meta.url)),
    read(new URL('../motion/honey.bin',import.meta.url))
  ])
  const animation=heroMotion(new Float32Array(poses))
  const root=new T.Group(),hair=new T.Group()
  const unit=1.75/1500,geo=unpack(model)
  const groundPose=createGroundPose(geo.shadow)
  const recovery=new T.Vector3(),jointPoint=new T.Vector3(),helmet=new T.Vector3()
  geo.visor.computeBoundingSphere()
  const visorCenter=geo.visor.boundingSphere.center
  root.name='Honey'
  root.scale.setScalar(unit)
  hair.matrixAutoUpdate=false
  root.add(hair)
  function surface(name,material){
    const mesh=new T.Mesh(geo[name],material)
    mesh.name='Honey / '+name
    mesh.frustumCulled=false
    if(name==='hair')hair.add(mesh)
    else{
      rigMaterial(material,animation.matrices)
      root.add(mesh)
    }
    return mesh
  }
  const glass=visorMaterial()
  surface('armor',celMaterial())
  surface('ink',inkMaterial())
  surface('visor',glass)
  surface('skin',bodyPaint())
  surface('skin',bodyInk(outline/unit))
  surface('hair',hairMaterial())
  surface('hair',ink('#341b18',1.55,.08,.42))

  // Only alpha is sampled by the studio and meadow. No enamel, outlines,
  // visor reflections or depth sorting are needed in this pass.
  const shadow=surface('shadow',new T.ShaderMaterial({
    side:T.DoubleSide,depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'void main(){gl_FragColor=vec4(0.,0.,0.,1.);}'
  }))
  shadow.layers.set(1)
  function update(state){
    const transfer=animation.update(state)
    root.rotation.y+=transfer
    if(state.downAge>=0){
      groundPose(animation.matrices,state.downAge)
      // The knockdown travels away from the planted root. Keep the frame
      // on the seated body, without following each fall of a gauntlet.
      animation.joint(0,recovery).multiplyScalar(.48)
      recovery.addScaledVector(animation.joint(4,jointPoint),.3)
      for(const i of [25,46])recovery.addScaledVector(animation.joint(i,jointPoint),.11)
      root.updateWorldMatrix(true,false)
      recovery.applyMatrix4(root.matrixWorld)
    }
    hair.matrix.copy(animation.matrices[4])
    hair.matrixWorldNeedsUpdate=true
    const azimuth=(state.azimuth??0)-transfer,elevation=state.elevation??.6
    // Follow the actual helmet when a cast turns through local space.
    // The actor heading alone can change on an interrupted revolution.
    const e=animation.matrices[4].elements
    // Keep hit numbers clear of the actual visor, including low casts.
    helmet.copy(visorCenter).applyMatrix4(animation.matrices[4])
      .multiplyScalar(unit).applyQuaternion(root.quaternion).add(root.position)
    const x=Math.sin(azimuth)*Math.cos(elevation),y=Math.sin(elevation),z=Math.cos(azimuth)*Math.cos(elevation)
    const side=x*e[0]+y*e[1]+z*e[2],front=x*e[8]+y*e[9]+z*e[10]
    const length=Math.max(.36,Math.hypot(side,front))
    glass.uniforms.uSlant.value.set(side/length,y)
  }
  update({time:0,dt:0,speed:0,distance:0})
  // All seven enemy pressure points are free during a defeat. Put them
  // beneath the hips, gauntlets, heels and knees until the player stands.
  const supportJoints=[0,14,35,25,46,24,45]
  function onGround(slots){
    for(let i=0;i<supportJoints.length;i++){
      const p=animation.joint(supportJoints[i],jointPoint).applyMatrix4(root.matrixWorld)
      const contact=1-T.MathUtils.smoothstep(p.y,.174,i===0?.48:.346)
      slots[i].set(p.x,p.z,contact,i===0?1.32:i<=2?1.03:.85)
    }
  }
  function joint(name,out){
    const index=name==='LeftHand'?8:name==='LeftHandMiddle1'?14:-1
    if(index<0)return false
    root.updateWorldMatrix(true,false)
    animation.joint(index,out).applyMatrix4(root.matrixWorld)
    return true
  }
  function cast(id){
    root.rotation.y+=animation.cast(id)
    return animation.spin
  }
  return {root,update,joint,cast,recovery,helmet,onGround,get phase(){return animation.phase},get busy(){return animation.busy}}
}
