import {Euler,MathUtils,Quaternion} from 'three'

const {smoothstep:ease}=MathUtils
const envelope=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d))

// The Rivetland calls share a sword grip. Honey has two independent paws,
// each wider than a sword hilt. Keep the footwork, shoulders and timing of
// the take. Open each elbow around the outside of the helmet on its own arc.
export function createGauntlets(){
  const chest=new Quaternion(),carry=new Quaternion(),angles=new Euler()
  const tilt=new Quaternion(),before=new Quaternion()
  let heading=0
  function paw(q,j,lift,curl,spread,aim,tip=0){
    const side=j===6?1:-1
    carry.multiplyQuaternions(chest,q[j-1]).invert()
    angles.set(-lift,heading+side*aim,side*(spread-.28),'YXZ')
    q[j].setFromEuler(angles).premultiply(carry)
    q[j+1].setFromEuler(angles.set(-curl,0,-side*.087,'XYZ'))
    q[j+2].setFromEuler(angles.set(tip,side*.02,side*.065,'XYZ'))
  }
  function bell(q,t){
    const lift=envelope(t,-.026,.207,.287,.486)
    const toll=envelope(t,.278,.495,.53,.89)
    const catchBell=envelope(t,.493,.561,.575,.77)
    const rest=envelope(t,.521,.83,.88,1.21)
    // The near fist conducts the downward stroke. The far elbow counterbalances
    // the leaning torso. Keep the palm travelling briefly after the bell lands.
    paw(q,6,.45+1.74*lift+.445*toll-.21*catchBell,
      1.16-.49*lift-.99*toll+.32*rest,.19+.226*lift-.18*toll,
      -.19+1.044*toll+.41*rest,.13*lift-.26*catchBell)
    paw(q,27,.23+.5*lift-.55*toll,1.25-.93*toll+.34*lift,
      .23+.17*lift+.59*toll,.038+.075*toll,-.15*lift)
  }
  function bloom(q,t){
    // Let the seed describe a single overarm arc around the left ear.
    // The live seed detaches from the final knuckle at 330 ms.
    const load=envelope(t,-.023,.224,.234,.461)
    const cast=envelope(t,.182,.381,.449,.735)
    const fling=envelope(t,.265,.335,.342,.526)
    const guard=envelope(t,.071,.261,.357,.582)
    paw(q,6,.35+2.02*load+.744*cast,1.05-.59*load-.59*cast,
      .24+.295*load-.122*cast-.181*fling,.025-.3*load+.72*cast-.241*fling,
      -.14*load+.32*cast)
    paw(q,27,.268-.28*guard,1.04-.295*guard,.232+.19*guard,.076)
  }
  function sunwheel(q,t){
    const coil=envelope(t,-.02,.192,.223,.349)
    const slice=envelope(t,.196,.362,.508,.877)
    const brake=envelope(t,.327,.504,.536,.836)
    const check=envelope(t,.478,.723,.787,1.076)
    paw(q,6,.39+.23*coil+.816*slice-.15*brake,
      1.06-.48*coil-.81*slice+.23*check,.18+.37*coil+.18*slice,
      .05+.17*coil-.45*slice+.25*check,.11*slice)
    paw(q,27,.47+.31*coil+.946*slice-.172*brake,
      1.05+.32*coil-.92*slice+.21*check,.26+.144*coil+.251*slice,
      -.54*coil+1.06*slice+.39*brake,-.13*coil+.09*slice)
  }
  function storm(q,t,drive){
    const wind=envelope(t,-.027,.224,.269,.53)
    const crest=envelope(t,.269,.586,.71,.901)
    const drop=envelope(t,.676,.907,1.03,1.493)
    const breath=envelope(t,.928,1.134,1.24,1.64)
    // Catch the turning air, lift both fists clear of the crown, then drive
    // one arm down. Let the rear arm open as she sinks onto her front leg.
    paw(q,6,.33+.72*wind+2.23*crest+(-.325+.725*drive)*drop,
      1.22-.94*wind-.8*crest-1.064*drop+.23*breath,
      .22+.73*wind+.364*crest+(-.107+.147*drive)*drop,.11-.14*wind+(.46+.43*drive)*drop,-.16*crest)
    paw(q,27,.37+.49*wind+1.82*crest-.30*drop+.16*breath,
      1.10-.58*wind-.32*crest-.76*drop+.32*breath,
      .21+.78*wind+.255*crest+1.143*drop,-.12+.26*wind-.69*drop,.13*drop)
  }
  // The original weapon adds a forearm's length. Replace that reach by
  // folding at the hips, keeping the standing foot and knee transforms.
  // A running cast carries the same beat higher, without blocking a dodge.
  function fold(q,t,drive){
    const lean=envelope(t,.716,.91,.997,1.372)*(1-.82*drive)
    if(!lean)return
    before.copy(q[0])
    q[0].premultiply(tilt.setFromEuler(angles.set(1.122*lean,0,-.066*lean,'ZXY')))
    carry.copy(q[0]).invert().multiply(before)
    q[23].premultiply(carry)
    q[44].premultiply(carry)
    q[3].multiply(tilt.setFromEuler(angles.set(-.408*lean,0,-.14*lean,'XYZ')))
  }
  return (q,id,t,drive)=>{
    if(id===8)fold(q,t,drive)
    chest.copy(q[0]).multiply(q[1]).multiply(q[2])
    const {x,y,z,w}=chest
    heading=Math.atan2(2*(w*y+x*z),1-2*(x*x+y*y))
    if(id===5)bell(q,t)
    if(id===6)bloom(q,t)
    if(id===7)sunwheel(q,t)
    if(id===8)storm(q,t,drive)
  }
}
