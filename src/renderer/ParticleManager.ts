import { Container, Graphics } from 'pixi.js';

interface Particle {
  gfx: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

/**
 * Ticker-driven WebGL particle manager for diesel exhaust, muzzle flashes,
 * mortar dirt plumes, tile SMOKE clouds, and persistent ground decals.
 */
export class ParticleManager {
  public readonly particleLayer = new Container();
  public readonly smokeLayer = new Container();
  public readonly decalLayer = new Container();

  private particles: Particle[] = [];
  private exhaustTimerMs = 0;
  private smokeTimerMs = 0;

  public spawnMuzzleFlash(x: number, y: number, color = 0xfbbf24): void {
    for (let i = 0; i < 8; i += 1) {
      const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      const speed = 1.6 + Math.random() * 2.4;
      const gfx = new Graphics();
      gfx.circle(0, 0, 3 + Math.random() * 2.5).fill({ color, alpha: 0.95 });
      gfx.x = x;
      gfx.y = y;
      this.particleLayer.addChild(gfx);
      this.particles.push({
        gfx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 190 + Math.random() * 90,
        startScale: 1,
        endScale: 0.1,
      });
    }
  }

  public spawnDirtPlume(x: number, y: number, heavy = false): void {
    const count = heavy ? 16 : 9;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (heavy ? 1.4 : 0.9) + Math.random() * (heavy ? 2.5 : 1.5);
      const color = i % 3 === 0 ? 0xf97316 : i % 2 === 0 ? 0x78716c : 0x44403c;
      const gfx = new Graphics();
      gfx.circle(0, 0, 3.5 + Math.random() * 4.5).fill({ color, alpha: 0.8 });
      gfx.x = x;
      gfx.y = y;
      this.particleLayer.addChild(gfx);
      this.particles.push({
        gfx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.5,
        life: 0,
        maxLife: 340 + Math.random() * 240,
        startScale: 0.8,
        endScale: 1.9,
      });
    }
  }

  public spawnDieselExhaust(x: number, y: number): void {
    const gfx = new Graphics();
    gfx.circle(0, 0, 2.5 + Math.random() * 2).fill({ color: 0x57534e, alpha: 0.35 });
    gfx.x = x + (Math.random() - 0.5) * 8;
    gfx.y = y;
    this.particleLayer.addChild(gfx);
    this.particles.push({
      gfx,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -0.45 - Math.random() * 0.35,
      life: 0,
      maxLife: 700 + Math.random() * 350,
      startScale: 0.6,
      endScale: 1.8,
    });
  }

  public spawnTileSmokePuff(x: number, y: number): void {
    const gfx = new Graphics();
    gfx
      .circle(0, 0, 12 + Math.random() * 10)
      .fill({ color: 0xa8a29e, alpha: 0.28 });
    gfx.x = x + (Math.random() - 0.5) * 36;
    gfx.y = y + (Math.random() - 0.5) * 20;
    this.smokeLayer.addChild(gfx);
    this.particles.push({
      gfx,
      vx: (Math.random() - 0.5) * 0.2,
      vy: -0.22 - Math.random() * 0.15,
      life: 0,
      maxLife: 1100 + Math.random() * 450,
      startScale: 0.8,
      endScale: 1.4,
    });
  }

  /**
   * Stamps a persistent scorch mark / shell crater onto the ground decal layer.
   */
  public stampScorchDecal(x: number, y: number, radius = 18): void {
    const decal = new Graphics();
    decal
      .ellipse(0, 0, radius * 1.2, radius * 0.72)
      .fill({ color: 0x1c1917, alpha: 0.65 });
    decal
      .ellipse(0, 0, radius * 0.65, radius * 0.4)
      .fill({ color: 0x0c0a09, alpha: 0.85 });
    decal.x = x + (Math.random() - 0.5) * 14;
    decal.y = y + (Math.random() - 0.5) * 10;
    this.decalLayer.addChild(decal);

    // Cap persistent decals to avoid unbounded growth in long battles
    if (this.decalLayer.children.length > 48) {
      const oldest = this.decalLayer.children[0];
      if (oldest) {
        this.decalLayer.removeChild(oldest);
        oldest.destroy();
      }
    }
  }

  public update(
    deltaMs: number,
    vehiclePositions: ReadonlyArray<{ x: number; y: number }>,
    smokeTilePositions: ReadonlyArray<{ x: number; y: number }>,
  ): void {
    this.exhaustTimerMs += deltaMs;
    if (this.exhaustTimerMs >= 320 && vehiclePositions.length > 0) {
      this.exhaustTimerMs = 0;
      const chosen =
        vehiclePositions[Math.floor(Math.random() * vehiclePositions.length)];
      if (chosen) {
        this.spawnDieselExhaust(chosen.x - 16, chosen.y - 6);
      }
    }

    this.smokeTimerMs += deltaMs;
    if (this.smokeTimerMs >= 260 && smokeTilePositions.length > 0) {
      this.smokeTimerMs = 0;
      for (const pt of smokeTilePositions) {
        this.spawnTileSmokePuff(pt.x, pt.y);
      }
    }

    const dtScale = deltaMs / 16.67;
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!;
      p.life += deltaMs;
      if (p.life >= p.maxLife) {
        p.gfx.parent?.removeChild(p.gfx);
        p.gfx.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.gfx.x += p.vx * dtScale;
      p.gfx.y += p.vy * dtScale;
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      p.gfx.scale.set(scale);
      p.gfx.alpha = 1 - t;
    }
  }

  public clearDecals(): void {
    const children = this.decalLayer.removeChildren();
    for (const child of children) {
      child.destroy();
    }
  }

  public destroy(): void {
    for (const p of this.particles) {
      p.gfx.destroy();
    }
    this.particles = [];
    this.particleLayer.destroy({ children: true });
    this.smokeLayer.destroy({ children: true });
    this.decalLayer.destroy({ children: true });
  }
}
