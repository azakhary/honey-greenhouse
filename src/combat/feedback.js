import {placeNumber} from './flyouts.js'
import {createWarnings} from './warnings.js'
import {MathUtils,Vector3} from 'three'

const point=new Vector3()
const ramp=MathUtils.smoothstep
const tau=Math.PI*2
const ease=t=>1-(1-t)**3

export function createFeedback(hud,camera,scene,visor){
  const warnings=createWarnings(scene,camera)
  const layer=document.createElement('canvas')
  layer.setAttribute('aria-hidden','true')
  layer.className='combat-feedback'
  hud.prepend(layer)
  const ctx=layer.getContext('2d')
  const labels=[]
  const helmet={alpha:1}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  let w,h,ratio,dirty=false
  function project(pos,y){
    point.copy(pos)
    point.y=y
    point.project(camera)
    point.set((point.x+1)*w*.5,(1-point.y)*h*.5,0)
    return point
  }

  function hit(b,damage,crit,time){
    b.parity*=-1
    const side=b.parity
    const power=ramp(damage,60,1000)
    const text=String(damage),size=20+power*19+(crit?9:0)
    const font='1000 '+size+'px "Arial Black", Helvetica, Arial, sans-serif'
    ctx.font=font
    const width=ctx.measureText(text).width
    labels.push({owner:b,dx:0,dy:0,last:time,birth:time,life:crit?1.16:.91,at:b.pos.clone(),
      height:b.type.height*(b.boss?.56:.67),guardian:b.boss,crit,text,size,side,width,font,
      drift:side*(15+Math.random()*15),spin:(Math.random()-.5)*.14,
      sparks:b.hp<=0?13:crit?9:5})
  }

  function health(b,time){
    if(!b.active||!b.root.visible||!b.boss&&(b.hp<=0||b.hp===b.maxHp))return
    const {x,y}=project(b.pos,b.type.height+.06+.27*b.state.open+b.lift)
    const reveal=ramp(time-b.born,b.boss?.29:0,b.boss?.74:.29)
    const hide=b.boss?ramp(time-b.deadAt,.073,.362):0
    if(!reveal||hide===1)return
    let width=Math.round(MathUtils.clamp(h/camera.top*.15,32,52)),cx=x,top=Math.round(y)
    ctx.globalAlpha=b.opacity*reveal*(1-hide)
    if(b.boss){
      // Keep the guardian's name above the moving fan and wings. Narrow
      // screens have room under the sound controls, beside Honey's vitals.
      const compact=w<=600||h<=540
      const inset=compact?14:26
      const pocket=w<520
      const space=pocket?Math.min(158,w-207):w-(compact?362:464)
      width=Math.floor(Math.min(pocket?154:260,space,w*.43)*(.7+.3*reveal))
      cx=Math.round(pocket?w-inset-space/2:w*.5)
      top=Math.round((pocket?83:compact?40:56)+6*(1-reveal)-5*hide)
      ctx.save()
      ctx.font='900 '+(compact?'11':'12')+'px Arial'
      ctx.textAlign='center'
      ctx.letterSpacing='1px'
      ctx.lineJoin='round'
      ctx.lineWidth=3
      ctx.strokeStyle='#231623'
      ctx.fillStyle=time<b.exposedUntil&&b.swing?.resolved!==false?'#ffe63a':'#fffbe5'
      const name=b.kind.toUpperCase()
      ctx.strokeText(name,cx,top-7)
      ctx.fillText(name,cx,top-7)
      ctx.restore()
    }
    const left=Math.round(cx-width*.5)
    ctx.fillStyle='#231d19eb'
    ctx.beginPath()
    ctx.roundRect(left-1,top-1,width+2,5,2.5)
    ctx.fill()
    ctx.lineWidth=1
    ctx.strokeStyle='#fffdf4eb'
    ctx.stroke()
    const hp=b.hp/b.maxHp
    const trail=MathUtils.lerp(b.prevHp/b.maxHp,hp,ramp(time-b.hurt,.09,.53))
    ctx.fillStyle='#fff3c9'
    ctx.fillRect(left,top,width*trail,3)
    ctx.fillStyle=b.boss&&time<b.exposedUntil&&b.swing?.resolved!==false?'#fff381':hp<.26?'#ff6443':'#ffb42b'
    ctx.fillRect(left,top,width*hp,3)
    ctx.globalAlpha=1
  }

  function sparks(label,x,y,t){
    if(t>=.33||reduced)return
    const p=t/.33
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(label.spin*15)
    ctx.globalAlpha=1-ramp(p,.35,1)
    for(let j=0;j<label.sparks;j++){
      ctx.rotate(tau/label.sparks)
      const r=3+ease(p)*(23+10*Math.cos(j*12.31))
      const len=(label.crit?24:16)*(1-p)
      ctx.fillStyle=j%2?'#fffceb':'#ffaf16'
      ctx.strokeStyle='#a44b0a69'
      ctx.lineWidth=.8
      ctx.beginPath()
      ctx.moveTo(r,0);ctx.lineTo(r+len*.4,1.8);ctx.lineTo(r+len,0);ctx.lineTo(r+len*.4,-1.8)
      ctx.closePath()
      ctx.fill();ctx.stroke()
    }
    ctx.restore()
  }
  function fly(label,time){
    const f=(time-label.birth)/label.life
    ctx.save()
    ctx.translate(label.x,label.y)
    ctx.scale(label.scale,label.scale)
    ctx.rotate(label.spin*(1-f))
    ctx.transform(1,0,-.14,1,0,0)
    ctx.globalAlpha=label.alpha
    ctx.font=label.font
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.lineJoin='round'
    ctx.letterSpacing='-1px'
    const dark=label.crit?'#602608':'#201e21'
    ctx.strokeStyle=dark
    ctx.lineWidth=label.crit?5.6:4.2
    ctx.strokeText(label.text,0,1.6)
    ctx.strokeText(label.text,0,0)
    let fill='#fffdf9'
    if(label.crit){
      fill=ctx.createLinearGradient(0,-label.size*.4,0,label.size*.4)
      fill.addColorStop(0,'#fffcd3')
      fill.addColorStop(.47,'#ffe054')
      fill.addColorStop(.51,'#ffb120')
      fill.addColorStop(1,'#ff6d0a')
      const edge=-label.width*.5
      ctx.save()
      ctx.translate(edge-2,-label.size*.55)
      ctx.font='900 10px Arial'
      ctx.textAlign='left'
      ctx.letterSpacing='1px'
      ctx.lineWidth=3
      ctx.strokeText('CRIT',0,0)
      ctx.fillStyle='#fff3a8'
      ctx.fillText('CRIT',0,0)
      ctx.restore()
    }
    ctx.fillStyle=fill
    ctx.fillText(label.text,0,0)
    ctx.restore()
  }

  function draw(bugs,time){
    warnings.update(bugs,time)
    const shown=labels.length||bugs.some(b=>b.boss?b.active&&time-b.deadAt<.37:b.hp>0&&b.hp<b.maxHp)
    if(!shown&&!dirty)return
    if(w!==innerWidth||h!==innerHeight||ratio!==Math.min(2,devicePixelRatio)){
      w=innerWidth;h=innerHeight;ratio=Math.min(2,devicePixelRatio)
      layer.width=Math.ceil(w*ratio);layer.height=Math.ceil(h*ratio)
      ctx.setTransform(ratio,0,0,ratio,0,0)
    }
    ctx.clearRect(0,0,w,h)
    dirty=!!shown
    for(const b of bugs)health(b,time)
    if(labels.length){
      const {x,y}=project(visor,visor.y)
      helmet.aimX=x;helmet.aimY=y
      helmet.upper=helmet.lower=helmet.radius=.31*h/(2*camera.top)
    }
    for(let i=labels.length-1;i>=0;i--){
      const label=labels[i]
      if(time>=label.birth+label.life)labels.splice(i,1)
      else{
        const {x,y}=project(label.at,label.height)
        sparks(label,x,y,time-label.birth)
        placeNumber(labels,i,x,y,w,h,time,reduced,helmet)
      }
    }
    for(const label of labels)fly(label,time)
  }
  return {hit,draw,warm:warnings.warm,clear(){warnings.clear();labels.length=0;ctx.clearRect(0,0,w||0,h||0)}}
}
