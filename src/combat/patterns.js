// The red preview and the contact test share the same frozen ground footprint.
// The last section of each pattern leaves the core vulnerable.
import {MathUtils} from 'three'
import {sampleAction} from './performance.js'
const {clamp,smoothstep:ease}=MathUtils
const pi=Math.PI
const tau=2*pi
export const flightTime=.47

// Settle the attacker just inside its reach. The longer ground patterns can
// threaten a retreating player, but a close-range follow-up has to chase.
const fanCut=3.67, closeRing=2.51
const stepIn={
  carillon:[3.54,3.54,4.75],
  camellia:[fanCut-1.02,fanCut-1.02,4.5],
  vesper:[3.32,closeRing-.12,2.78,4.64],
}
export function strikingDistance(b){
  const ranges=stepIn[b.kind]
  return ranges?ranges[b.sequence%ranges.length]:b.type.range+.58
}
export function stanceDistance(b){
  if(b.kind==='carillon')return b.sequence%3===2?3.13:2.46
  if(b.kind==='vesper'&&b.sequence%4===1)return closeRing-.48
  return b.type.range
}

function packLead(b){
  switch(b.kind){
    case 'beetle':return .84-.045*(b.level-1)
    case 'needle':return .81
    case 'fizzy':return 1.27
    case 'shear':return b.sequence%2?.49:.82
  }
}

// Leave enough room to see a raised blade or a lance drawing back. Wait
// for an opening before planting, never stretch an announced attack.
export function hasOpening(b,bugs,time){
  if(b.boss)return true
  const contact=time+packLead(b)
  let crossing=0
  for(const other of bugs){
    if(other===b||!other.hp)continue
    // Shear plants once for its paired cuts. Leave a short pocket for the
    // reverse blade. Yield it immediately if the first strike was stunned.
    if(other.kind==='shear'&&other.sequence%2&&other.stunnedUntil<=time){
      const reverse=other.next+.16
      if(time>=reverse-.46&&time<reverse+.04&&contact>=reverse-.06)return false
    }
    const a=other.swing
    if(!a||a.resolved)continue
    if(time-a.start<(b.kind===other.kind?.46:.165))return false
    if(Math.abs(a.end-contact)<.145)return false
    if(++crossing===2)return false
  }
  return true
}

export function windup(b,hero,time,cycle){
  const s=b.state
  const kind=b.kind
  const rage=b.boss&&b.hp<b.maxHp*.5
  const dx=hero.x-b.pos.x,dz=hero.z-b.pos.z
  const yaw=Math.atan2(dx,dz)
  const gap=Math.hypot(dx,dz)
  const aim=gap>0?yaw:b.root.rotation.y
  let lead=packLead(b)
  const angle=b.sequence++
  let power=1,delay=2.55,radius=.72,inner=0,width=0,span=tau,length=0
  let x=hero.x,z=hero.z,heading=aim
  let lunge=0,slow=false,release=.16,recover=.48
  s.combo=angle%3
  if(kind==='beetle'){
    lunge=Math.min(gap*.52,.61)
    delay=2.65-.12*b.level
  }else if(kind==='needle'){
    delay=2.15;power=1.13
    x=b.pos.x;z=b.pos.z;width=.38;length=Math.min(5,gap+1.15)
    lunge=length
    release=.20;recover=.58
  }else if(kind==='fizzy'){
    delay=3.2;power=.85;radius=1.02;slow=true
    release=.23;recover=.52
  }else if(kind==='shear'){
    delay=angle%2?2.55:.22
    x=b.pos.x;z=b.pos.z;span=pi*.72;radius=2.03
    s.combo=angle%2
    power=s.combo?1.3:.83
    lunge=clamp(gap-1.12,0,.66)
    release=s.combo?.162:.202;recover=s.combo?.54:.36
  }else if(kind==='carillon'){
    // Two alternating bells at the last seen position, then a hollow ring.
    lead=[1.23,.86,1.16][s.combo]
    delay=[.22,1.194,2.32][s.combo]
    power=1.83;radius=1.46
    // Let the weight travel the whole downswing. The two-toned outside
    // hook is shorter than lifting both bells overhead. Damage still lands
    // on the exact end of the advertised warning.
    release=[.302,.268,.346][s.combo];recover=s.combo===2?.80:.36
    if(s.combo!==2)lunge=Math.max(0,gap-2.02)
    if(s.combo===2){x=b.pos.x;z=b.pos.z;inner=1.88;radius=5.2}
  }else if(kind==='camellia'){
    // Cross, reverse, then leave a safe wedge in the rotating fan.
    x=b.pos.x;z=b.pos.z
    lead=[.96,.69,1.32][s.combo]
    delay=s.combo===2?2.04:.16
    radius=s.combo===2?5.5:fanCut
    span=s.combo===2?pi*1.53:pi*.77
    heading+=s.combo===2?pi*.7:s.combo===1?-.38:.38
    power=1.32
    release=[.231,.193,.319][s.combo];recover=s.combo===2?.77:.36
  }else if(kind==='vesper'){
    // Alternate inside and outside, then drive a line across the retreat.
    const i=angle%4
    x=b.pos.x;z=b.pos.z
    lead=[1.07,.84,.71,1.09][i]
    power=1.42;delay=i===3?2.35:.19
    if(i===0){inner=1.94;radius=6.2}
    if(i===1)radius=closeRing
    if(i===2){width=.86;length=6.8}
    if(i===3){radius=5.88;span=pi*1.58;heading+=pi*.69}
    s.combo=i
    release=[.241,.205,.174,.307][i];recover=i===3?.84:.36
  }
  if(b.boss){
    lead*=Math.max(.77,(rage?.89:1)-.035*cycle)
    const finisher=s.combo===(kind==='vesper'?3:2)
    if(finisher){
      b.restAt=time+lead
      b.exposedUntil=b.restAt+delay
    }
  }
  Object.assign(s,{reach:gap,lead,release,recover,lunge:0})
  b.cancelled=null
  b.velocity.set(0,0,0)
  b.swing={x,z,aim,heading,radius,inner,width,length,span,start:time,end:time+lead,
    lunge,travel:0,previous:time,speed:0,power,slow,released:false,resolved:false}
  b.next=time+lead+delay
}
export function contains(a,p){
  const dx=p.x-a.x,dz=p.z-a.z
  const lateral=dx*Math.cos(a.heading)-dz*Math.sin(a.heading)
  const forward=dx*Math.sin(a.heading)+dz*Math.cos(a.heading)
  if(a.width)return Math.abs(lateral)<=a.width&&forward>=0&&forward<=a.length
  const dist=Math.hypot(dx,dz)
  return dist<=a.radius&&dist>=a.inner&&Math.abs(Math.atan2(lateral,forward))<=a.span*.5
}

