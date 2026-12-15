export const HALL_SPOTS = [
  { id:'registrar', title:'Guild Registrar', x:-4.3, z:4.3, reach:2.55, color:0x7ca4b0 },
  { id:'forge', title:'Guild Forge', x:5.35, z:.4, reach:2.65, color:0xe8a459 },
  { id:'board', title:'Quest Board', x:-5.8, z:-2.5, reach:2.55, color:0xc6b077 },
  { id:'market', title:'Sigil Market', x:5.8, z:-4.8, reach:2.45, color:0xcf8c91 },
  { id:'ward', title:'The Ward', x:0, z:-9.0, reach:2.1, color:0x77c59c },
  { id:'deep', title:'Deep Ward', x:6.2, z:-9.0, reach:2.1, color:0xbb9fd5 },
];
const SOLIDS = [
  [-4.3,4.54,1.06,.4], [5.35,.65,1.13,.47], [-5.8,-2.57,1.0,.27],
  [5.8,-4.52,1.06,.44], [-7,-7.2,.45,.47], [7.8,5,.52,.65],
];

export class GuildHall {
  constructor(offset = 0) {
    this.offset = offset;
    this.reset();
  }

  reset() {
    this.player = { x:this.offset, z:6.55, yaw:0, pitch:0 };
  }

  blocked(x,z) {
    if (Math.abs(x) > 8.8 || z > 8.1 || z < -9.55) return true;
    return SOLIDS.some(([cx,cz,width,depth]) => Math.abs(cx-x) < width+.26 && Math.abs(cz-z) < depth+.26);
  }

  update(dt,{ side,forward }) {
    const player = this.player;
    const { yaw } = player;
    const speed = 4.05 * dt / Math.max(1,Math.hypot(side,forward));
    const nextX = player.x + (Math.cos(yaw)*side + Math.sin(yaw)*forward)*speed;
    if (!this.blocked(nextX,player.z)) player.x = nextX;
    const nextZ = player.z + (Math.sin(yaw)*side - Math.cos(yaw)*forward)*speed;
    if (!this.blocked(player.x,nextZ)) player.z = nextZ;
  }

  get target() {
    const {x,z,yaw} = this.player;
    let best;
    let bestDistance = Infinity;
    for (const spot of HALL_SPOTS) {
      const dx = spot.x-x, dz = spot.z-z;
      const distance = Math.hypot(dx,dz);
      const dot = Math.sin(yaw)*dx - Math.cos(yaw)*dz;
      if (distance >= spot.reach || distance >= bestDistance || (distance > 1.5 && dot < distance*.32)) continue;
      best = spot;
      bestDistance = distance;
    }
    return best;
  }

  get portal() {
    if (this.player.z > -9.06) return null;
    if (Math.abs(this.player.x) < 1.07) return 'ward';
    if (Math.abs(this.player.x-6.2) < 1.05) return 'deep';
    return null;
  }
}
