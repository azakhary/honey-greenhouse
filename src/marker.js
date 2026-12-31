import * as T from 'three'

const clamp=x=>Math.max(0,Math.min(x,1))
const ease=x=>1-(1-clamp(x))**3
function crystal(){
  const geometry=new T.OctahedronGeometry(.114)
  const points=geometry.attributes.position
  const colors=[]
  const palette=[0xffbd0b,0xffed78,0xe07c00,0xf99b00,0xffdd39,0xfff7b2,0xff9e00,0xf6af0e]
  for(let i=0;i<points.count;i++){
    const h=points.getY(i)
    points.setY(i,h*(h>0?.98:2.45))
    const c=new T.Color(palette[Math.floor(i/3)])
    if(h>0)c.lerp(new T.Color(0xffffff),.45)
    colors.push(c.r,c.g,c.b)
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geometry
}

export function createMarker(scene){
  const root=new T.Group()
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false})
  const geo=crystal()
  const pin=new T.Mesh(geo,mat)
  const dust=new T.InstancedMesh(geo,mat,12)
  dust.frustumCulled=false
  const dial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{age:{value:0},alpha:{value:1}},
    vertexShader:`varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 p;
      uniform float age,alpha;
      float ring(float radius,float width,float r){
        float w=fwidth(r);
        return 1.-smoothstep(width-w,width+w,abs(r-radius));
      }
      void main(){
        float t=min(age/.42,1.);
        float r=length(p);
        float a=atan(p.y,p.x);
        float tick=step(.83,cos(a*4.+age*2.2));
        float core=.375+.018*sin(8.*age);
        float wave=ring(.26+.66*(1.-pow(1.-t,3.)),.028*(1.-t),r)*(1.-t);
        float band=ring(core,.039,r);
        float trim=ring(core+.11,.018,r)*tick;
        float line=ring(core-.065,.012,r);
        float glow=.24*exp(-6.*abs(r-core))+.5*exp(-r*r*17.);
        float flare=1.-smoothstep(.015,.116,r);
        float mask=max(max(trim,band),max(wave,line));
        vec3 ink=mix(vec3(1.,.46,.005),vec3(1.,.87,.12),.5+.49*cos(a+age*4.));
        vec3 color=mix(ink,vec3(1.,.975,.58),max(line,flare));
        gl_FragColor=vec4(color,alpha*min(1.,glow+flare+mask));
        #include <colorspace_fragment>
      }`
  })
  const ring=new T.Mesh(new T.PlaneGeometry(1.68,1.68).rotateX(-Math.PI/2),dial)
  ring.position.y=.012
  ring.renderOrder=8
  root.add(pin,ring,dust)
  root.visible=false
  scene.add(root)
  let born=0,landed=null
  const piece=new T.Object3D()
  return {
    root,
    place(at,time,reset){
      if(!root.visible||reset){born=time;landed=null}
      root.visible=true
      root.position.copy(at)
    },
    update(time,arrived){
      if(!root.visible)return
      const age=time-born
      if(arrived)landed??=Math.max(time,born+.2)
      else landed=null
      const fade=landed===null?1:1-clamp((time-landed)/.18)
      if(!fade){root.visible=false;return}
      mat.opacity=fade
      dial.uniforms.age.value=age
      dial.uniforms.alpha.value=fade
      pin.position.y=.335+1.1*(1-ease(age/.19))+.055*Math.sin(age*9)-.32*(1-fade)
      pin.scale.set(1,1+.85*(1-clamp(age/.2)),1).multiplyScalar(fade)
      pin.rotation.y=age*3.2
      const u=clamp((age-.07)/.47)
      dust.visible=u>0&&u<1
      if(dust.visible){
        for(let i=0;i<dust.count;i++){
          const angle=i*2.4,r=(.23+.11*(i%5))*ease(u)
          piece.position.set(Math.cos(angle)*r,.03+(.23+.032*i)*4*u*(1-u),Math.sin(angle)*r)
          piece.rotation.set(-u,angle,Math.cos(angle)*u*2)
          piece.scale.setScalar((.19+.09*(i%3))*Math.sin(Math.PI*u)*fade)
          piece.updateMatrix()
          dust.setMatrixAt(i,piece.matrix)
        }
        dust.instanceMatrix.needsUpdate=true
      }
    }
  }
}
