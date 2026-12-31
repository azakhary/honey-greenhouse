import {shadowBatch,shadowSample} from './creature-shadows.js'
import {capacity} from './combat/run.js'
import {meadowShader} from './grass/colors.js'
import * as T from 'three'

export function createStudio(renderer,scene,hero,burst,colorUniforms){
  // Cast Honey's animated silhouette from the key light to make the soft
  // graphite contact shadow on the studio floor.
  const actor=new T.Scene()
  actor.add(hero)
  scene.add(actor,new T.AmbientLight(0xffffff,Math.PI))
  const shadow=new T.WebGLRenderTarget(256,256,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false})
  const sun=new T.OrthographicCamera(-1.55,1.55,1.55,-1.55,.1,16)
  sun.layers.set(1)
  const project=new T.Matrix4(),fieldCast={value:new T.Vector3()}
  let cast,lead
  function connect(bugs){
    lead=bugs[0]
    cast=shadowBatch(actor,hero.position,fieldCast,bugs)
  }
  const material=new T.ShaderMaterial({
    uniforms:{...colorUniforms,fieldCast,beetles:{value:Array.from({length:capacity},()=>new T.Vector4(0,0,0,1))},meadow:{value:true},shade:{value:shadow.texture},castMatrix:{value:project},foot:{value:hero.position},pool:{value:burst}},
    vertexShader:`
      varying vec3 at;
      varying vec2 screen;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        at=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
        screen=gl_Position.xy;
      }`,
    fragmentShader:`
      ${meadowShader}
      uniform mat4 castMatrix;
      uniform sampler2D shade;
      ${shadowSample}
      uniform vec4 pool;
      uniform bool meadow;
      uniform vec3 foot;
      uniform vec4 beetles[${capacity}];
      varying vec3 at;
      varying vec2 screen;
      float softShadow(){
        vec2 uv=(castMatrix*vec4(at.x,0.,at.z,1.)).xy*.5+.5;
        if(max(abs(uv.x-.5),abs(uv.y-.5))>.495)return 0.;
        float sum=0.;
        for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
          vec2 d=vec2(float(i),float(j));
          sum+=texture2D(shade,uv+d*.007).a*exp(-dot(d,d)*.45);
        }
        return sum*.148;
      }
      vec3 centre(vec3 floorTint){
        float age=pool.z;
        if(age<=0.||age>=73.)return floorTint;
        vec2 p=(at.xz-pool.xy)/pool.w;
        float a=atan(p.y,p.x),r=length(p);
        float flow=.11*sin(a*7.+.4)+.074*cos(a*13.+.25)+.027*sin(a*32.);
        float radius=(2.41+flow+.13*sin(a*4.+.38))*smoothstep(0.,14.,age)+.27*smoothstep(15.,52.,age);
        float cover=(1.-smoothstep(-.16,.08,r-radius))*(1.-smoothstep(47.,73.,age));
        float wave=sin(6.*r-.09*age+flow*3.);
        vec3 hue=mix(vec3(.93,.395,.048),vec3(1.04,.58,.126),.46+.17*wave+.28*cos(4.*p.x+2.*p.y));
        return mix(floorTint,hue,cover*.97);
      }
      void main(){
        vec3 tint=mix(vec3(.84,.856,.885),vec3(.655,.696,.753),screen.y*.5+.5);
        tint+=.045*(1.-min(1.,dot(screen,screen)));
        // Sparse registration marks make motion readable on the white cyclorama.
        if(meadow){
          tint=tint*.64+vec3(.222,.222,.22);
          vec4 base=meadowRoots[settledColor];
          float crest=0.;
          if(frontCount>0){
            MeadowSample paint=meadowAt(at.xz);
            base=paint.root;
            crest=paint.crest;
          }
          tint=mix(base.rgb*(.89+.17*tint.g),tint,base.a)*(1.+.19*crest);
        }else{
          vec2 p=at.xz;
          vec2 cell=abs(mod(p+1.,2.)-1.);
          float w=fwidth(p.x)*.72;
          float crosshair=(1.-smoothstep(.003,.004+w,min(cell.x,cell.y)))*(1.-smoothstep(.038,.04+w,max(cell.x,cell.y)));
          tint-=.13*crosshair*(1.-smoothstep(.45,1.2,length(screen)));
          tint-=.047*(1.-smoothstep(.002,.003+w,length(abs(fract(p)-.5))));
        }
        tint=centre(tint);
        vec2 rel=(at.xz-foot.xz)/vec2(.36,.26);
        tint*=1.-softShadow()*vec3(.296,.307,.292);
        tint*=1.-.29*exp(-dot(rel,rel));
        tint*=1.-.238*castAt(at);
        for(int i=0;i<${capacity};i++){
          if(beetles[i].z<=0.)continue;
          vec2 d=(at.xz-beetles[i].xy)/beetles[i].w;
          tint*=1.-.342*beetles[i].z*exp(-24.*dot(d,d));
        }
        gl_FragColor=vec4(tint+glowAt(at.xz),1.);
        #include <colorspace_fragment>
      }`
  })
  const floor=new T.Mesh(new T.PlaneGeometry(200,200).rotateX(-Math.PI/2),material)
  // Draw the opaque floor after the blades so depth rejects hidden shading.
  material.depthFunc=T.LessDepth
  floor.renderOrder=-86
  floor.position.y=-.004
  scene.add(floor)
  // Honey draws at 0, then guardian shells at 1 and 2. Mark their
  // silhouettes separately, so only a truly hidden part of the running
  // pose reads through. No copy of the rig or screen-sized texture.
  const player=[]
  hero.traverse(o=>{
    if(!o.isMesh||o.layers.mask!==1)return
    const mat=o.material
    mat.stencilRef=mat.stencilWriteMask=1
    mat.stencilZPass=T.ReplaceStencilOp
    player.push(mat)
  })
  const silhouette=new T.Mesh(floor.geometry,new T.MeshBasicMaterial({
    color:0xffe693,opacity:.62,transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
    stencilWrite:true,stencilRef:3,stencilFunc:T.EqualStencilFunc,stencilWriteMask:0,
  }))
  silhouette.name='Honey / behind a guardian'
  silhouette.scale.setScalar(.027)
  silhouette.renderOrder=4
  scene.add(silhouette)
  const light=new T.Vector3(3.2,7,3.7)
  function draw(camera,rehearsal=false){
    floor.position.x=hero.position.x
    floor.position.z=hero.position.z
    const overlap=lead.boss||rehearsal
    silhouette.visible=overlap
    silhouette.position.copy(hero.position).y=.96
    for(const mat of player)mat.stencilWrite=overlap
    sun.position.copy(hero.position).add(light)
    sun.lookAt(hero.position)
    sun.updateMatrixWorld()
    project.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)
    cast?.()
    renderer.setRenderTarget(shadow)
    renderer.render(actor,sun)
    renderer.setRenderTarget(null)
    renderer.render(scene,camera)
  }
  return {draw,connect,uniforms:material.uniforms}
}
