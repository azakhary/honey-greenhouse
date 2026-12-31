import {MathUtils} from 'three'

const ramp=MathUtils.smoothstep

// The same footprint the player just dodged bends the field. Use a shallow
// comb in the direction of the blow. Only an actual foot or bell flattens
// the stems. The wave meets the originally aimed point at the strike beat.
function gustFront(gust,a,reach,t,reverse){
  const from=a.inner||.56
  const span=a.radius-from
  const peak=reverse?a.radius-reach:reach-from
  const moving=MathUtils.clamp(peak,.21,span*.74)+t*14.8
  if(moving<0||moving>span+.11)return
  const distance=reverse?a.radius-moving:from+moving
  const amplitude=.3*ramp(moving,-.26,.28)*(1-ramp(moving,span-.49,span+.1))
  const n=Math.ceil(a.span*distance/.74)
  for(let i=0;i<n;i++){
    const angle=a.heading+((i+.5)/n-.5)*a.span
    const x=Math.sin(angle),z=Math.cos(angle)
    const radius=distance+.077*Math.sin(5*angle+a.heading)
    const force=reverse?-2.75:2.75
    const weight=.83+.17*Math.sin(9*angle-moving*2.2)
    gust(a.x+x*radius,a.z+z*radius,1.08,amplitude*weight,x*force,z*force)
  }
}

export function creaturePressure(wake,bugs,time){
  const {gust}=wake
  for(const b of bugs){
    if(!b.active)continue
    const a=b.swing
    if(!a)continue
    const t=time-a.end
    if(t<-.165||t>.274)continue
    if(a.slow||b.kind==='carillon'&&!a.inner){
      if(t>=0)gust(a.x,a.z,(a.slow?1.29:1.78)*ramp(t,-.013,.132),.88*(1-ramp(t,.125,.265)))
    }else if(a.width){
      const x=Math.sin(a.aim),z=Math.cos(a.aim)
      const along=b.state.reach+t*19
      if(along>0&&along<a.length)
        gust(a.x+along*x,a.z+along*z,1.38*a.width+.4,.425,x*2,z*2)
    }else if(b.boss){
      gustFront(gust,a,b.state.reach,t,b.kind==='vesper'&&b.state.combo===1)
    }else if(b.kind==='shear'){
      const s=b.state.combo?-1:1
      const arc=a.heading+s*(1.14-2.28*ramp(t,-.102,.12))
      const x=Math.sin(arc),z=Math.cos(arc)
      gust(a.x+x*b.state.reach,a.z+z*b.state.reach,.79,
        .43*ramp(t,-.119,-.055)*(1-ramp(t,.068,.123)),-2*s*z,2*s*x)
    }
  }
}
