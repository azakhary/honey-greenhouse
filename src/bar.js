import './bar.css'

// A single measured rim shared by all skills. Keep the diamonds hollow.
const rim = `<svg class="hb-frame" viewBox="0 0 90 90" aria-hidden="true">
  <circle cx="45" cy="45" r="38.5" stroke="#f6f6f6" stroke-opacity=".64" stroke-width="5"/>
  ${[0,90,180,270].map(angle=>`<g transform="rotate(${angle} 45 45)">
    <path d="M49 4.2A41 41 0 0 1 85.8 41"/>
    <path d="M45 .9 48.1 4 45 7.1 41.9 4Z"/>
  </g>`).join('')}
</svg>`

function createSlot(skill, onCast) {
  const {id, name} = skill
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'hb-skill'
  button.setAttribute('aria-label', name + ' (' + id + ')')
  button.setAttribute('aria-keyshortcuts', String(id))
  button.innerHTML = `
    <span class="hb-rim">
      ${rim}
      <img class="hb-art" draggable="false" alt="" src="${import.meta.env.BASE_URL}skills/${name.toLowerCase()}.${id>4?"svg":"png"}">
      <span class="hb-dial"></span>
      <span class="hb-time"></span>
      <span class="hb-flare"></span>
    </span>
    <span class="hb-caption"><span class="hb-key">${id}</span><span class="hb-name"></span></span>`
  button.querySelector('.hb-name').textContent = name
  button.addEventListener('pointerdown', event => event.stopPropagation())
  button.addEventListener('click', event => {
    event.stopPropagation()
    onCast(id)
  })
  return {
    button, cooldown: skill.cooldown, tenths: 0,
    dial: button.querySelector('.hb-dial'),
    timer: button.querySelector('.hb-time'),
    flare: button.querySelector('.hb-flare')
  }
}

export function createBar(parent, skills, onCast) {
  const dock = document.createElement('div')
  dock.className = 'hb-dock'
  dock.setAttribute('role', 'group')
  dock.setAttribute('aria-label', 'Abilities')
  const slots = new Map()
  for (const skill of skills) {
    const slot = createSlot(skill, onCast)
    slots.set(skill.id, slot)
    dock.append(slot.button)
  }
  parent.append(dock)

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
  function flash(slot, opacity, duration) {
    slot.flare.animate([{opacity}, {opacity:0}], {duration, easing:'ease-out'})
  }

  let unlocked=0
  function update(remaining,count) {
    if(count!==unlocked){
      for(const [id,slot] of slots){
        const locked=id>count
        slot.button.disabled=locked
        slot.button.title=locked?'Unlock at level '+(id-2):skills[id-1].name
        slot.button.setAttribute('aria-disabled',String(locked||!!remaining[id]))
        slot.button.querySelector('.hb-name').textContent=locked?'Lv '+(id-2):skills[id-1].name
        if(unlocked&&id===count&&!reduceMotion)flash(slot,.98,650)
      }
      unlocked=count
    }
    for (const [id, slot] of slots) {
      const left = Math.max(0, remaining[id] || 0)
      if (!left && !slot.tenths) continue
      if (left > 0) {
        const percent = Math.min(100, 100 * left / slot.cooldown)
        slot.dial.style.setProperty('--hb-left', percent.toFixed(2) + '%')
      }
      const next = Math.ceil(left * 10)
      if (next === slot.tenths) continue
      if (!slot.tenths || !next) {
        slot.button.classList.toggle('hb-wait', !!next)
        slot.button.setAttribute('aria-disabled', String(!!next))
        if (!next) flash(slot, 0.6, 320)
      }
      slot.timer.textContent = next ? (next / 10).toFixed(1) : ''
      slot.tenths = next
    }
  }

  function pulse(id, success) {
    const slot = slots.get(id)
    if (!slot) return
    if (success) flash(slot, 0.92, 240)
    if (reduceMotion.matches) return
    const frames = success ? ['scale(1)', 'scale(.91)', 'scale(1.04)', 'scale(1)']
      : ['none','translateX(-3px)','translateX(3px)','translateX(-2px)','none']
    slot.button.animate({transform:frames}, {duration:success ? 220 : 150})
  }
  return {update, pulse}
}
