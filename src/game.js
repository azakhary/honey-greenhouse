import {alignRespawn,openRun} from './combat/save.js'
import {createStatus} from './combat/status.js'
import {createEncounter} from './combat/encounter.js'
import {createMeadowColors} from './grass/colors.js'
import {createField} from './grass/index.js'
import * as T from 'three'
import {createHero} from './hero.js'
import {createView} from './camera.js'
import {createMarker} from './marker.js'
import {createAudio} from './audio.js'
import {createBar} from './bar.js'
import {createStudio} from './studio.js'
import {createSkills,skills} from './skills.js'
import {createControls} from './control.js'

const $=s=>document.querySelector(s)
const canvas=$('#game'),hud=$('#hud')
const progress=value=>$('.meter i').style.width=5+value*95+'%'

function tools(audio,grass,colors){
  const field=$('#grass')
  function showGrass(enabled){
    grass.setEnabled(enabled)
    field.setAttribute('aria-pressed',String(enabled))
    field.title=(enabled?'Hide grass':'Show grass')+' (G)'
  }
  field.onclick=()=>showGrass(!grass.enabled)
  showGrass(new URLSearchParams(location.search).get('grass')!=='0')
  const sound=$('#audio'),expand=$('#expand')
  sound.onclick=()=>{
    const muted=audio.toggle()
    const label=muted?'Unmute audio':'Mute audio'
    sound.classList.toggle('muted',muted)
    sound.setAttribute('aria-label',label)
    sound.title=label+' (M)'
  }
  expand.hidden=!document.fullscreenEnabled
  expand.onclick=()=>{
    audio.unlock();audio.mark()
    if(document.fullscreenElement)document.exitFullscreen()
    else document.documentElement.requestFullscreen().catch(()=>{expand.hidden=true})
  }
  document.addEventListener('fullscreenchange',()=>{
    const label=document.fullscreenElement?'Exit full screen':'Full screen'
    expand.title=label+' (F)'
    expand.setAttribute('aria-label',label)
  })
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
    if(e.code==='KeyC'){showGrass(true);colors.cycle()}
    if(e.code==='KeyG')field.click()
    if(e.code==='KeyM')sound.click()
    if(e.code==='KeyF'&&!expand.hidden)expand.click()
  })
}

async function run(){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,stencil:true,antialias:true,powerPreference:'low-power'})
  renderer.setClearColor(0,0)
  renderer.toneMapping=T.ACESFilmicToneMapping
  const scene=new T.Scene(),view=createView(renderer)
  const audio=createAudio(view.camera)
  const {run,save}=openRun(new URLSearchParams(location.search))
  const refresh=createStatus(hud,run)
  const [fx,hero]=await Promise.all([createSkills(scene,view.camera,k=>progress(.8*k),renderer),createHero()])
  const colors=createMeadowColors(hero.root.position,run)
  Object.assign(colors.uniforms,fx.uniforms)
  const {draw,connect,uniforms}=createStudio(renderer,scene,hero.root,fx.burst,colors.uniforms)
  const marker=createMarker(scene)
  const gl=renderer.getContext()
  const encounter=await createEncounter(scene,hud,view.camera,hero.root.position,fx,audio,uniforms.beetles.value,run,gl.getParameter(gl.SAMPLES),hero.helmet)
  connect(encounter.bugs)
  const bar=createBar(hud,skills,id=>controls.cast(id))
  const controls=createControls(canvas,view.camera,hero,fx,marker,audio,bar,encounter,run)
  const grass=await createField(scene,uniforms,fx,hero.root.position,marker.root,colors.uniforms)
  fx.link(hero,grass)
  tools(audio,grass,colors)
  if(matchMedia('(pointer: coarse)').matches)$('#hint span').textContent='Tap enemies · Drag to move'
  const hint=()=>$('#hint').classList.add('used')
  document.addEventListener('pointerdown',hint,{once:true})
  document.addEventListener('keydown',hint,{once:true})
  const frameCamera=dt=>view.update(hero.root.position,fx,time,dt,encounter.focus,
    run.down?time-run.deadAt:-1,hero.recovery)
  const resize=()=>{view.resize();frameCamera(0)}
  let time=0,previous=0
  window.addEventListener('resize',resize)
  controls.update(time,0)
  resize()
  encounter.start()
  refresh()
  bar.update(fx.remaining,run.unlocked)
  const paint=()=>draw(view.camera,true)
  $('#loader span').textContent='Preparing skills'
  progress(.88)
  await new Promise(requestAnimationFrame)
  marker.place(new T.Vector3(.7,0,0),0,true)
  marker.update(.19,false)
  const enabled=grass.enabled
  grass.setEnabled(true)
  grass.update(view.camera,canvas.height,time,0)
  encounter.warm(paint)
  fx.warm(paint)
  grass.setEnabled(enabled)
  marker.update(1,true);marker.update(2,true)
  paint()
  progress(1)
  const inspect=import.meta.env.DEV&&new URLSearchParams(location.search).has('inspect')
  if(inspect)window.playground={run,hero,fx,view,renderer,scene,marker,audio,grass,encounter,get time(){return time}}
  // Keep wind and idle animation alive at a lower cost. Re-enter the active
  // cadence on the very next refresh, including on high refresh rate displays.
  let nextFrame=0,activeUntil=0
  function wake(){
    nextFrame=0
    activeUntil=time+5
  }
  for(const event of ['pointerdown','pointerup','keydown','click','resize']){
    window.addEventListener(event,wake,{capture:true,passive:true})
  }
  document.addEventListener('visibilitychange',()=>{
    previous=0
    wake()
    if(!document.hidden)alignRespawn(run,time)
    audio.suspend(document.hidden)
  })
  let restoring=false
  canvas.addEventListener('webglcontextlost',()=>{
    restoring=true
    $('#loader span').textContent='Restoring graphics'
    $('#loader').hidden=false
  })
  canvas.addEventListener('webglcontextrestored',async()=>{
    try{
      await fx.restoreTextures()
      previous=0
      wake()
      restoring=false
      $('#loader').hidden=true
    }catch(error){
      console.error(error)
      $('#loader span').textContent='Graphics unavailable. Reload to retry.'
    }
  })
  wake()
  function frame(now){
    requestAnimationFrame(frame)
    if(restoring||document.hidden||now+.5<nextFrame)return
    const active=time<activeUntil||controls.moving||run.down||encounter.performing||run.started&&encounter.danger
    const interval=1000/(active?60:20)
    nextFrame=Math.max(nextFrame+interval,now+interval*.5)
    const dt=previous?Math.min(.08,(now-previous)*.001):0
    previous=now
    time+=dt
    if(run.revive(time))encounter.start()
    controls.update(time,dt)
    frameCamera(dt)
    fx.update(time,hero.root.position)
    encounter.update(time,dt)
    if(run.down)hero.onGround(uniforms.beetles.value)
    audio.update(run,fx,time)
    colors.update(view.camera,time,grass.enabled,fx,encounter.focus,run.down)
    grass.update(view.camera,canvas.height,time,dt,encounter.bugs)
    save()
    refresh()
    bar.update(fx.remaining,run.unlocked)
    draw(view.camera)
  }
  if(run.down){
    alignRespawn(run)
    if(run.revive(0))encounter.start()
    controls.update(time,0)
    refresh()
    save()
  }
  hud.hidden=false
  $('#loader').hidden=true
  requestAnimationFrame(frame)
}
run().catch(error=>{
  console.error(error)
  $('#loader span').textContent=error.message
})
