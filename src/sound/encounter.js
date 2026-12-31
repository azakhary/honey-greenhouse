// Space the sound at the attacker's projected horizontal position. The arena
// camera is orthographic, so a centred cast stays centred even when zoomed out.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
export function balance(camera,position){
  const axis=camera.matrixWorld.elements
  const delta=(position.x-camera.position.x)*axis[0]+(position.z-camera.position.z)*axis[2]
  return clamp(delta/camera.right,-1,1)*.72
}

// Each tell belongs to the actor. It can be released immediately if the bell
// catches that creature. Already landed attacks get to ring out on their own.
// Let one landing speak for a wave. Tiny footsteps yield to the skills
// and the warning cues, and fall off by about a camera half-width.
const feet={
  beetle:['scuttle',.53,.215], needle:['hover',.53,.115],
  fizzy:['suspension',.65,.28], shear:['silkStep',.65,.24],
}
export function createEncounterSound(camera,play,cut,variation){
  let smallStep=-Infinity,arrived=-Infinity
  let stamp=-Infinity,crack=-Infinity,fallen=-Infinity,foot=-Infinity
  function enemy(b,event){
    if(event==='cut'){cut(b);return}
    const {kind,state:s}=b
    const pan=balance(camera,b.pos)
    const owner=event==='gather'||event==='release'||event==='entrance'||event==='challenge'||event==='wings'?b:null
    const group=b.boss?'hero':'foe'
    const variant=(s.combo===1?1.07:s.combo===2?.93:1)*(1+s.rage*.043)
    const toward=s.combo%2?-.11:.11
    function cue(name,level,pitch=1,shift=0,delay=0){
      play(name,{owner,group,pan:pan+shift,pitch,gain:level,delay})
    }
    if(event==='entrance'){
      if(!b.boss){
        if(s.time-arrived<.34)return
        arrived=s.time
        const [name,,delay]=feet[kind]
        play(kind==='beetle'?'alight':name,{owner,group:'idle',pan,delay,gain:.69,pitch:.82+variation(.06)})
      }else if(kind==='carillon'){
        cue('chain',.53,.74,0,.08)
        cue('trudge',1,.76,0,.417)
      }else if(kind==='camellia'){
        cue('silk',.87,1.14,-.13,.11)
        cue('fan',.52,.96,.13,.36)
        cue('talon',.61,.95,-.08,.53)
      }else if(kind==='vesper'){
        cue('flutter',.84,.8,0,.09)
        cue('unfold',.66,.74,-.17,.47)
      }
    }
    if(event==='challenge'){
      const answer={carillon:'answer',camellia:'bow',vesper:'lantern'}
      cue(answer[kind],1)
    }
    if(event==='wings')cue('wings',.71,1+variation(.057))
    if(event==='gather'){
      if(kind==='carillon')cue('chain',.81,clamp(1.05/s.lead,.82,1.31),toward)
      if(kind==='camellia')cue('fan',.83,clamp(.95/s.lead,.78,1.36),toward)
      if(kind==='vesper')cue('flutter',.75,clamp(1.045/s.lead,.89,1.38),-toward)
      if(kind==='beetle')cue('chitter',.55,.96+variation(.1),0,.11)
      if(kind==='needle')cue('hornet',.76,.945+variation(.04))
      if(kind==='fizzy')cue('pressure',.67,.96+variation(.045),0,.22)
      if(kind==='shear')cue('cock',.72,variant+variation(.04),0,s.lead*.21)
    }
    if(event==='release'){
      if(kind==='carillon')cue('bellDrop',.91,.824*variant,toward,.022)
      if(kind==='camellia')cue('rapier',.93,clamp(.211/s.release,.804,1.26),-toward)
      if(kind==='vesper')cue('unfold',.84,variant,-toward)
      if(kind==='shear')cue('snip',.9,.168/s.release)
      if(kind==='needle')cue('lance',.78,1.06+variation(.035))
      if(kind==='fizzy')cue('spit',.79,1+variation(.055))
    }
    if(event==='impact'){
      if(kind==='beetle')cue('ram',.68,1+variation(.093))
      if(kind==='fizzy')play('splash',{group,gain:.78,pitch:1+variation(.035),pan:balance(camera,b.swing)})
      if(kind==='carillon')cue(s.combo===2?'quake':'brass',1,variant,-toward)
      if(kind==='camellia')cue(s.combo===2?'rosette':'cut',.94,variant,toward)
      if(kind==='vesper')cue(['pulse','pulse','stinger','eclipse'][s.combo],.95,s.combo===1?1.26:variant)
    }
  }

  function impact(crit,kill,b){
    const when=b.hurt
    const pan=balance(camera,b.pos)
    if(kill&&b.boss){
      const fall={carillon:'lastToll',camellia:'fallenFan',vesper:'nightfall'}
      play(fall[b.kind],{pan,group:'hero'})
    }else if(kill&&when-fallen>.058){
      fallen=when
      const fall={needle:'dive',fizzy:'cork',shear:'husk'}[b.kind]||'pop'
      play(fall,{group:'touch',pan,gain:.86,pitch:1+variation(.075)})
    }
    // Seven targets under one splash need one audible hit, not seven clicks.
    if(crit&&when-crack>.068){
      crack=stamp=when
      play('crack',{group:'touch',pan,gain:.93,pitch:1.04+variation(.065)})
    }else if(!kill&&when-stamp>.059){
      stamp=when
      play('shell',{group:'touch',pan,gain:b.boss?.8:.71,pitch:(b.boss?.82:1)+variation(.096)})
    }
  }

  function support(b,dist=0){
    const {state:s,kind}=b
    if(!s.support||!b.hp)return
    if(!b.boss){
      if(s.time-smallStep<.168||s.time-foot<.143||b.swing||dist>5.7||Math.abs(s.support)<.24)return
      const [cue,level]=feet[kind]
      smallStep=s.time
      const gain=level*Math.min(1,Math.abs(s.support))*clamp((6.1-dist)/3.8,0,1)
      play(cue,{owner:b,group:'idle',pan:balance(camera,b.pos),gain,pitch:1+variation(.104)})
      return
    }
    if(s.time-foot<.168)return
    foot=s.time
    const cue=kind==='carillon'?'trudge':kind==='camellia'?'talon':'silk'
    const gain=kind==='vesper'?.39:kind==='camellia'?.57:.66
    const pitch=1+variation(.085)
    // Lead into the downstroke, skipping the distant silk pre-roll.
    const elapsed=kind==='vesper'?.254/pitch:0
    play(cue,{elapsed,group:'idle',pan:balance(camera,b.pos)+.075*Math.sign(s.support),
      pitch,gain:gain*Math.min(1,Math.abs(s.support))})
  }
  return {enemy,impact,support}
}
