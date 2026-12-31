import * as T from 'three'
import {azimuth,elevation} from '../camera.js'
import {createWake,flatten,tread} from './wake.ts'
import {creaturePressure} from './recoil.js'
import {blow,galeUniforms} from './gale.ts'
import {noiseTexture} from './noise.ts'
import {ribbon,flowers} from './ribbon.js'
import {vertexShader,fragmentShader} from './blades.js'

const chunk=64
const sin=Math.sin(azimuth),cos=Math.cos(azimuth)
const ramp=T.MathUtils.smoothstep

// Keep the same plot keys while the orthographic camera tracks a moving subject.
// The long edge includes stems whose roots are just below the screen.
function plotWindow(geometry,heads,uniforms){
  const beds=new T.InstancedBufferAttribute(new Float32Array(4096*3),3)
  beds.setUsage(T.DynamicDrawUsage)
  heads.setAttribute('plot',beds)
  const plots=new T.InstancedBufferAttribute(new Float32Array(4096*3),3)
  plots.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('plot',plots)
  const centre=new T.Vector3()
  let lastX,lastY,lastZ,lastWidth,lastHeight,lastPixels
  return function fill(camera,pixels){
    // Plot membership only follows this fixed-angle camera. Wind, treads,
    // beetle movement and palette changes all use separate shader inputs.
    const {x,y,z}=camera.position
    if(x===lastX&&y===lastY&&z===lastZ&&camera.right===lastWidth&&camera.top===lastHeight&&pixels===lastPixels)return
    lastX=x
    lastY=y
    lastZ=z
    lastWidth=camera.right
    lastHeight=camera.top
    lastPixels=pixels
    camera.getWorldDirection(centre)
    centre.multiplyScalar(-camera.position.y/centre.y).add(camera.position)
    const width=camera.right,depth=camera.top/Math.sin(elevation)
    const xRadius=width*cos-depth*sin+1.6,zRadius=depth*cos-width*sin+1.6
    const area=4*width*depth
    const ranks=Math.min(1280,1280*Math.pow(78/area,.73))
    uniforms.meadowView.value.set(width,camera.top)
    uniforms.ranks.value=ranks
    uniforms.breadth.value=Math.min(3.6,Math.pow(1280/ranks,.54))
    uniforms.footprint.value=2*camera.top/pixels
    let count=0,patches=0
    for(let x=2*Math.floor((centre.x-xRadius)/2);x<=centre.x+xRadius;x+=2){
      for(let z=2*Math.floor((centre.z-zRadius)/2);z<=centre.z+zRadius;z+=2){
        const dx=x+1-centre.x,dz=z+1-centre.z
        if(Math.abs(dx*cos-dz*sin)>width+2.15||Math.abs(dx*sin+dz*cos)>depth+2.65)continue
        beds.setXYZ(patches++,x,z,0)
        // The first group (including flower stems) spans the entire plot.
        // Remaining groups are batched by metre quadrant, so invisible
        // quadrants can be culled without changing the visible tuft keys.
        for(let rank=0;rank<Math.min(256,ranks);rank+=chunk)plots.setXYZ(count++,x,z,rank)
        for(let q=0;q<4;q++){
          const u=dx+(q&1)-.5,v=dz+(q>>1)-.5
          const across=u*cos-v*sin,along=u*sin+v*cos
          // Half diagonal, root scatter, lean and the extra projected height
          // on the near side. Keep the margin during displacement waves.
          if(Math.abs(across)>width+1.62||along< -depth-1.62||along>depth+2.16)continue
          for(let base=256;base+q<ranks;base+=256)plots.setXYZ(count++,x,z,base+q*chunk)
        }
      }
    }
    heads.instanceCount=patches
    beds.clearUpdateRanges()
    beds.addUpdateRange(0,patches*3)
    beds.needsUpdate=true
    geometry.instanceCount=count
    plots.clearUpdateRanges()
    plots.addUpdateRange(0,count*3)
    plots.needsUpdate=true
  }
}

function impacts(fx,time,hero){
  const {strike,claw,sweep}=fx
  const arc=time-sweep.at
  if(arc>=0&&arc<.36)tread(hero.x,hero.z,.75+1.6*ramp(arc,0,.28))
  const hit=time-strike.at-strike.delay
  if(hit>=0&&hit<1.32){
    const wave=ramp(hit,0,.19)*(1-ramp(hit,.67,1.32))
    for(let i=-1;i<=2;i++){
      const x=strike.origin.x+i*strike.aim.x*.53,z=strike.origin.z+i*strike.aim.z*.53
      if(wave>0)tread(x,z,(i===0?1.06:.83)*wave)
      if(i>=0&&wave>0)flatten(x,z,.53*wave)
    }
  }
  const age=time-claw.at
  if(age>.38&&age<4.04){
    const reach=8.625*claw.scale*ramp(age,.64,1.53)
    const samples=Math.max(1,Math.ceil(reach/.86))
    for(let i=0;i<=samples;i++){
      const d=reach*i/samples
      const x=claw.origin.x+d*claw.aim.x,z=claw.origin.z+d*claw.aim.z
      // The near end of the spill releases first, just like honey-trail.
      const release=1-ramp(age,2.17+d*.18,2.78+d*.18)
      if(release>0){
        tread(x,z,1.54*ramp(age,.38,.75)*release)
        if(age>1.43)flatten(x,z,.94*release)
      }
    }
  }
}

export async function createField(scene,studio,fx,hero,marker,colorUniforms){
  const file=await fetch(new URL('./burst-pressure.bin',import.meta.url))
  const brush=new Uint8Array(await file.arrayBuffer())
  if(!file.ok||brush.length!==128*128)throw Error('Missing Burst pressure texture')
  const wake=createWake(brush)
  const {shade,castMatrix,fieldCast,meadow,beetles}=studio
  const uniforms={
    ...colorUniforms,...galeUniforms,meadowView:{value:new T.Vector2()},beetles,shade,castMatrix,fieldCast,groundNoise:{value:noiseTexture()},
    grassWake:{value:wake.map},wakeOrigin:{value:wake.origin},wakeSpan:{value:wake.span},
    target:{value:new T.Vector3()},ranks:{value:0},breadth:{value:1},footprint:{value:0}
  }
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:T.DoubleSide})
  const field=new T.Mesh(ribbon(chunk),material)
  field.name='Silver grass'
  field.frustumCulled=false
  field.renderOrder=-90
  scene.add(field)
  const blooms=new T.Mesh(flowers(),material)
  blooms.name='Meadow flowers'
  blooms.frustumCulled=false
  blooms.renderOrder=-89
  field.add(blooms)
  const fill=plotWindow(field.geometry,blooms.geometry,uniforms)
  function setEnabled(on){
    field.visible=on
    meadow.value=on
  }
  function update(camera,pixels,time,dt,bugs){
    if(!field.visible)return
    blow(dt)
    for(const b of beetles.value)if(b.z>.1){
      // A narrow trail of pressed stems at the feet and a wider parted fringe.
      tread(b.x,b.y,.59*b.z*b.w)
      flatten(b.x,b.y,.255*b.z*b.w)
    }
    impacts(fx,time,hero)
    if(bugs)creaturePressure(wake,bugs,time)
    wake.update(hero.x,hero.z,time,true,false,fx.burst)
    uniforms.target.value.set(marker.position.x,marker.position.z,marker.visible?1:0)
    fill(camera,pixels)
  }
  return {update,setEnabled,get enabled(){return field.visible}}
}