// The damage footprint stays put. Feet, fist and lance close the actual gap.
// The hornet's lance tip is 78 cm ahead of its root at full extension. Use two
// Hermite arcs with equal speed at contact, then coast out of the lane.
function stride(kind,a,s,age){
  if(kind==='shear')return a.lunge*s.attack
  if(kind==='carillon')return a.lunge*ease(age,-s.lead+.04,-.22)
  if(kind==='needle'){
    const reach=Math.max(0,s.reach-.78)
    const tail=.14
    const speed=Math.min(2.6*reach/s.release,2.6*(a.lunge-reach)/tail,19)
    if(age<0){
      const u=clamp(age/s.release+1,0,1)
      return reach*u*u*(3-2*u)+speed*s.release*u*u*(u-1)
    }
    const u=clamp(age/tail,0,1)
    return reach+(a.lunge-reach)*u*u*(3-2*u)+speed*tail*u*(1-u)*(1-u)
  }
  return a.lunge*ease(age,-s.release,0)
}

export function attack(b,hero,run,time,audio){
  const s=b.state,a=b.swing
  if(!a)return false
  const age=time-a.end
  sampleAction(s,age)
  if(a.lunge){
    const travel=stride(b.kind,a,s,age)
    if(time>a.previous)a.speed=(travel-a.travel)/(time-a.previous)
    a.previous=time
    b.pos.x+=Math.sin(a.aim)*(travel-a.travel)
    b.pos.z+=Math.cos(a.aim)*(travel-a.travel)
    s.lunge=a.travel=travel
  }
  if(!a.released&&age>=-(a.slow?flightTime:s.release)){
    a.released=true
    audio.enemy(b,'release')
  }
  if(!a.resolved&&age>=0){
    a.resolved=true
    b.contactAt=a.end
    s.previous=s.combo
    // Brace through the first breath after a guardian's finisher. Its
    // hands settle and the player can close the gap on a stationary target.
    if(b.boss&&a.end===b.restAt)b.wait=a.end+1.15
    audio.enemy(b,'impact')
    const from=Math.atan2(b.pos.x-hero.x,b.pos.z-hero.z)
    if(contains(a,hero)&&run.hurt(Math.round(b.damage*a.power),time,from)){
      if(a.slow)run.slowUntil=time+1.5
      audio.hurt()
    }
  }
  if(age<Math.max(.38,s.recover))return true
  b.swing=null
  s.lunge=0
  s.action=false
  s.impactAge=10
  return false
}
