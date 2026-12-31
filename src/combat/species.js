// Dimensions are in metres. The hit zone, ground shadow and health pip all
// follow the same character, even as the framing moves during a cast.
export const types={
  beetle:{height:.4,r:.29,range:.95,speed:1.14,xp:1,hp:1},
  needle:{height:1.08,r:.42,range:2.36,speed:1.9,xp:1.26,hp:.93},
  fizzy:{height:.96,r:.52,range:2.91,speed:.78,xp:1.57,hp:1.4},
  shear:{height:1.48,r:.49,range:1.29,speed:1.56,xp:1.8,hp:1.6},
  carillon:{height:3.63,r:1.36,range:2.1,speed:1.54,boss:true,hp:66000},
  camellia:{height:4.14,r:1.08,range:2.22,speed:1.99,boss:true,hp:101000},
  vesper:{height:4.17,r:1.29,range:2.65,speed:1.65,boss:true,hp:139000}
}
export const guardians=['carillon','camellia','vesper']

// Each level opens another slot. Existing opponents stay in place, including
// the single mortar and its projectile, while new species join the pack.
export const pack=['beetle','beetle','needle','fizzy','shear','needle','shear']
