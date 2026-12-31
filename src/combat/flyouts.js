import {MathUtils} from 'three'

const {clamp,smoothstep:ramp}=MathUtils
const ease=t=>1-(1-t)**3

// The youngest number belongs to the contact. Move earlier numbers into
// the nearest free space above it, or sideways if there is little headroom.
// Reserve the size after the opening bounce, so neighbouring hits don't
// chase a growing number. Retain the chosen direction through the fade.
function clearSpace(labels,index,label,limit,x0,y0,w,helmet){
  const pad=label.radius+4
  // Let a new number clear Honey without making one in its fade
  // follow her when she runs under it.
  const end=labels.length+(label.last-label.birth<.492?1:0)
  for(let p=0;p<2;p++){
    for(let j=index+1;j<end;j++){
      const front=labels[j]??helmet
      if(front.alpha<.16)continue
      const dx=label.aimX-front.aimX,dy=label.aimY-front.aimY
      const room=label.radius+front.radius+3-Math.abs(dx)
      if(room<=0)continue
      const bottom=front.aimY+front.lower+label.upper+3
      const top=front.aimY-front.upper-label.lower-3
      if(label.aimY>=bottom||label.aimY<=top)continue
      const side=label.push||((Math.abs(dx)>2)?Math.sign(dx):label.side)
      const edge=label.aimX+side*room
      const roomAbove=top>=limit&&top>=y0-118
      const slide=edge>=pad&&edge<=w-pad&&Math.abs(edge-x0)<Math.min(w*.18,139)
      if(roomAbove&&(!slide||room>1.18*(label.aimY-top)||front.owner===label.owner||front===helmet)){
        label.aimY=top
      }else if(slide){
        label.push=side
        label.aimX=edge
      }else if(dy>=0&&bottom-y0<22)label.aimY=bottom
    }
  }
}

export function placeNumber(labels,index,x,y,w,h,time,reduced,helmet){
  const l=labels[index]
  const t=time-l.birth,f=t/l.life
  const zoom=clamp(Math.min(w/638,h/735),clamp(h/595,.62,.72),1.16)
  const up=reduced?70:41+ease(Math.min(1,f*2.6))*46+31*f-35*ramp(f,.55,1)
  const large=l.crit
  const kick=reduced?1:.49+.86*ease(Math.min(1,t/.088))-.385*ramp(t,.088,.216)+.035*ramp(t,.216,.29)
  const scale=zoom*(1-.22*ramp(f,.7,1))
  l.scale=scale*kick
  l.alpha=1-ramp(f,.62,1)
  const footprint=scale*Math.max(1,1.15-.15*ramp(t,.11,.2))
  l.radius=(l.width*.5+4)*footprint
  l.lower=(.43*l.size+3)*footprint
  l.upper=l.lower+(large?12*footprint:0)
  const pad=l.radius+4
  const x0=clamp(x+l.drift*ease(f)*zoom,pad,w-pad)
  const limit=(l.guardian?(w<520?90:h<=540?49:64):5)+l.upper
  const y0=Math.max(limit,y-up*zoom)
  l.aimX=clamp(x0+l.dx,pad,w-pad)
  l.aimY=Math.max(limit,y0+l.dy)
  clearSpace(labels,index,l,limit,x0,y0,w,helmet)
  const dt=time-l.last
  const ax=l.aimX-x0-l.dx,ay=l.aimY-y0-l.dy
  const shift=Math.hypot(ax,ay)
  const limitStep=21*zoom*60*dt
  let follow=reduced?1:.86
  if(!reduced&&t>1e-5)follow=Math.min(1-Math.exp(-35*dt),limitStep/(shift+.001))
  l.dx+=ax*follow
  l.dy+=ay*follow
  l.last=time
  l.x=clamp(x0+l.dx,pad,w-pad)
  l.y=Math.max(limit,y0+l.dy)
}
