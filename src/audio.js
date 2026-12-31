import {musicDeck} from './sound/music.js'
import {createVoices,loadBanks} from './sound/voices.js'
import {balance,createEncounterSound} from './sound/encounter.js'
import {riseAt} from './combat/run.js'

export function createAudio(camera) {
  const banks=loadBanks()
  let context,master,song,voices
  let muted=false,hidden=document.hidden,right=false
  let down=false,distant=false,lastBloom=-Infinity
  let lastReject=-Infinity,lastMark=-Infinity
  let seed=56523
  // Randomising a footstep must never reroll the next enemy, crit or skill.
  function variation(width){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return (seed/2147483648-1)*width
  }

  function startSong(){
    if(song&&!muted&&!hidden)song.start(banks.opening.buffer)
  }
  banks.opening.ready.then(startSong)

  function unlock(){
    if(hidden)return
    if(!context){
      context=new AudioContext({latencyHint:'interactive'})
      master=context.createGain()
      master.gain.value=muted?0:.95
      const limiter=context.createDynamicsCompressor()
      limiter.threshold.value=-4
      limiter.knee.value=4
      limiter.ratio.value=14
      limiter.attack.value=.002
      limiter.release.value=.16
      // Very short stacked transients can get through a compressor's attack.
      // Leave everything up to -2.85 dB untouched, bend only the final peaks.
      const ceiling=context.createWaveShaper()
      const curve=new Float32Array(2049)
      for(let i=0;i<curve.length;i++){
        const v=i/1024-1,level=Math.abs(v)
        curve[i]=level<=.72?v:Math.sign(v)*(.72+.19*Math.tanh((level-.72)/.19))
      }
      ceiling.curve=curve
      master.connect(limiter).connect(ceiling).connect(context.destination)
      voices=createVoices(context,master,banks)
      song=musicDeck(context,master)
      if(distant)song.distant(true,true)
    }
    if(context.state!=='running')context.resume().catch(console.warn)
    startSong()
  }

  function play(name,options){
    if(!voices||muted||hidden||down&&name!=='fall'&&name!=='return')return
    voices.play(name,options)
  }
  function cut(owner){voices?.cut(owner)}
  const enemies=createEncounterSound(camera,play,cut,variation)
  return {
    ...enemies,unlock,
    get muted(){return muted},
    get stats(){
      return {distant,down,active:voices?.active??0,highWater:voices?.highWater??0}
    },
    toggle(){
      muted=!muted
      unlock()
      if(master)master.gain.setTargetAtTime(muted?0:.95,context.currentTime,.012)
      if(muted)cut()
      else play('click')
      return muted
    },
    update(run,fx,time){
      const age=time-run.deadAt
      const far=run.down&&age<riseAt
      if(down!==run.down){
        down=run.down
        if(down){
          voices?.cut(null,.073,.064)
          if(age<.15)play('fall',{group:'hero',gain:.68,elapsed:age})
        }
      }
      if(far!==distant){
        distant=far
        song?.distant(far)
        if(!far&&run.down)play('return',{group:'hero',gain:.65})
      }
      // The seed's travel time changes as its target runs, up to landing.
      const s=fx.bloom
      if(s.active&&s.locked&&s.at!==lastBloom){
        lastBloom=s.at
        play('bloom',{group:'skill',pan:balance(camera,s.origin),elapsed:Math.max(0,time-s.at-s.land)})
      }
    },
    cast(id){
      play('click',{pitch:1.12,gain:.77})
      const name=id<=4?id:['bell','seed','wheel','storm'][id-5]
      play(name,{group:'skill'})
    },
    mark(){
      const now=performance.now()
      if(now-lastMark<75)return
      lastMark=now
      play('mark',{pitch:1.08+variation(.045)})
    },
    reject(){
      const now=performance.now()
      if(now-lastReject<220)return
      lastReject=now
      play('reject',{pitch:.86})
    },
    hurt(){play('hurt',{group:'hero',pitch:1+variation(.05)})},
    reward(boss=false){play('reward',{group:'hero',delay:boss?.902:0})},
    step(){
      right=!right
      play(right?'right':'left',{group:'idle',pitch:1+variation(.052),pan:right?.07:-.07})
    },
    suspend(value){
      hidden=value
      if(!context)return
      if(hidden)context.suspend().catch(console.warn)
      else unlock()
    },
  }
}
