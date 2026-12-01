import { Container, Graphics, Text, TextStyle } from 'pixi.js';

interface ActiveProjectile {
  gfx: Graphics;
  kind: 'tracer' | 'flank_arc' | 'mortar_arc';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: number;
  life: number;
  maxLife: number;
}

interface ActiveBlastRing {
  gfx: Graphics;
  x: number;
  y: number;
  color: number;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface ActivePopup {
  text: Text;
  startY: number;
  life: number;
  maxLife: number;
}

/**
 * WebGL VFX Layer: ballistic direct tracers, parabolic indirect shells,
 * Enfilade Flank Shot warning/strike arcs, cross-pattern AoE blast rings,
 * and floating damage/status/cargo text popups.
 */
export class VfxLayer {
  public readonly container = new Container();
  public readonly telegraphLayer = new Container();
  public readonly projectileLayer = new Container();
  public readonly popupLayer = new Container();

  private projectiles: ActiveProjectile[] = [];
  private rings: ActiveBlastRing[] = [];
  private popups: ActivePopup[] = [];
  private pulseClock = 0;

  constructor() {
    this.container.addChild(
      this.telegraphLayer,
      this.projectileLayer,
      this.popupLayer,
    );
  }

  /**
   * Redraws pulsing Enfilade Flank Shot warning arcs for active flanking enemy intents.
   */
  public renderFlankTelegraphs(
    arcs: ReadonlyArray<{ fromX: number; fromY: number; toX: number; toY: number }>,
  ): void {
    const old = this.telegraphLayer.removeChildren();
    for (const c of old) {
      c.destroy();
    }
    if (arcs.length === 0) {
      return;
    }

    const g = new Graphics();
    for (const arc of arcs) {
      const ctrlX =
        arc.fromX < arc.toX
          ? Math.min(arc.fromX, arc.toX) - 52
          : Math.max(arc.fromX, arc.toX) + 52;
      const ctrlY = (arc.fromY + arc.toY) / 2;

      // Dashed Bezier curve sampled into short segments
      const steps = 18;
      for (let i = 0; i < steps; i += 2) {
        const t0 = i / steps;
        const t1 = Math.min(1, (i + 1) / steps);
        const x0 =
          (1 - t0) * (1 - t0) * arc.fromX +
          2 * (1 - t0) * t0 * ctrlX +
          t0 * t0 * arc.toX;
        const y0 =
          (1 - t0) * (1 - t0) * arc.fromY +
          2 * (1 - t0) * t0 * ctrlY +
          t0 * t0 * arc.toY;
        const x1 =
          (1 - t1) * (1 - t1) * arc.fromX +
          2 * (1 - t1) * t1 * ctrlX +
          t1 * t1 * arc.toX;
        const y1 =
          (1 - t1) * (1 - t1) * arc.fromY +
          2 * (1 - t1) * t1 * ctrlY +
          t1 * t1 * arc.toY;
        g.moveTo(x0, y0)
          .lineTo(x1, y1)
          .stroke({ color: 0xf43f5e, width: 2.2, alpha: 0.72 });
      }
      g.circle(arc.toX, arc.toY, 8).stroke({
        color: 0xfbbf24,
        width: 2,
        alpha: 0.8,
      });
    }
    this.telegraphLayer.addChild(g);
  }

  public spawnProjectile(
    kind: 'tracer' | 'flank_arc' | 'mortar_arc',
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color: number,
    durationMs = 300,
  ): void {
    const gfx = new Graphics();
    this.projectileLayer.addChild(gfx);
    this.projectiles.push({
      gfx,
      kind,
      fromX,
      fromY,
      toX,
      toY,
      color,
      life: 0,
      maxLife: durationMs,
    });
  }

  public spawnBlastRing(
    x: number,
    y: number,
    color = 0xf97316,
    maxRadius = 34,
    durationMs = 360,
  ): void {
    const gfx = new Graphics();
    this.projectileLayer.addChild(gfx);
    this.rings.push({
      gfx,
      x,
      y,
      color,
      life: 0,
      maxLife: durationMs,
      maxRadius,
    });
  }

