import {createRun,respawnSeconds,stages} from './run.js'
import {guardians} from './species.js'

const key='honey.glaze.greenhouse'
const version=1
const fields=['level','xp','hp','kills','clears','checkpoint','reviveAt']
const integer=(x,upper=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=0&&x<=upper

function readSave(text){
  const record=JSON.parse(text)
  const d=record?.data
  if(record?.version!==version||!integer(record.updatedAtMs)||!d)throw Error('Unsupported Honey save')
  const stage=stages[d.level-1]
  if(!stage||!integer(d.level,stages.length)||!integer(d.xp,stage.quota)||
    !integer(d.hp,stage.hp)||!integer(d.clears)||!integer(d.kills)||
    !Number.isFinite(d.checkpoint)||d.checkpoint<=0||d.checkpoint>1||
    !integer(d.reviveAt)||(!d.hp)!==!!d.reviveAt)throw Error('Invalid Honey save')
  return d
}

function restore(run,data){
  for(const field of fields)run[field]=data[field]
  run.down=!!run.reviveAt
  alignRespawn(run)
}

// Loading the models and preparing the renderer can use part or all of a
// saved recovery. Count that wall time only when opening or returning.
export function alignRespawn(run,time=0){
  if(!run.down)return
  const remaining=Math.min(respawnSeconds,Math.max(0,(run.reviveAt-Date.now())*.001))
  run.deadAt=time+remaining-respawnSeconds
}

export function openRun(params){
  const run=createRun(params.get('practice')==='1')
  const challenge=guardians.indexOf(params.get('boss'))
  if(challenge>=0&&!run.practice){
    run.level=4+challenge
    run.hp=run.stage.hp
    run.xp=run.stage.quota
  }
  if(run.practice||challenge>=0)return {run,save(){}}

  let stored=null,persist=true
  function warn(error){
    persist=false
    console.error('Honey progress could not be saved',error)
    const message=document.createElement('span')
    message.textContent='Saving paused'
    message.title=error.message
    message.className='save-error'
    document.querySelector('#hud').append(message)
  }
  try{
    stored=localStorage.getItem(key)
    if(stored!==null)restore(run,readSave(stored))
  }catch(error){warn(error)}

  // Compare primitives per frame. Synchronous storage work only occurs on
  // a meaningful change, and never from an older tab over a newer save.
  const previous={...run}
  function save(){
    if(!persist)return
    let changed=false
    for(const field of fields)if(run[field]!==previous[field]){changed=true;break}
    if(!changed)return
    try{
      if(localStorage.getItem(key)!==stored)throw Error('Another tab saved progress. Reload to use its save.')
      const data={}
      for(const field of fields)data[field]=run[field]
      const encoded=JSON.stringify({version,updatedAtMs:Date.now(),data})
      localStorage.setItem(key,encoded)
      stored=encoded
      Object.assign(previous,data)
    }catch(error){warn(error)}
  }
  window.addEventListener('pagehide',save)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)save()})
  return {run,save}
}
