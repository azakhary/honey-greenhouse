import {Color,Vector4} from 'three'
import {elevation} from '../camera.js'

// Artist-selected sRGB values. Convert once for the linear shaders.
const colors=[
  {name:'Silver',root:'#d8dbdf',tip:'#f5f7f9'},
  {name:'Meadow',root:'#679b27',tip:'#c0ea2a',flowers:['#8453f4','#ff6194','#ffde56']},
  {name:'Blue',root:'#0368b5',tip:'#2fa5ee',flowers:['#ffbd42','#ff91ac','#fff1bc']},
  {name:'Poppy',root:'#8c0d24',tip:'#fd4130',flowers:['#ffc995','#fff3d8','#731b44']}
]
const slots=4
const tone=(value,flag)=>new Vector4(...new Color(value).toArray(),flag?1:0)
export function createMeadowColors(hero,run){
  const fronts=Array.from({length:slots},()=>new Vector4())
  const flowers=channel=>colors.slice(1).map(c=>new Color(c.flowers[channel]))
  const uniforms={
    meadowRoots:{value:colors.map(c=>tone(c.root,c.name==='Silver'))},
    meadowTips:{value:colors.map(c=>tone(c.tip,c.name==='Meadow'))},
    petalsA:{value:flowers(0)},petalsB:{value:flowers(1)},pollen:{value:flowers(2)},
    settledColor:{value:0},colorFronts:{value:fronts},frontCount:{value:0}
  }
  const period=5
  let selected=0,clock=0,nextCycle=period
  const waves=[]
  // The first hunt stays silver. Practice has no level progression.
  const unlocked=()=>!run||run.practice||run.level>1
  function cycle(){
    if(unlocked())wave((selected+1)%colors.length,hero)
  }
  function wave(color,origin){
    nextCycle=clock+period
    selected=color
    // At saturation keep the latest selection in one waiting slot. Never
    // interrupt an onscreen wave or replay a long backlog after a click burst.
    if(waves.length>slots)waves.pop()
    const last=waves.at(-1)
    waves.push({x:origin.x,z:origin.z,color:selected,start:last?Math.max(clock,last.start+.14):clock})
  }
  function update(camera,time,enabled,fx,guardian,down=false){
    clock=time
    if(!enabled||!unlocked())nextCycle=time+period
    // Existing waves clear the scene normally. No new automatic wave
    // should flash across the monochrome field during the fall or rise.
    else if(down)nextCycle=Math.max(nextCycle,time+.77)
    else if(fx.bell.impact||fx.bloom.impact){
      if(fx.bell.impact)wave(2,fx.bell.origin)
      if(fx.bloom.impact)wave(1,fx.bloom.origin)
    }else if(guardian&&time>=guardian.deadAt&&time-guardian.deadAt<.62){
      // Let a guardian finish falling before the next automatic front.
      // Cast-driven impacts keep their own exact beats.
      nextCycle=Math.max(nextCycle,guardian.deadAt+.62)
    }else if(time>=nextCycle){
      const scheduled=nextCycle
      cycle()
      nextCycle=scheduled+period
    }
    if(!waves.length)return
    // Keep a margin for a camera pullback during a cast. The front accelerates
    // past the running speed so it catches the camera even during a sprint.
    const edge=Math.hypot(camera.right,camera.top/Math.sin(elevation))+4
    let n=0
    while(n<waves.length&&n<slots){
      const w=waves[n]
      const age=time-w.start
      if(age<0)break
      const r=age*(6.3+2.6*age)
      if(n===0&&r>edge+Math.hypot(hero.x-w.x,hero.z-w.z)){
        uniforms.settledColor.value=w.color
        waves.shift()
        continue
      }
      fronts[n++].set(w.x,w.z,r,w.color)
    }
    if(waves.length>slots)waves[slots].start=Math.max(time,waves[slots].start)
    uniforms.frontCount.value=n
  }
  return {uniforms,cycle,update}
}

// Shared by the floor and the blades, so a flattened patch changes colour on
// the same wave as the standing meadow. No overlay, texture bake or new pass.
export const meadowShader=`
  uniform vec4 spellLamp;
  uniform vec3 spellColor;
  vec3 glowAt(vec2 point){
    if(spellLamp.w<=0.)return vec3(0.);
    vec2 d=point-spellLamp.xy;
    float lit=max(0.,1.-dot(d,d)*spellLamp.z);
    return .44*spellColor*lit*lit*spellLamp.w;
  }
  uniform vec4 meadowRoots[${colors.length}], meadowTips[${colors.length}];
  uniform vec4 colorFronts[${slots}];
  uniform int settledColor,frontCount;
  struct MeadowSample { vec4 root,tip,weights; vec2 push; float crest; };
  MeadowSample meadowAt(vec2 at){
    MeadowSample s=MeadowSample(meadowRoots[settledColor],meadowTips[settledColor],mat4(1.)[settledColor],vec2(0.),0.);
    for(int i=0;i<frontCount;i++){
      vec4 wave=colorFronts[i];
      vec2 ray=at-wave.xy;
      float d=length(ray), x=wave.z-d;
      if(x<-.8)continue;
      int color=int(wave.w);
      if(x>2.4){
        s.root=meadowRoots[color];
        s.tip=meadowTips[color];
        s.weights=mat4(1.)[color];
        continue;
      }
      // A shallow irregularity breaks up the reflection along the curved edge.
      x+=.07*sin(3.1*ray.x+1.87*ray.y)+.046*sin(4.1*ray.y-2.4*ray.x);
      float amount=smoothstep(-.36,.56,x);
      s.root=mix(s.root,meadowRoots[color],amount);
      s.tip=mix(s.tip,meadowTips[color],amount);
      s.weights=mix(s.weights,mat4(1.)[color],amount);
      float rise=smoothstep(0.,.59,wave.z);
      float comb=1.-smoothstep(.06,.68,abs(x));
      float rebound=1.-smoothstep(.0,.78,abs(x-.98));
      float echo=1.-smoothstep(.0,.54,abs(x-1.77));
      s.push+=ray/max(.17,d)*rise*(1.53*comb-.55*rebound+.13*echo);
      s.crest+=rise*(.35*comb+.72*(1.-smoothstep(.02,.28,abs(x-.18)))+.17*echo-.23*rebound);
    }
    return s;
  }
`
