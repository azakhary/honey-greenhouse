import './status.css'

export function createStatus(hud,run){
  if(run.practice)return ()=>{}
  const brand=hud.querySelector('.brand')
  const status=document.createElement('section')
  status.className='vitals'
  status.innerHTML=`<div class="rank"><span>LV</span><b>1</b></div>
    <div class="gauges">
      <div class="life"><i></i><strong></strong></div>
      <div class="xp"><i></i></div>
      <small></small><output></output>
    </div>`
  brand.append(status)
  const life=status.querySelector('.life i'),hp=status.querySelector('strong')
  const progress=status.querySelector('.xp i'),xp=status.querySelector('small'),rank=status.querySelector('.rank b')
  const reward=status.querySelector('output')
  let oldHP,oldXP,level,dead,clears,pulse
  return function refresh(){
    if(dead!==run.down){
      dead=run.down
      document.body.classList.toggle('fallen',dead)
    }
    if(level===run.level&&oldHP===run.hp&&oldXP===run.xp&&clears===run.clears)return
    if(level&&(oldXP!==run.xp||level!==run.level||clears!==run.clears)){
      const leveled=level!==run.level
      reward.value=clears!==run.clears?'CLEAR '+run.clears:leveled?'LEVEL UP':'+'+(run.xp-oldXP)+' XP'
      pulse?.cancel()
      pulse=reward.animate([{opacity:0,transform:'translateY(3px)'},{opacity:1,transform:'translateY(-3px)',offset:.18},{opacity:1,transform:'translateY(-5px)',offset:.62},{opacity:0,transform:'translateY(-12px)'}],{duration:leveled?1350:870})
    }
    if(level&&level!==run.level){
      status.animate([{transform:'scale(1)'},{transform:'scale(1.1)',filter:'brightness(1.65)'},{transform:'scale(1)'}],{duration:490})
    }
    if(run.hp<oldHP&&!dead){
      hud.animate([{boxShadow:'inset 0 0 0 transparent'},{boxShadow:'inset 0 0 40px #ff4e4759',offset:.14},{boxShadow:'none'}],{duration:350})
    }
    if(run.hp<oldHP)life.animate([{filter:'brightness(2.2)'},{filter:'none'}],{duration:240})
    level=run.level
    clears=run.clears
    oldHP=run.hp
    oldXP=run.xp
    rank.textContent=level
    life.style.transform=`scaleX(${oldHP/run.stage.hp})`
    progress.style.transform=`scaleX(${oldXP/run.maxXP})`
    hp.textContent=oldHP+' / '+run.stage.hp
    xp.textContent=`${oldXP} / ${run.maxXP} XP`
  }
}
