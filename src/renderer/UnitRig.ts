import {
  AnimatedSprite,
  ColorMatrixFilter,
  Container,
  Graphics,
  Text,
  TextStyle,
  type Spritesheet,
} from 'pixi.js';
import type { GridSide } from '../types';
import { getSpriteAsset, type SilhouetteArchetype } from '../ui/assets';
import type { UnitAnimationState } from './types';

export interface UnitRigData {
  instanceId: string;
  defId: string;
  name: string;
  side: GridSide;
  currentHull: number;
  maxHull: number;
  armor: number;
  shield: number;
  cargoAssigned?: number;
  intentText?: string;
  isFlankingIntent?: boolean;
  isVehicle?: boolean;
}

/**
 * Multi-part PixiJS UnitRig supporting:
 * - Optional JSON sprite-sheet AnimatedSprite states (`idle`, `fire`, `hit`, `move`, `wrecked`)
 * - Procedural multi-part fallback rig (hullLayer + independent recoiling turretLayer)
 * - Smooth interpolated movement/swaps between 3x2 grid coordinates
 * - Hit-flash ColorMatrixFilter pulse and wrecked state
 */
export class UnitRig extends Container {
  public readonly instanceId: string;
  public readonly defId: string;
  public readonly side: GridSide;
  public isVehicle = false;

  private readonly rigRoot = new Container();
  private readonly hullLayer = new Container();
  private readonly turretLayer = new Container();
  private animatedSprite: AnimatedSprite | null = null;
  private spriteSheet: Spritesheet | null = null;

  private readonly nameText: Text;
  private readonly statsText: Text;
  private readonly intentBg = new Graphics();
  private readonly intentText: Text;
  private readonly hullBg = new Graphics();
  private readonly hullFill = new Graphics();

  private readonly flashFilter = new ColorMatrixFilter();

  private animState: UnitAnimationState = 'idle';
  private targetX = 0;
  private targetY = 0;
  private hasInitialPos = false;
  private recoilOffset = 0;
  private hitFlashMs = 0;
  private idleClock = Math.random() * 10;
  private tileWidth = 180;
  private tileHeight = 100;

