import {shadowSample} from '../creature-shadows.js'
import {capacity} from '../combat/run.js'
import {meadowShader} from './colors.js'
// Blades of grass without any data of their own. A chunk of consecutive ranks
// on one 2 m plot is an instance. Root, clump, shape and colour follow from the
// rank and the plot, the rest is read from the window textures.
//
// The arc of a blade under pressure, the ribbon that keeps some width when seen
// edge-on, the twist and the silk on bent stems are adapted from "One Square
// Metre", Copyright (c) 2026 pradeepxkapoor, MIT License. See
// licenses/one-square-metre.txt.

import {stems} from './ribbon.js'
import {gale} from './gale.ts'

export const vertexShader = `
  attribute vec3 plot;
  uniform float ranks, footprint, breadth;
  uniform sampler2D grassWake, groundNoise, shade;
  uniform mat4 castMatrix;
  ${shadowSample}
  uniform vec2 wakeOrigin,meadowView;
  uniform vec3 target;
  uniform vec4 beetles[${capacity}];
  uniform vec3 petalsA[3],petalsB[3],pollen[3];
  uniform float wakeSpan;
  varying vec3 pigment;
  ${meadowShader}
  ${gale}
  vec4 blots(vec2 p){return textureLod(groundNoise,p/64.,0.)-.5;}
  struct Blade { vec2 at, clump; float length, seed; };
  vec4 imprintAt(vec2 p) {
    vec4 imprint = textureLod(grassWake, (p - wakeOrigin) / wakeSpan, 0.);
    return vec4((imprint.rg * 255. - 128.) / 127., imprint.ba);
  }
  uint swardMix(uint n) {
    n = (n ^ (n >> 16u)) * 0x7feb352du;
    n = (n ^ (n >> 15u)) * 0x846ca68bu;
    return n ^ (n >> 16u);
  }
  // Two rolls from one mixed number.
  vec2 swardRoll(uint n) { return vec2(n & 65535u, n >> 16u) / 65536.; }
  Blade plant(vec3 lot, float rank) {
    Blade b;
    vec2 local = lot.xy, tile = floor(local / 2. + .5);
    float member = floor(rank / 88.), slot = rank - member * 88.;
    vec3 room = vec3(0., 0., 2.);
    if (rank >= 256.) {
      float block = floor(rank / 64.), quarter = mod(block, 4.);
      slot = 88. + quarter * 22. + mod(rank * 7. + floor(block / 4.) * 5., 22.);
      room = vec3(mod(quarter, 2.), floor(quarter / 2.), 1.);
    }
    // An additive recurrence spreads any number of clumps evenly over the plot.
    uint key = uint(int(tile.x)) * 73856093u ^ uint(int(tile.y)) * 19349663u, own = swardMix(key + uint(rank) * 1973u + 77u);
    vec2 heart = fract(swardRoll(swardMix(key)) + (slot + 1.) * vec2(.7548776662, .5698402910));
    b.clump = swardRoll(swardMix(key + uint(slot) * 9277u + 5u));
    vec2 turn = swardRoll(own);
    b.seed = swardRoll(swardMix(own)).x;
    float ring = member == 0. ? 0. : .19 * sqrt(turn.x);
    vec2 foot = local + room.xy + heart * room.z + (b.clump - .5) * .12 + ring * vec2(cos(turn.y * 6.2832), sin(turn.y * 6.2832));
    b.at = foot;


    return b;
  }
  struct Bend { vec2 dir, side; float base, angle, flutter, low; vec3 tread; vec4 air; };
  Bend bendAt(Blade b,vec2 wave) {
    const float softness=.78;
    Bend s;
    s.air = gale(b.at);
    vec4 imprint = imprintAt(b.at);
    s.tread = imprint.xyz;
    s.low = imprint.w;
    float ease = .72;
    // In still air blades stand and spill out of their tuft. The wind does the leaning, so a
    // front that rolls over the field has room to bend them and to let them rise again.
    vec4 comb = blots(b.at / 6.5), tuft = blots(b.at / 1.1);
    vec2 lock = softness * (GALE_AXIS * .22 + comb.gb * .63 + tuft.gb * .84 + (b.clump - .5) * .30);
    vec2 lay = lock + (.18 + .30 * softness) * (vec2(b.seed, fract(b.seed * 7.31)) - .5);
    s.flutter = sin(galeClock * (2.1 + b.seed * 1.8) + b.at.x * 2.8 + b.at.y * 1.9 + b.seed * 3.) * .055 * min(1.5, length(galeWind) * .3) * ease;
    // Swells of some three metres run along inside every front.
    vec2 push = s.air.xy * ease * (1.18 + .42 * sin(s.air.w + b.seed * .9));
    vec2 force = push + lay + vec2(s.flutter, -s.flutter);
    force+=wave;
    force = mix(force, s.tread.xy * 1.9, min(1., s.tread.z * 1.25));
    float pressure = length(force);
    s.dir = force / max(.0001, pressure);
    s.side = vec2(s.dir.y, -s.dir.x);
    s.angle = .22 * softness + 1.30 * pressure / (1. + .32 * pressure * pressure);
    s.base = .14 * s.angle + .75 * s.tread.z;
    s.angle = max(.05, s.angle - .35 * s.tread.z);
    return s;
  }
  vec3 bladePoint(Blade b, Bend s, float t) {
    float a = s.base + s.angle * t;
    vec2 flow = (cos(s.base) - cos(a)) / s.angle * s.dir + s.side * (s.flutter + .16 * (b.seed - .5)) * t * t * t;
    return b.length * vec3(flow.x, max(0., (sin(a) - sin(s.base)) / s.angle), flow.y);
  }
  float bladeWidth(float t) { return 1. - .12 * t - .88 * pow(t, 2.4); }

  float shadowAt(vec3 p) {
    vec2 uv=(castMatrix*vec4(p,1.)).xy*.5+.5;
    if(max(abs(uv.x-.5),abs(uv.y-.5))>.49)return 0.;
    vec2 d=vec2(.008,.008);
    return .25*(textureLod(shade,uv+d,0.).a+textureLod(shade,uv-d,0.).a+
                textureLod(shade,uv+d*vec2(-1,1),0.).a+textureLod(shade,uv+d*vec2(1,-1),0.).a);
  }

  // Rivetland meadowLight.flowerBed and headShader.headNormal.
  float flowerBed(vec2 p){
    vec4 a=textureLod(groundNoise,p/(64.*4.1),0.);
    vec4 b=textureLod(groundNoise,p/(64.*1.25),0.);
    float wave=sin(dot(p,vec2(.72,.49))+3.3*a.g+1.9*b.g);
    float field=.5+.25*wave+.44*(a.r-.5)+.23*(b.r-.5);
    return smoothstep(.44,.76,field);
  }
  void petal(Blade b,vec4 weights,vec3 tip,float grow){
    float piece=position.x,corner=position.y-2.;
    float bloom=smoothstep(.04,.92,flowerBed(b.at)+(b.seed-.5)*.33);
    float scattered=step(.89,fract(b.seed*11.83));
    float size=1.2*(.8+.45*fract(b.seed*9.7))*grow;
    size*=mix(.14+.57*scattered,1.73+.33*b.seed,bloom);
    float leaf=floor(piece/2.),turn=leaf*1.2566+b.seed*6.;
    vec3 toEye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
    vec3 axis=normalize(vec3(0.,1.,0.)+normalize(vec3(3.2,7.,3.7))*.3+toEye*.7);
    vec3 e=normalize(cross(axis,vec3(.31,.1,.94))),f=cross(axis,e);
    float odd=mod(piece,2.)*2.-1.;
    vec2 q=corner>1.5?vec2(0.,1.):corner<.5?vec2(0.,.06):vec2(.46*odd,.62);
    q*=vec2(.88,.97+.08*sin(leaf*2.+b.seed*35.));
    float c=cos(turn),d=sin(turn);
    vec2 r=vec2(c*q.y-d*q.x,d*q.y+c*q.x);
    // Keep foreground flowers out of the eyes of small moving targets.
    for(int i=0;i<${capacity};i++){
      if(beetles[i].z<=0.)continue;
      vec3 rel=tip-vec3(beetles[i].x,.14,beetles[i].y);
      float projected=length(rel-toEye*dot(rel,toEye));
      size*=mix(1.,smoothstep(.27,.49,projected/beetles[i].w),beetles[i].z);
    }
    vec3 at=tip+.036*size*(e*r.x+f*r.y+axis*.56*q.y*q.y);
    // Same wave weights as this stem. Flowers grow in colour families,
    // with an occasional contrasting head in the same patch.
    float patchTone=textureLod(groundNoise,b.at/(64.*1.25),0.).b;
    float variety=smoothstep(.49,.59,patchTone+.40*(fract(b.seed*83.2)-.5));
    vec3 petals=vec3(0.),heart=vec3(0.);
    for(int i=0;i<3;i++){
      petals+=weights[i+1]*mix(petalsA[i],petalsB[i],variety);
      heart+=weights[i+1]*pollen[i];
    }
    vec3 silver=mix(vec3(.29,.31,.35),vec3(1.16),smoothstep(.075,.64,q.y));
    pigment=weights.x*silver+mix(heart,petals*(.8+.28*q.y),smoothstep(.1,.62,q.y));
    pigment*=(1.-.34*shadowAt(at))*(.965+.075*cos(turn)-.21*castAt(at));
    gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
  }

  void main(){
    // Invert the quadrant batching to retain the original fade order.
    float key=plot.z+position.z;
    float group=floor(plot.z/256.);
    float rank=group==0.?key:group*256.+position.z*4.+mod(plot.z/64.,4.);
    // Feather an entire four-quadrant group as the action camera pulls out.
    float grow=smoothstep(0.,min(256.,ranks*.5),ranks-rank);
    if(grow<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
    Blade b=plant(plot,key);
    // All vertices of a stem take the same branch. Skip wind, imprint,
    // palette and shadow reads for roots beyond the longest possible reach.
    vec2 centre=(viewMatrix*vec4(b.at.x,0.,b.at.y,1.)).xy;
    if(any(greaterThan(abs(centre),meadowView+vec2(.84)))){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    b.length=.205+.135*b.seed+.09*b.clump.x+.13*blots(b.at/1.6).g;
    MeadowSample paint=meadowAt(b.at);
    Bend s=bendAt(b,paint.push);
    b.length*=1.+.18*paint.crest;
    float dial=target.z*(1.-smoothstep(.42,.76,distance(b.at,target.xy)));
    float low=max(s.low*.57,dial),shadeBug=0.;
    for(int i=0;i<${capacity};i++){
      if(beetles[i].z<=0.)continue;
      vec2 rel=(b.at-beetles[i].xy)/beetles[i].w;
      // Contact, tread and shadows all use the beetle's world-space feet.
      float d2=dot(rel,rel);
      float press=beetles[i].z*(1.-smoothstep(.048,.195,d2));
      low=max(low,.96*press);
      shadeBug+=beetles[i].z*exp(-18.*d2);
    }
    float t=position.y;
    b.length*=mix(1.,.09,low)*(1.-.39*s.tread.z)*(.4+.6*grow);
    vec3 root=vec3(b.at.x,-.004,b.at.y);
    if(rank<${stems}.)b.length*=1.12;
    if(position.y>1.5){
      petal(b,paint.weights,root+bladePoint(b,s,1.),grow*(1.-low)*(1.-s.tread.z));
      return;
    }
    float a = s.base + s.angle * t;
    vec3 tangent = vec3(s.dir.x * sin(a), cos(a), s.dir.y * sin(a));
    vec3 stem = bladePoint(b, s, t);
    float twist = b.seed * 11. + t * 1.3;
    vec3 across = normalize(cross(tangent, vec3(sin(twist), .01, cos(twist))));
    vec3 toEye = vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
    vec3 edge = normalize(cross(tangent, toEye) + .00001);
    across += edge * (dot(edge, across) > 0. ? .32 : -.32);

    float halfWidth=max(footprint*.88,.019*(.78+.44*fract(b.seed*5.7))*breadth);
    vec3 p=root+stem+normalize(across)*position.x*halfWidth*bladeWidth(t)*grow*(1.-low);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);

    // Preserve the light and shadow of the clumps across every palette.
    float tuft=blots(b.at/1.1).g;
    float band=.105*(s.air.z-.5)+.124*tuft+.036*(b.clump.y-.5);
    // Relative variation on coloured blades keeps dark channels dark.
    float glint=band+.075*(b.seed-.5);
    vec3 tip=paint.tip.rgb+glint*mix(1.65*paint.tip.rgb,vec3(1.),paint.root.a);
    vec3 foot=paint.root.rgb;
    if(paint.tip.a>0.){
      float rise=smoothstep(-.27,.28,blots(b.at/3.1).g+.45*tuft);
      vec3 shade=mix(vec3(.23,.40,.55),vec3(.89,1.07,.88),rise);
      foot*=mix(vec3(1.),shade,paint.tip.a);
      tip*=mix(vec3(1.),shade*vec3(.73,1.,.95),.74*paint.tip.a);
    }
    pigment=mix(foot,tip,smoothstep(.0,.90,t));
    pigment+=paint.crest*(.10+.26*t)*vec3(1.,.987,.93);
    pigment*=1.+band-.16*s.tread.z-.32*shadowAt(p)-.285*shadeBug-.216*castAt(p);
    pigment+=glowAt(b.at);
  }
`

export const fragmentShader=`
  varying vec3 pigment;
  void main(){
    gl_FragColor=vec4(pigment,1.);
    #include <colorspace_fragment>
  }
`
