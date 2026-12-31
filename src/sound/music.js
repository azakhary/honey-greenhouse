// The existing opening runs uninterrupted, including through defeat. Move a
// filtered copy into the distance so no seek, second player or loop seam is
// involved. Two off-centre reflections decay naturally as Honey stands up.
export function musicDeck(context,master){
  const near=context.createGain()
  const far=context.createGain()
  const low=context.createBiquadFilter(),high=context.createBiquadFilter()
  low.type='lowpass'
  low.frequency.value=865
  low.Q.value=-4
  high.type='highpass'
  high.frequency.value=138
  high.Q.value=-5
  near.gain.value=.56
  far.gain.value=0
  high.connect(low).connect(far)
  near.connect(master)
  far.connect(master)
  for(const [seconds,pan,weight] of [[.083,-.48,.31],[.149,.55,.19]]){
    const send=context.createGain(),delay=context.createDelay(.16)
    const direction=context.createStereoPanner()
    send.gain.value=weight
    delay.delayTime.value=seconds
    direction.pan.value=pan
    far.connect(delay).connect(send).connect(direction).connect(master)
  }
  let source
  function start(buffer){
    if(source||!buffer)return
    source=context.createBufferSource()
    source.buffer=buffer
    source.loop=true
    // The first 360 ms are already crossfaded into the final note.
    source.loopStart=.36
    source.loopEnd=49.44
    source.connect(near)
    source.connect(high)
    source.start()
  }
  function distant(value,immediate=false){
    // setTargetAtTime preserves continuity across rapid state changes, including
    // the case of restoring a save with less than one second until respawn.
    const now=context.currentTime
    const tau=immediate?.006:value?.088:.235
    near.gain.setTargetAtTime(value?.004:.56,now,tau)
    far.gain.setTargetAtTime(value?.175:0,now,tau)
  }
  return {start,distant}
}
