import * as T from 'three'
import {capacity} from './run.js'
import {createDroplet} from './droplet.js'

const ease=T.MathUtils.smoothstep

// This is the ground half of the combat HUD. Draw *after* blades and terrain,
// before bodies, so the same edge remains readable in long grass without
// painting a line through a character. One instanced draw holds every active
// real damage shape. No frame-sized texture upload or per-enemy material.
function warningBatch(){
  const geometry=new T.InstancedBufferGeometry()
  geometry.setIndex([0,2,1,2,3,1])
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, -1,1,0, 1,1,0
  ],3))
  const field=name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
    geometry.setAttribute(name,a.setUsage(T.DynamicDrawUsage))
    return a
  }
  const anchor=field('anchor'),shape=field('boundary'),timer=field('timer')
  // A ground-space distance field keeps the stroke width in display pixels
  // for lanes, cones, discs and open rings in the same draw call.
  const material=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:false,
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    uniforms:{pixels:{value:1}},
    vertexShader:`
      attribute vec4 anchor;
      attribute vec4 boundary;
      attribute vec4 timer;
      varying vec2 local;
      varying vec4 gate;
      varying vec4 phase;
      void main(){
        gate=boundary;
        phase=timer;
        vec2 size=boundary.w>0.?vec2(boundary.x,boundary.w*.5):vec2(boundary.x);
        local=position.xy*(size+.095)+vec2(0.,boundary.w*.5);
        vec2 p=anchor.xy+mat2(anchor.w,-anchor.z,anchor.z,anchor.w)*local;
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.014,p.y,1.);
      }`,
    fragmentShader:`
      uniform float pixels;
      varying vec2 local;
      varying vec4 gate;
      varying vec4 phase;
      void main(){
        float r=length(local);
        float edge=r-gate.x;
        float front=r-mix(gate.y,gate.x,phase.x);
        if(gate.w>0.){
          edge=max(abs(local.x)-gate.x,abs(local.y-.5*gate.w)-.5*gate.w);
          front=local.y-phase.x*gate.w;
        }else if(gate.y>0.){
          edge=max(edge,gate.y-r);
        }else if(gate.z<3.14){
          edge=max(edge,abs(local.x)*cos(gate.z)-local.y*sin(gate.z));
        }
        float px=max(.0001,length(vec2(dFdx(edge),dFdy(edge))))*pixels;
        float fpx=max(.0001,length(vec2(dFdx(front),dFdy(front))))*pixels;
        float d=edge/px;
        float v=front/fpx;
        float inside=1.-smoothstep(-.65,.65,d);
        // Keep a thin ink keyline around the warm edge. The advancing
        // front must still be visible against the red poppy blades.
        float outline=1.-smoothstep(1.34,2.54,abs(d));
        float rim=1.-smoothstep(.32,1.31,abs(d));
        float progress=(1.-smoothstep(.17,1.33,abs(v)))*inside*(1.-phase.w);
        float wave=(1.-smoothstep(0.,9.,abs(v+3.)))*inside;
        float hot=phase.z;
        float land=phase.w;
        vec3 wine=vec3(.054,.003,.013);
        vec3 rose=vec3(1.,.084,.119);
        vec3 light=vec3(1.,.866,.562);
        vec3 fill=mix(vec3(.75,.013,.048),rose,hot);
        fill=mix(fill,light,land);
        float alpha=(.14+.137*hot+.122*wave+.062*land)*inside;
        fill=mix(fill,wine,outline);
        alpha=mix(alpha,.79,outline);
        fill=mix(fill,mix(vec3(1.,.257,.158),light,hot),rim);
        alpha=mix(alpha,1.,rim);
        fill=mix(fill,light,progress);
        alpha=mix(alpha,.98,progress);
        gl_FragColor=vec4(fill,alpha*phase.y);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Attack footprints'
  mesh.renderOrder=-82
  mesh.onBeforeRender=renderer=>{material.uniforms.pixels.value=Math.max(1,renderer.getPixelRatio())}
  mesh.frustumCulled=false
  mesh.visible=false
  function add(i,a,time,fade){
    const u=T.MathUtils.clamp((time-a.start)/(a.end-a.start),0,1)
    const age=time-a.end
    const opacity=fade*ease(u,0,.1)*(1-ease(age,.04,.295))
    if(!opacity)return i
    const hot=ease(age,-.247,-.025)
    const landed=ease(age,-.013,.072)
    anchor.setXYZW(i,a.x,a.z,Math.sin(a.heading),Math.cos(a.heading))
    shape.setXYZW(i,a.width||a.radius,a.inner,a.span*.5,a.length)
    timer.setXYZW(i,u,opacity,hot,landed)
    return i+1
  }
  function finish(n){
    mesh.visible=n>0
    if(!n)return
    geometry.instanceCount=n
    anchor.needsUpdate=shape.needsUpdate=timer.needsUpdate=true
  }
  return {mesh,add,finish}
}

export function createWarnings(scene,camera){
  const batch=warningBatch()
  const drop=createDroplet(camera)
  scene.add(batch.mesh,drop.mesh)
  const previous=Array.from({length:capacity},()=>({a:null,fadeAt:0}))
  function update(bugs,time){
    let count=0,shooting=false
    for(const b of bugs){
      const slot=previous[b.id],a=b.swing
      if(a){
        slot.a=a
        slot.fadeAt=Infinity
        count=batch.add(count,a,time,1)
        if(a.slow&&b.hp){
          drop.flight(b,time)
          shooting=true
        }
      }else if(slot.a){
        slot.fadeAt=Math.min(slot.fadeAt,time)
        const fade=1-ease(time-slot.fadeAt,0,.125)
        if(fade&&time<slot.a.end+.295)count=batch.add(count,slot.a,slot.fadeAt,fade)
        else slot.a=null
      }
    }
    batch.finish(count)
    if(!shooting)drop.stop(time)
  }
  function clear(){
    for(const slot of previous)slot.a=null
    batch.finish(0)
    drop.clear()
  }
  function warm(draw){
    batch.add(0,{start:0,end:1,x:0,z:0,heading:0,width:0,radius:1,inner:0,span:Math.PI*2,length:0},.55,1)
    batch.finish(1)
    drop.mesh.visible=true
    draw()
    clear()
  }
  return {update,clear,warm}
}
