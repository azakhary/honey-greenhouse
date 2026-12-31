import {garden} from './garden.js'

// The first four skills already have a dedicated Honey mix, with anticipation
// printed into each cut.
const foley={
  mark:[0,.18,.48], click:[.25,.10,.41], reject:[.50,.20,.75],
  left:[.75,.21,.57], right:[1,.22,.53],
  1:[1.25,.68,1], 2:[2,.92,.98], 3:[3,1.35,.94], 4:[4.5,3.75,.93],
}
const maximum=16
const limit={idle:3,touch:4,foe:6,skill:6,hero:4,ui:3}
const weight={idle:0,touch:1,foe:2,skill:3,hero:4,ui:2}

export function loadBanks(){
  const sampler=new OfflineAudioContext(2,1,48000)
  const banks={}
  for(const name of ['foley','garden','opening']){
    const bank=banks[name]={buffer:null}
    bank.ready=fetch(import.meta.env.BASE_URL+'audio/'+name+'.mp3')
      .then(response=>{
        if(!response.ok)throw Error('Unable to load '+name+' ('+response.status+')')
        return response.arrayBuffer()
      })
      .then(bytes=>sampler.decodeAudioData(bytes))
      .then(data=>bank.buffer=data)
      .catch(error=>{console.warn(error);return null})
  }
  return banks
}

// An effect owns a voice until its actual end, including a delayed start.
// Small sounds can never evict a cast, a boss blow or the return from death.
export function createVoices(context,master,banks){
  const playing=new Set()
  let highWater=0

  function release(v){
    playing.delete(v)
    v.source?.disconnect()
    v.trim?.disconnect()
    v.stereo?.disconnect()
  }
  function stop(v,fade,minOnset=0){
    playing.delete(v)
    if(!v.source)return
    const now=context.currentTime
    if(now<v.when){
      v.source.stop(now)
    }else{
      // Damage and death can land in the very same audio quantum. Keep
      // the leading edge of a fresh hit as the rest of the mix recedes.
      const edge=v.group==='hero'||v.group==='foe'
      const at=edge?Math.max(now,v.when+minOnset):now
      const gain=v.trim.gain
      if(gain.cancelAndHoldAtTime)gain.cancelAndHoldAtTime(at)
      else{
        const old=at>now?v.volume:gain.value
        gain.cancelScheduledValues(at)
        gain.setValueAtTime(old,at)
      }
      gain.linearRampToValueAtTime(0,at+fade)
      v.source.stop(at+fade+.002)
    }
  }
  function cut(owner,fade=.038,minOnset=0){
    for(const v of playing)if(!owner||v.owner===owner)stop(v,fade,minOnset)
  }
  function admit(group){
    let count=0,oldest,weakest
    for(const v of playing){
      if(v.group===group){
        oldest??=v
        count++
      }
      if(!weakest||weight[v.group]<weight[weakest.group])weakest=v
    }
    if(count>=limit[group])stop(oldest,.026)
    else if(playing.size>=maximum){
      if(weight[weakest.group]>weight[group])return false
      stop(weakest,.026)
    }
    return true
  }

  function play(name,{gain=1,pitch=1,pan=0,group='ui',owner=null,delay=0,elapsed=0}={}){
    const cue=foley[name]
    const [offset,length,level=1]=cue??garden[name]
    if(gain<=0||!admit(group))return
    const bank=cue?banks.foley:banks.garden
    const v={group,owner,when:context.currentTime+delay-elapsed}
    playing.add(v)
    highWater=Math.max(highWater,playing.size)
    function begin(buffer){
      if(!playing.has(v))return
      const now=context.currentTime
      const missed=Math.max(0,now-v.when)*pitch
      // A late decode may join an ongoing effect. Never play a stale tap.
      if(!buffer||missed>Math.min(.45,length*.45)){release(v);return}
      const source=v.source=context.createBufferSource()
      const trim=v.trim=context.createGain()
      source.buffer=buffer
      source.playbackRate.value=pitch
      const start=Math.max(v.when,now)
      const end=start+(length-missed)/pitch
      const volume=v.volume=level*gain
      trim.gain.setValueAtTime(0,start)
      trim.gain.linearRampToValueAtTime(volume,start+.002)
      trim.gain.setValueAtTime(volume,end-.013)
      trim.gain.linearRampToValueAtTime(0,end)
      source.connect(trim)
      if(Math.abs(pan)>.01){
        const stereo=v.stereo=context.createStereoPanner()
        stereo.pan.value=Math.min(.8,Math.max(-.8,pan))
        trim.connect(stereo).connect(master)
      }else trim.connect(master)
      source.onended=()=>release(v)
      source.start(start,offset+missed,length-missed)
    }
    if(bank.buffer)begin(bank.buffer)
    else bank.ready.then(begin)
  }
  return {play,cut,get active(){return playing.size},get highWater(){return highWater}}
}
