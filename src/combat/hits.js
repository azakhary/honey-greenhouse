// Local metres and seconds from the authored NixieFX timelines. Resolve
// against the swept area, including a frame that steps across a contact.
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
const smooth=t=>t*t*(3-2*t)
const roll=(lo,hi)=>lo+Math.floor(Math.random()*(hi-lo+1))

function castSpace(skill,point){
  const dx=point.x-skill.origin.x,dz=point.z-skill.origin.z
  return [dx*skill.aim.x+dz*skill.aim.z+skill.reach,Math.abs(dx*skill.aim.z-dz*skill.aim.x)]
}

export function resolveHits(b,hero,fx,time,dt,hit){
  // Each impact can touch this beetle only once per cast. The second contact
  // belongs to the falling spray or the slam, independent of the opening hit.
  function contact(skill,key,from,to,inRange,lo,hi,push){
    const age=time-skill.at
    if(!inRange||age<from||age-dt>to||skill.at<b.born||b.hp<=0||b.last[key]===skill.at)return
    b.last[key]=skill.at
    const crit=Math.random()<.23
    const damage=Math.round(roll(lo,hi)*(crit?1.8:1))
    hit(b,damage,crit,push,skill)
  }
  const {bell,bloom,wheel,storm}=fx
  if(bell.active){
    const d=b.pos.distanceTo(bell.origin)
    contact(bell,'bell',.5,.59,d<1.55,370,520,.06)
    contact(bell,'ring',1.14+.09*d,1.45,d<2.52,130,210,.18)
  }
  if(bloom.active){
    const d=b.pos.distanceTo(bloom.origin)
    contact(bloom,'roots',bloom.land+.13,bloom.land+.38,d<1.4,180,270,.05)
    contact(bloom,'bloom',bloom.land+.84,bloom.land+1.03,d<2.38,350,505,.32)
  }
  if(wheel.active){
    const d=b.pos.distanceTo(wheel.origin)
    contact(wheel,'slice',.36,.6,d<3.3,330,490,.24)
    contact(wheel,'sun',.68,.83,d<3.15,90,155,.12)
  }
  if(storm.active){
    const d=b.pos.distanceTo(storm.origin)
    contact(storm,'quake',.9+.04*d,1.12,d<3.8,420,610,.31)
    contact(storm,'fire',1.32,1.55,d<3.66,165,235,.2)
  }
  const {sweep,strike,charge,claw}=fx
  const dist=b.pos.distanceTo(hero)-(b.boss?b.type.r*.78:0)
  const angular=Math.atan2(b.pos.x-hero.x,b.pos.z-hero.z)-sweep.yaw
  const phase=((128-angular*180/Math.PI)%360+360)%360
  const cross=.04+.26*(1-Math.pow(1-Math.min(1,phase/325),1/1.75))
  contact(sweep,'edge',cross,.41,dist<2.24,215,338,.23)

  const [forward,side]=castSpace(strike,b.pos)
  const jet=forward>-.17&&forward<4.4&&side<.75+.39*Math.sin(Math.PI*forward/4.4)
  contact(strike,'jet',strike.delay+.055*forward,.49,jet,245,375,.19)
  contact(strike,'sheet',.49,.64,jet,85,147,.08)

  const radial=b.pos.distanceTo(charge.origin)
  contact(charge,'crown',charge.delay+.063*radial,.68,radial<4.32,305,485,.31)
  contact(charge,'spray',.82,1.02,radial<4.14,110,182,.09)

  const [along,across]=castSpace(claw,b.pos)
  const reach=8.625*claw.scale
  const progress=age=>claw.reach+reach*smooth(clamp((age-.64)/.89,0,1))
  const age=time-claw.at
  const line=across<1.25&&along>-.12&&along<progress(age)+.62
    &&(age<.78||along>progress(age-dt)-1.35)
  contact(claw,'claw',.22,1.53,line,335,490,.29)
  contact(claw,'slam',89/60,1.72,Math.hypot(along-claw.reach-reach,across)<2.45,420,660,.42)
}
