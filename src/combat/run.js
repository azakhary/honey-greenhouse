// XP for ordinary kills is paid immediately. At the last three levels the
// last segment belongs to the guardian and is awarded only on its defeat.
export const stages=[
  {hp:100,count:2,armor:740, xp:10,quota:220, pace:1.92,damage:10,color:0},
  {hp:120,count:3,armor:1080, xp:14,quota:700, pace:1.65,damage:13,color:0xff6321},
  {hp:145,count:4,armor:1550,xp:19,quota:1570,pace:1.54,damage:16,color:0x28becd},
  {hp:170,count:5,armor:2090,xp:25,quota:3000,pace:1.42,damage:19,color:0xdf559d,prize:500},
  {hp:200,count:6,armor:2920,xp:32,quota:4800,pace:1.35,damage:23,color:0x8662eb,prize:850},
  {hp:235,count:7,armor:3810,xp:40,quota:7600,pace:1.29,damage:28,color:0x4762cc,prize:1500}
]
export const capacity=Math.max(...stages.map(s=>s.count))
export const respawnSeconds=3
export const riseAt=2.08

export function createRun(practice=false){
  const run={
    practice,level:1,xp:0,kills:0,checkpoint:1,reviveAt:0,hp:stages[0].hp,clears:0,started:false,
    deadAt:-Infinity,hurtAt:-Infinity,hurtYaw:0,hurtStrength:0,safeUntil:0,slowUntil:0,down:false,
    get stage(){return stages[this.level-1]},
    get unlocked(){return practice?8:2+this.level},
    get power(){return practice?1:1+(this.level-1)*.13},
    get count(){return practice?2:this.stage.count},
    get maxXP(){return this.stage.quota+(this.stage.prize??0)},
    get bossDue(){return !practice&&this.xp>=this.stage.quota&&!!this.stage.prize},
    earn(value,boss=false){
      if(practice||this.down)return
      const stage=this.stage
      this.hp=Math.min(stage.hp,this.hp+Math.ceil(stage.hp*.025))
      this.xp+=value
      if(stage.prize&&!boss)this.xp=Math.min(stage.quota,this.xp)
      if(this.xp<this.maxXP)return
      this.xp-=this.maxXP
      if(this.level===stages.length)this.clears++
      else this.level++
      this.hp=this.stage.hp
    },
    hurt(value,time,yaw=0){
      if(practice||!this.started||this.down||time<this.safeUntil)return false
      this.hurtAt=time
      this.hurtYaw=yaw
      this.hurtStrength=Math.min(1,.44+3.4*value/this.stage.hp)
      this.safeUntil=time+.62
      this.hp=Math.max(0,this.hp-value)
      if(!this.hp){
        this.deadAt=time
        this.reviveAt=Date.now()+respawnSeconds*1000
        this.down=true
      }
      return true
    },
    revive(time){
      if(!this.down||time-this.deadAt+1e-7<respawnSeconds)return false
      this.down=false
      this.reviveAt=0
      this.safeUntil=time+2
      this.hp=this.stage.hp
      return true
    }
  }
  return run
}