  public spawnPopup(
    x: number,
    y: number,
    label: string,
    color = 0xfef08a,
  ): void {
    const style = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 13,
      fontWeight: 'bold',
      fill: color,
      stroke: { color: 0x0c0a09, width: 3 },
    });
    const text = new Text({ text: label, style });
    text.anchor.set(0.5);
    text.x = x + (Math.random() - 0.5) * 16;
    text.y = y - 10;
    this.popupLayer.addChild(text);
    this.popups.push({
      text,
      startY: text.y,
      life: 0,
      maxLife: 820,
    });
  }

  public update(deltaMs: number): void {
    this.pulseClock += deltaMs * 0.005;
    this.telegraphLayer.alpha = 0.55 + Math.sin(this.pulseClock * 2) * 0.25;

    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i]!;
      p.life += deltaMs;
      if (p.life >= p.maxLife) {
        p.gfx.parent?.removeChild(p.gfx);
        p.gfx.destroy();
        this.projectiles.splice(i, 1);
        continue;
      }
      const t = Math.min(1, p.life / p.maxLife);
      const g = p.gfx;
      g.clear();

      if (p.kind === 'tracer') {
        const tailT = Math.max(0, t - 0.35);
        const sx = p.fromX + (p.toX - p.fromX) * tailT;
        const sy = p.fromY + (p.toY - p.fromY) * tailT;
        const ex = p.fromX + (p.toX - p.fromX) * t;
        const ey = p.fromY + (p.toY - p.fromY) * t;
        g.moveTo(sx, sy)
          .lineTo(ex, ey)
          .stroke({ color: p.color, width: 4, alpha: 1 - t * 0.3 });
        g.circle(ex, ey, 4).fill({ color: 0xffffff, alpha: 0.95 });
      } else {
        const ctrlX =
          p.kind === 'flank_arc'
            ? p.fromX < p.toX
              ? Math.min(p.fromX, p.toX) - 64
              : Math.max(p.fromX, p.toX) + 64
            : (p.fromX + p.toX) / 2;
        const ctrlY =
          p.kind === 'flank_arc'
            ? (p.fromY + p.toY) / 2
            : Math.min(p.fromY, p.toY) - 110;

        const evalPt = (u: number) => ({
          x:
            (1 - u) * (1 - u) * p.fromX +
            2 * (1 - u) * u * ctrlX +
            u * u * p.toX,
          y:
            (1 - u) * (1 - u) * p.fromY +
            2 * (1 - u) * u * ctrlY +
            u * u * p.toY,
        });

        const tailT = Math.max(0, t - 0.25);
        const p0 = evalPt(tailT);
        const pMid = evalPt((tailT + t) / 2);
        const p1 = evalPt(t);

        g.moveTo(p0.x, p0.y)
          .lineTo(pMid.x, pMid.y)
          .lineTo(p1.x, p1.y)
          .stroke({ color: p.color, width: 3.5, alpha: 1 - t * 0.25 });
        g.circle(p1.x, p1.y, 4.5).fill({ color: 0xffffff, alpha: 0.95 });
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i]!;
      r.life += deltaMs;
      if (r.life >= r.maxLife) {
        r.gfx.parent?.removeChild(r.gfx);
        r.gfx.destroy();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      r.gfx.clear();
      r.gfx
        .circle(r.x, r.y, 6 + r.maxRadius * t)
        .stroke({ color: r.color, width: 3 * (1 - t), alpha: 1 - t });
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i]!;
      pop.life += deltaMs;
      if (pop.life >= pop.maxLife) {
        pop.text.parent?.removeChild(pop.text);
        pop.text.destroy();
        this.popups.splice(i, 1);
        continue;
      }
      const t = pop.life / pop.maxLife;
      pop.text.y = pop.startY - t * 38;
      pop.text.alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    }
  }

  public destroy(): void {
    this.container.destroy({ children: true });
    this.projectiles = [];
    this.rings = [];
    this.popups = [];
  }
}
