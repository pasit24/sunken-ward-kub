import * as THREE from 'three';

const COLORS = { husk:0x8eaa82,runner:0xa8b87c,guard:0xb8ae8d,warden:0xd3a881 };
const CAPACITY = 84;
const temp = new THREE.Object3D();
const color = new THREE.Color();

export class ImpactField {
  constructor(scene) {
    this.bits = new Array(CAPACITY);
    this.cursor = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial(),CAPACITY);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  clear() {
    this.bits.fill(undefined);
    this.mesh.count = 0;
  }

  emit({ x,z,yaw,monster,source,type,sequence },at,offset=0) {
    const lethal = type === 'kill';
    const heavy = source === 'cleaver';
    const needle = source === 'rapier';
    const count = lethal ? heavy ? 17 : 12 : heavy ? 6 : 4;
    const shade = source === 'pulse' || source === 'fusion' ? 0x93e7a6 : COLORS[monster] ?? 0xffd279;
    const sign = heavy ? -1 : 1;
    const base = yaw + (needle || source === 'pulse' ? 0 : sign * Math.PI / 2);
    for (let index=0;index<count;index++) {
      const jitter = ((sequence*13 + index*29)%83)/83;
      const angle = base + (jitter-.5)*(lethal ? 2.2 : 1.2);
      const speed = (lethal ? 2.8 : 1.7) * (1+jitter*(needle ? 1.2 : .65));
      this.bits[this.cursor] = {
        x,z,y:.54 + jitter*(lethal ? 1.06 : .59),vx:Math.sin(angle)*speed,vz:-Math.cos(angle)*speed,
        vy:(heavy ? 1.85 : 2.5)*(.45+jitter),yaw:jitter*9,at:at+offset,life:lethal ? .65+jitter*.22 : .28+jitter*.15,
        size:(heavy ? .13 : needle ? .06 : .095)*(.65+jitter*.65),shade,
      };
      this.cursor = (this.cursor+1)%CAPACITY;
    }
  }

  render(now) {
    let count = 0;
    for (let index=0;index<this.bits.length;index++) {
      const bit = this.bits[index];
      if (!bit) continue;
      const t = (now-bit.at)/1000;
      if (t < 0) continue;
      if (t > bit.life) { this.bits[index] = undefined; continue; }
      const y = Math.max(.055,bit.y + bit.vy*t - 6.2*t*t);
      temp.position.set(bit.x+bit.vx*t,y,bit.z+bit.vz*t);
      temp.rotation.set(bit.yaw+t*5,bit.yaw+t*7,bit.yaw+t*3);
      temp.scale.setScalar(bit.size*(1-.65*t/bit.life));
      temp.updateMatrix();
      this.mesh.setMatrixAt(count,temp.matrix);
      this.mesh.setColorAt(count,color.setHex(bit.shade));
      count++;
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
