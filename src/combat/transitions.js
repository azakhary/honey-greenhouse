import {MathUtils,ReplaceStencilOp,CustomBlending,OneFactor,ZeroFactor} from 'three'

const ease=MathUtils.smoothstep
// Touchdown, starting height, airborne turn. The rig itself takes the
// impact and unfolds. Keep the root used for targeting on the floor.
const entry={
  carillon:[.422,1.54,-.19],
  camellia:[.534,1.06,1.31],
  vesper:[.84,.25,-.82],
  needle:[.37,.57,.41],
  shear:[.245,.31,-.36],
  beetle:[.216,.127,.21],
  fizzy:[.29,0,0],
}

export const arrivalHeight=kind=>entry[kind][1]

// A landing character can be picked once the shell is clearly established.
// Avoid targeting the dormant pool slot on the frame it is assigned.
export function targetable(b,time){
  return b.hp>0&&(b.born<0||time-b.born>=(b.boss?.21:.142))
}

// One coverage threshold across fill, ink and glass. Opaque parts retain
// their own depth ordering through a fade, without revealing the back faces
// of the shell or switching materials during play.
export function prepareTransitions(model,guardian=false,samples=0){
  const coverage={value:1}
  model.coverage=coverage
  for(const mesh of model.root.children){
    if(!mesh.isMesh)continue
    const mat=mesh.material
    // One bit records a guardian in front of Honey. Vesper's panes
    // also pass the depth test, so her stained glass counts here.
    if(guardian){
      mat.stencilWrite=true
      mat.stencilRef=mat.stencilWriteMask=2
      mat.stencilZPass=ReplaceStencilOp
    }
    mat.uniforms.presence=coverage
    let coverageTest=''
    if(mat.transparent){
      coverageTest='gl_FragColor.a*=presence;'
    }else{
      // Use individual samples of the existing MSAA surface. The same
      // coverage mask on every layer keeps the shell opaque while fading.
      // Preserve canvas alpha, as colour already contains the covered grass.
      if(samples>1){
        mat.alphaToCoverage=true
        mat.blending=CustomBlending
        mat.blendSrc=mat.blendDstAlpha=OneFactor
        mat.blendDst=mat.blendSrcAlpha=ZeroFactor
      }
      coverageTest=`if(presence<1.){
        float rank=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        ${samples>1?'gl_FragColor.a=clamp(presence+(rank-.5)/'+samples+'.0,0.,1.);':'if(rank>presence)discard;'}
      }`
    }
    mat.fragmentShader='uniform float presence;\n'+mat.fragmentShader.replace(/}\s*$/,coverageTest+'\n}')
  }
}

export function transition(b,age,fall){
  const [land,height,yaw]=entry[b.kind]
  const time=b.born<0?Infinity:Math.max(0,age)
  const u=Math.min(1,time/land)
  const end=ease(fall,b.boss?.906:.435,b.boss?1.29:.735)
  const depart=ease(fall,b.boss?.89:.41,b.boss?1.3:.75)
  const arrival=ease(time,0,b.boss?.205:.154)
  const flying=b.kind==='vesper'||b.kind==='needle'
  const lift=height*(1-(flying?ease(u,0,1):u*u))
  b.lift=lift
  b.opacity=arrival*(1-end)
  b.model.coverage.value=b.opacity
  b.model.root.position.y=lift
  b.model.root.rotation.y=yaw*(1-ease(u,-.17,1))
  b.root.visible=b.opacity>.001
  // A small loss of volume only after collapse. Preserve the scale and
  // the full contact pose while weight is transferring to the ground.
  const full=ease(time,0,land*.97)
  b.root.scale.setScalar(1-(b.boss?.072:.196)*(1-full)-(b.boss?.068:.134)*depart)
}