  constructor(data: UnitRigData, sheet?: Spritesheet) {
    super();
    this.instanceId = data.instanceId;
    this.defId = data.defId;
    this.side = data.side;
    this.isVehicle = Boolean(data.isVehicle);
    this.spriteSheet = sheet ?? null;

    this.rigRoot.addChild(this.hullLayer, this.turretLayer);
    this.addChild(this.rigRoot);

    if (this.spriteSheet) {
      this.setupAnimatedSprite(this.spriteSheet);
    } else {
      const asset = getSpriteAsset(data.defId, data.side);
      this.buildProceduralRig(asset.archetype);
    }

    this.nameText = new Text({
      text: data.name,
      style: new TextStyle({
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        fontSize: 11,
        fontWeight: 'bold',
        fill: data.side === 'PLAYER' ? 0xf5f5f4 : 0xffe4e6,
      }),
    });
    this.nameText.anchor.set(0, 0);

    this.statsText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 10,
        fill: 0xd6d3d1,
      }),
    });

    this.intentText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 10,
        fontWeight: 'bold',
        fill: 0xfecdd3,
      }),
    });
    this.intentText.anchor.set(0.5, 0.5);

    this.addChild(
      this.nameText,
      this.hullBg,
      this.hullFill,
      this.statsText,
      this.intentBg,
      this.intentText,
    );

    this.syncData(data);
  }

  private setupAnimatedSprite(sheet: Spritesheet): void {
    const frames = sheet.animations.idle ?? Object.values(sheet.textures);
    if (frames.length === 0) {
      return;
    }
    this.animatedSprite = new AnimatedSprite(frames);
    this.animatedSprite.anchor.set(0.5);
    this.animatedSprite.animationSpeed = 0.14;
    this.animatedSprite.play();
    this.rigRoot.addChild(this.animatedSprite);
  }

  private buildProceduralRig(archetype: SilhouetteArchetype): void {
    const fill = this.side === 'PLAYER' ? 0xd97706 : 0xe11d48;
    const stroke = this.side === 'PLAYER' ? 0xfde68a : 0xfda4af;
    const dark = 0x292524;

    const hull = new Graphics();
    const turret = new Graphics();

    // Flip enemy rigs vertically/horizontally so Enemy faces DOWN toward Player and Player faces UP
    const barrelDir = this.side === 'PLAYER' ? -1 : 1;

    switch (archetype) {
      case 'halftrack':
      case 'landship':
      case 'dreadnought': {
        const w = archetype === 'halftrack' ? 40 : 54;
        hull
          .roundRect(-w / 2, -13, w, 26, 4)
          .fill(fill)
          .stroke({ color: stroke, width: 1.5 });
        hull
          .roundRect(-w / 2 - 4, -10, 6, 20, 2)
          .fill(dark)
          .stroke({ color: stroke, width: 1 });
        hull
          .roundRect(w / 2 - 2, -10, 6, 20, 2)
          .fill(dark)
          .stroke({ color: stroke, width: 1 });

        turret
          .roundRect(-10, -8, 20, 16, 3)
          .fill(0x44403c)
          .stroke({ color: stroke, width: 1.3 });
        turret
          .moveTo(0, 0)
          .lineTo(0, barrelDir * 22)
          .stroke({ color: stroke, width: 3.2 });
        break;
      }

      case 'howitzer':
      case 'mortar': {
        hull
          .circle(0, 0, 13)
          .fill(dark)
          .stroke({ color: stroke, width: 1.5 });
        hull
          .roundRect(-14, -7, 28, 14, 3)
          .fill(fill)
          .stroke({ color: stroke, width: 1.3 });
        turret
          .moveTo(0, 4 * -barrelDir)
          .lineTo(0, barrelDir * 24)
          .stroke({ color: stroke, width: 4.5 });
        break;
      }

      case 'hauler': {
        hull
          .roundRect(-24, -13, 48, 26, 3)
          .fill(fill)
          .stroke({ color: stroke, width: 1.5 });
        // Bullion crate ribs
        hull
          .rect(-14, -9, 10, 18)
          .fill(0xf59e0b)
          .stroke({ color: 0xfef3c7, width: 1 });
        hull
          .rect(2, -9, 10, 18)
          .fill(0xf59e0b)
          .stroke({ color: 0xfef3c7, width: 1 });
        break;
      }

      case 'infantry':
      case 'sniper': {
        for (const ox of [-12, 0, 12]) {
          hull
            .circle(ox, 2, 5.5)
            .fill(fill)
            .stroke({ color: stroke, width: 1.3 });
          turret
            .moveTo(ox + 2, 0)
            .lineTo(ox + 2, barrelDir * 14)
            .stroke({ color: stroke, width: 1.8 });
        }
        break;
      }

      case 'turret': {
        hull
          .poly([-18, 10, -12, -10, 12, -10, 18, 10])
          .fill(dark)
          .stroke({ color: stroke, width: 1.5 });
        turret
          .circle(0, 0, 10)
          .fill(fill)
          .stroke({ color: stroke, width: 1.4 });
        turret
          .moveTo(-3, 0)
          .lineTo(-3, barrelDir * 20)
          .moveTo(3, 0)
          .lineTo(3, barrelDir * 20)
          .stroke({ color: stroke, width: 2.2 });
        break;
      }

      default: {
        hull
          .roundRect(-18, -11, 36, 22, 4)
          .fill(fill)
          .stroke({ color: stroke, width: 1.4 });
        turret
          .circle(0, 0, 6)
          .fill(dark)
          .stroke({ color: stroke, width: 1.2 });
        turret
          .moveTo(0, 0)
          .lineTo(0, barrelDir * 18)
          .stroke({ color: stroke, width: 2.5 });
        break;
      }
    }

    this.hullLayer.addChild(hull);
    this.turretLayer.addChild(turret);
  }

  public setTargetPosition(
    x: number,
    y: number,
    tileWidth: number,
    tileHeight: number,
    immediate = false,
  ): void {
    this.tileWidth = tileWidth;
    this.tileHeight = tileHeight;
    this.targetX = x;
    this.targetY = y;

    if (!this.hasInitialPos || immediate) {
      this.x = x;
      this.y = y;
      this.hasInitialPos = true;
    } else if (
      Math.hypot(this.targetX - this.x, this.targetY - this.y) > 4
    ) {
      this.setAnimationState('move');
    }

    this.layoutHud();
  }

  private layoutHud(): void {
    const halfW = this.tileWidth / 2;
    const halfH = this.tileHeight / 2;

    this.nameText.x = -halfW + 8;
    this.nameText.y = -halfH + 16;

    this.rigRoot.x = halfW - 36;
    this.rigRoot.y = -4;

    const barW = Math.max(60, this.tileWidth - 88);
    const barX = -halfW + 8;
    const barY = -halfH + 34;

    this.hullBg.clear();
    this.hullBg.roundRect(barX, barY, barW, 6, 2).fill(0x292524);

    this.statsText.x = barX;
    this.statsText.y = barY + 10;

    this.intentText.x = 0;
    this.intentText.y = halfH - 13;
  }

  public syncData(data: UnitRigData): void {
    this.isVehicle = Boolean(data.isVehicle);
    this.nameText.text = data.name;

    const pct =
      data.maxHull > 0
        ? Math.max(0, Math.min(1, data.currentHull / data.maxHull))
        : 0;
    const halfW = this.tileWidth / 2;
    const halfH = this.tileHeight / 2;
    const barW = Math.max(60, this.tileWidth - 88);
    const barX = -halfW + 8;
    const barY = -halfH + 34;

    this.hullBg.clear();
    this.hullBg.roundRect(barX, barY, barW, 6, 2).fill(0x292524);

    this.hullFill.clear();
    if (pct > 0) {
      this.hullFill
        .roundRect(barX, barY, Math.max(2, barW * pct), 6, 2)
        .fill(pct < 0.5 ? 0xef4444 : 0x10b981);
    }

    const parts = [
      `HP ${data.currentHull}/${data.maxHull}`,
      `ARM ${data.armor}`,
    ];
    if (data.shield > 0) {
      parts.push(`SHD ${data.shield}`);
    }
    if (data.cargoAssigned && data.cargoAssigned > 0) {
      parts.push(`CRG ${data.cargoAssigned}`);
    }
    this.statsText.text = parts.join(' · ');

    this.intentBg.clear();
    if (data.intentText) {
      this.intentText.text = data.intentText;
      this.intentText.visible = true;
      const bgW = Math.min(this.tileWidth - 14, this.intentText.width + 14);
      const bgColor = data.isFlankingIntent ? 0x881337 : 0x4c0519;
      const borderColor = data.isFlankingIntent ? 0xfbbf24 : 0x9f1239;
      this.intentBg
        .roundRect(-bgW / 2, halfH - 22, bgW, 17, 3)
        .fill({ color: bgColor, alpha: 0.9 })
        .stroke({ color: borderColor, width: 1 });
    } else {
      this.intentText.visible = false;
    }

    if (data.currentHull <= 0 && this.animState !== 'wrecked') {
      this.setAnimationState('wrecked');
    }
  }

  public setAnimationState(next: UnitAnimationState): void {
    this.animState = next;
    if (this.animatedSprite && this.spriteSheet) {
      const frames = this.spriteSheet.animations[next];
      if (frames && frames.length > 0) {
        this.animatedSprite.textures = frames;
        this.animatedSprite.loop = next === 'idle' || next === 'move';
        this.animatedSprite.gotoAndPlay(0);
      }
    }

    if (next === 'fire') {
      this.recoilOffset = this.side === 'PLAYER' ? 9 : -9;
    } else if (next === 'hit') {
      this.hitFlashMs = 190;
      this.flashFilter.brightness(2.2, false);
      this.rigRoot.filters = [this.flashFilter];
    } else if (next === 'wrecked') {
      this.alpha = 0.38;
      this.flashFilter.desaturate();
      this.rigRoot.filters = [this.flashFilter];
    }
  }

  public getMuzzleWorldPosition(): { x: number; y: number } {
    const dir = this.side === 'PLAYER' ? -1 : 1;
    return {
      x: this.x + this.rigRoot.x,
      y: this.y + this.rigRoot.y + dir * 18,
    };
  }

  public update(deltaMs: number): void {
    this.idleClock += deltaMs * 0.004;

    // Smooth interpolated movement/swap between grid coordinates
    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.6) {
      const lerpFactor = Math.min(1, deltaMs * 0.014);
      this.x += dx * lerpFactor;
      this.y += dy * lerpFactor;
    } else {
      this.x = this.targetX;
      this.y = this.targetY;
      if (this.animState === 'move') {
        this.setAnimationState('idle');
      }
    }

    // Subtle idle engine vibration for vehicles
    if (this.isVehicle && this.animState !== 'wrecked') {
      this.hullLayer.y = Math.sin(this.idleClock * 6) * 0.6;
    } else {
      this.hullLayer.y = 0;
    }

    // Independent turret barrel recoil recovery
    if (Math.abs(this.recoilOffset) > 0.1) {
      this.recoilOffset *= Math.pow(0.84, deltaMs / 16.67);
      this.turretLayer.y = this.recoilOffset;
    } else {
      this.recoilOffset = 0;
      this.turretLayer.y = 0;
    }

    // Hit-flash filter decay
    if (this.hitFlashMs > 0) {
      this.hitFlashMs = Math.max(0, this.hitFlashMs - deltaMs);
      if (this.hitFlashMs === 0 && this.animState !== 'wrecked') {
        this.rigRoot.filters = [];
        this.animState = 'idle';
      }
    }
  }
}
