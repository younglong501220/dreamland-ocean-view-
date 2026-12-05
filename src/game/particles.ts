import * as THREE from 'three';

export type ParticleType = 'smoke' | 'sparkle' | 'heart' | 'petal';

interface ParticleItem {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
}

interface PointSystem {
  points: THREE.Points;
  geo: THREE.BufferGeometry;
  mat: THREE.PointsMaterial;
  positions: Float32Array;
  maxCount: number;
  items: ParticleItem[];
}

function createSpriteTexture(type: ParticleType, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');

  if (ctx) {
    if (type === 'smoke') {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255,255,255,0.85)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.4)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    } else if (type === 'sparkle') {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 28);
      grad.addColorStop(0, 'rgba(255,250,190,1)');
      grad.addColorStop(0.4, 'rgba(251,191,36,0.8)');
      grad.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    } else if (type === 'heart') {
      ctx.fillStyle = '#ff5c8a';
      ctx.beginPath();
      ctx.moveTo(32, 52);
      ctx.bezierCurveTo(10, 38, 6, 18, 20, 12);
      ctx.bezierCurveTo(27, 9, 32, 16, 32, 20);
      ctx.bezierCurveTo(32, 16, 37, 9, 44, 12);
      ctx.bezierCurveTo(58, 18, 54, 38, 32, 52);
      ctx.fill();
    } else if (type === 'petal') {
      ctx.fillStyle = '#ffb3c6';
      ctx.beginPath();
      ctx.ellipse(32, 32, 18, 10, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export class ParticleSystemManager {
  readonly group = new THREE.Group();
  private textures: Record<ParticleType, THREE.CanvasTexture>;
  private systems: Record<ParticleType, PointSystem>;

  constructor(maxAnisotropy: number) {
    this.textures = {
      smoke: createSpriteTexture('smoke', maxAnisotropy),
      sparkle: createSpriteTexture('sparkle', maxAnisotropy),
      heart: createSpriteTexture('heart', maxAnisotropy),
      petal: createSpriteTexture('petal', maxAnisotropy),
    };

    this.systems = {
      smoke: this.createPointSystem('smoke', 90, 0.72),
      sparkle: this.createPointSystem('sparkle', 90, 0.42, THREE.AdditiveBlending),
      heart: this.createPointSystem('heart', 50, 0.52),
      petal: this.createPointSystem('petal', 70, 0.36),
    };
  }

  private createPointSystem(
    type: ParticleType,
    maxCount: number,
    size: number,
    blending: THREE.Blending = THREE.NormalBlending,
  ): PointSystem {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(maxCount * 3);
    for (let i = 0; i < maxCount; i++) {
      positions[i * 3 + 1] = -999;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      size,
      map: this.textures[type],
      transparent: true,
      opacity: type === 'smoke' ? 0.55 : 0.9,
      depthWrite: false,
      blending,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.group.add(points);

    return {
      points,
      geo,
      mat,
      positions,
      maxCount,
      items: Array.from({ length: maxCount }, () => ({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
      })),
    };
  }

  spawn(
    type: ParticleType,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife = 1.4,
    gravity = 0,
  ): void {
    const sys = this.systems[type];
    if (!sys) return;
    for (let i = 0; i < sys.maxCount; i++) {
      const p = sys.items[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.life = 0;
        p.maxLife = maxLife;
        p.gravity = gravity;
        break;
      }
    }
  }

  update(dt: number): void {
    Object.values(this.systems).forEach((sys) => {
      let dirty = false;
      for (let i = 0; i < sys.maxCount; i++) {
        const p = sys.items[i];
        if (p.active) {
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            sys.positions[i * 3 + 1] = -999;
          } else {
            p.vy += p.gravity * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            sys.positions[i * 3] = p.x;
            sys.positions[i * 3 + 1] = p.y;
            sys.positions[i * 3 + 2] = p.z;
          }
          dirty = true;
        }
      }
      if (dirty) {
        (sys.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    });
  }

  dispose(): void {
    Object.values(this.textures).forEach((t) => t.dispose());
    Object.values(this.systems).forEach((sys) => {
      sys.geo.dispose();
      sys.mat.dispose();
    });
  }
}
