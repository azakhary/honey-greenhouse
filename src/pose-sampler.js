import clips from '../motion/poses.json' with {type:'json'}

// Read only neighbouring keys from this take. Several of the imports are
// adjacent cuts from different takes, with unrelated root orientations.
// Four-point interpolation keeps angular velocity continuous when slow
// motion reveals the 24 Hz keys. A small B-spline component rounds noisy
// accelerations, especially on the get-up and fast plated hand tracks.
const stride=191
const smooth=new Map([
  [clips.rise,1], [clips.knocked,.96], [clips.cast,.9],
  [clips.walk,.57], [clips.run,.48], [clips.crouch,.35],
])
function dot(q,i,j){
  return q[i]*q[j]+q[i+1]*q[j+1]+q[i+2]*q[j+2]+q[i+3]*q[j+3]
}
export function sampler(data){
  return (dest,clip,frame)=>{
    const n=clip.count, at=k=>stride*(clip.start+(clip.loop?(k+n)%n:Math.min(n-1,Math.max(0,k))))
    const key=clip.loop?frame-Math.floor(frame/n)*n:Math.min(n-1,Math.max(0,frame))
    const i=Math.floor(key),u=key-i,v=1-u
    let a=at(i-1), b=at(i), c=at(i+1), d=at(i+2)
    const softness=smooth.get(clip)??.6
    const sharp=1-softness
    const wa=softness*v*v*v/6-sharp*.5*u*v*v
    const wb=softness*(4-6*u*u+3*u*u*u)/6+sharp*(1+u*u*(1.5*u-2.5))
    const wd=softness*u*u*u/6-sharp*.5*v*u*u
    const wc=1-wa-wb-wd
    dest.hip.set(
      wa*data[a]+wb*data[b]+wc*data[c]+wd*data[d],
      wa*data[a+1]+wb*data[b+1]+wc*data[c+1]+wd*data[d+1],
      wa*data[a+2]+wb*data[b+2]+wc*data[c+2]+wd*data[d+2],
    )
    a+=3;b+=3;c+=3;d+=3
    for(const joint of dest.q){
      // q and -q are the same rotation. Continue the short arc even
      // through the rotation seam of the full-turn sweep.
      const x=dot(data,a,b)<0?-wa:wa
      const turn=dot(data,b,c)<0?-1:1
      const y=turn*wc, z=turn*(dot(data,c,d)<0?-wd:wd)
      joint.set(
        x*data[a]+wb*data[b]+y*data[c]+z*data[d],
        x*data[a+1]+wb*data[b+1]+y*data[c+1]+z*data[d+1],
        x*data[a+2]+wb*data[b+2]+y*data[c+2]+z*data[d+2],
        x*data[a+3]+wb*data[b+3]+y*data[c+3]+z*data[d+3],
      ).normalize()
      a+=4;b+=4;c+=4;d+=4
    }
  }
}
