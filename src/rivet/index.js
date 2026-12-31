import {Group,Vector3,Vector4} from 'three'
import {ThreeVfxRenderer} from 'nixie-fx/three'
import {loadEffects} from './vfx/library.ts'
import {makeDrive} from './vfx/skills/show.ts'
import {knock} from './vfx/skills/bell/index.ts'
import {toss} from './vfx/skills/toss/index.ts'
import {sunwheel} from './vfx/skills/sunwheel/index.ts'
import {storm} from './vfx/skills/storm/index.ts'
import {CONTACT} from './vfx/skills/bell/beats.ts'
import {beats as blossom,SPEED,SHORTEST} from './vfx/skills/toss/clock.ts'
import {beats as swing} from './vfx/skills/sunwheel/beats.ts'
import {beats as fire} from './vfx/skills/storm/clock.ts'
import {flatten} from '../grass/wake.ts'

export const rivetSkills=[
  {id:5,name:'Bell',cooldown:3.5,driver:knock},
  {id:6,name:'Bloom',cooldown:4,driver:toss},
  {id:7,name:'Sunwheel',cooldown:2.4,driver:sunwheel},
  {id:8,name:'Storm',cooldown:4.8,driver:storm}
]

const spot=()=>({x:0,y:0,z:0,yaw:0})
function place(out,p){
  out.x=p.x
  out.z=p.z
}

// Rivetland composites these translucent layers in linear HDR. Here the
// destination is already sRGB. Encode the covered light, retaining any
// purely additive light at zero alpha and keeping the edges premultiplied.
function studioOutput(material,{layer}){
  if(layer!=='effects'||!material.isShaderMaterial||material.fragmentShader.includes('colorspace_fragment'))return
  const body=material.fragmentShader.replace(/void\s+main\s*\(/,'void rivetMain(')
  if(body===material.fragmentShader)return
  material.fragmentShader=body+`
    void main(){
      rivetMain();
      float coverage=clamp(gl_FragColor.a,0.,1.);
      vec3 light=gl_FragColor.rgb;
      vec3 ink=clamp(light,vec3(0.),vec3(coverage));
      vec3 encoded=linearToOutputTexel(vec4(ink/max(.0001,coverage),1.)).rgb;
      gl_FragColor.rgb=encoded*coverage+(light-ink);
    }`
}

export async function createRivet(scene,camera){
  const world=new Group(),flares=new Group()
  const library=await loadEffects(import.meta.env.BASE_URL+'rivet/')
  // Let charcoal catch blue sky light against the meadow. The original
  // export on disk stays intact and can be re-imported from the editor.
  const ink=library.providers.materialGraphProvider('storm-ink')
  const daylight={inkDeep:[.008,.015,.048,1],inkPale:[.026,.058,.155,1],inkStreak:[.07,.155,.39,1]}
  for(const p of ink.params)if(Object.hasOwn(daylight,p.name))p.default=daylight[p.name]
  const runtime=new ThreeVfxRenderer({
    parent:flares,camera,prepareMaterial:studioOutput,...library.providers,captureDebugTransforms:false,
    layers:{effects:flares,world,foliage:world},
    globalUniforms:{
      sun:{value:new Vector3(3.2,7,3.7).normalize()},
      keyLight:{value:new Vector3(1.13,1.04,.92)},
      skyLight:{value:new Vector3(.56,.62,.75)},
      groundLight:{value:new Vector3(.49,.42,.34)}
    }
  })
  scene.add(world,flares)
  let hero,grass,rehearsing=false
  // Keep a single local pool of light in the existing meadow and floor passes.
  const lamp=new Vector4(0,0,0,0),color=new Vector3()
  const uniforms={spellLamp:{value:lamp},spellColor:{value:color}}
  const stage={
    world,flares,camera,screen:{dim:0,paper:0,flash:0},ground:()=>0,
    flatten(x,z,r){if(!rehearsing&&grass.enabled)flatten(x,z,r)},
    shine(x,y,z,r,rgb,power){
      const intensity=power*Math.max(0,1-y*y/(r*r))
      if(intensity<=lamp.w)return
      lamp.set(x,z,1/(r*r),intensity)
      color.fromArray(rgb)
    },
    effect:id=>makeDrive(library,runtime,id)
  }
  function joint(name,out){return !rehearsing&&hero.joint(name,out)}
  const slots=rivetSkills.map(spec=>{
    const cast={at:spot(),from:spot(),time:0,mine:false,seed:0,left:false,fade:1,joint}
    const part=spec.driver.make(stage)
    return {...spec,part,cast,at:-100,length:spec.driver.length,origin:new Vector3(),aim:new Vector3(),
      target:{x:0,y:0,z:0,height:.4,radius:.33},active:false,reach:0}
  })
  function begin(s,p,bug){
    const {cast,target,origin,id}=s
    s.active=true
    s.bug=bug
    s.born=bug?.born
    cast.time=0
    cast.seed=Math.random()
    // Honey looks along +Z, the original casts look along -Z.
    place(cast.from,p)
    place(cast.at,p)
    cast.from.yaw=cast.at.yaw=s.yaw+Math.PI
    if(id<=6){
      if(bug)origin.copy(bug.pos)
      else origin.addScaledVector(s.aim,2.1)
    }
    target.height=bug?Math.min(1.6,bug.type.height):.4
    target.radius=bug?.type.r??.33
    place(target,bug?.pos??origin)
    cast.target=id<=6||bug?target:undefined
    s.locked=false
    s.part.begin(cast)
  }
  function advance(s,t,p){
    const {id,cast,bug,origin,target,part}=s
    if(t>=s.length){
      part.end()
      s.active=false
      s.bug=null
      return
    }
    const previous=cast.time,dt=t-previous
    cast.time=t
    place(cast.at,p)
    if(bug&&bug.hp&&bug.born===s.born)place(target,bug.pos)
    else if(bug&&(id>6||(id===5&&s.locked)))cast.target=undefined
    if(!s.locked){
      if(id<=6){
        origin.copy(target)
        s.land=id===5?part.placementTimes.at(-1):.33+Math.max(SHORTEST,Math.hypot(origin.x-cast.from.x,origin.z-cast.from.z)/SPEED)
      }else{
        origin.copy(p)
        s.land=id===7?swing.swing:fire.blow
      }
      s.locked=t>=s.land
    }
    // Emit once even if a late frame steps across the contact.
    const impact=id===5?CONTACT:id===6?s.land+blossom.crown:Infinity
    s.impact=t>=impact&&previous<impact
    part.update(cast,dt)
  }
  function update(time,p,remaining){
    lamp.w=0
    for(const s of slots){
      s.impact=false
      const age=time-s.at
      remaining[s.id]=Math.max(0,s.cooldown-age)
      if(s.active)advance(s,age,p)
    }
  }
  function warm(draw){
    rehearsing=true
    const p=new Vector3()
    for(const s of slots){
      s.yaw=0
      s.aim.set(0,0,1)
      begin(s,p)
    }
    for(const t of [0,.34,.54,.76,.96,1.16,1.34,1.66,2.1]){
      lamp.w=0
      for(const s of slots)if(s.active)advance(s,t,p)
      draw()
    }
    for(const s of slots)if(s.active)advance(s,s.length,p)
    lamp.w=0
    rehearsing=false
  }
  return {slots,begin,update,warm,uniforms,link(actor,field){hero=actor;grass=field}}
}
