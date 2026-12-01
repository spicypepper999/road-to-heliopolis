import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import { soundManager } from '../audio/soundManager';
import { ENEMY_BY_ID, UNIT_BY_ID } from '../data';
import type {
  CombatEnemyState,
  CombatEvent,
  CombatState,
} from '../engine/combat';
import { hasSmokeOnTile, ROW_FRONT } from '../engine/combat';
import type { GridSide } from '../types';
import type { PlaybackSpeed } from '../ui/playback/types';
import { getEventDurationMs } from '../ui/playback/useCombatPlayback';
import { CameraController } from './CameraController';
import { computeBattlefieldLayout, findTileRect } from './gridLayout';
import { ParticleManager } from './ParticleManager';
import type {
  BattlefieldCallbacks,
  BattlefieldLayout,
  StageInteractionState,
} from './types';
import { UnitRig } from './UnitRig';
import { VfxLayer } from './VfxLayer';

const LANE_LABELS = ['LEFT (L0)', 'CENTER (L1)', 'RIGHT (L2)'];

function formatEnemyIntent(enemy: CombatEnemyState): {
  text: string;
  isFlanking: boolean;
} {
  const intent = enemy.current_intent;
  if (!intent) {
    return { text: 'Idle', isFlanking: false };
  }
  if (intent.lane_weapons && intent.lane_weapons.length > 0) {
    return {
      text: `Multi-Weapon (${intent.lane_weapons.length} lanes)`,
      isFlanking: false,
    };
  }
  const parts: string[] = [];
  if (intent.action.damage) {
    parts.push(`⚔ ${intent.action.damage}`);
  }
  if (intent.action.shield) {
    parts.push(`🛡 +${intent.action.shield}`);
  }
  if (intent.action.status_id) {
    parts.push(intent.action.status_id);
  }
  if (intent.isFlanking && intent.preview_target) {
    parts.push(
      `FLANK → (L${intent.preview_target.lane},${intent.preview_target.row === 0 ? 'F' : 'R'})`,
    );
  } else if (intent.locked_target) {
    parts.push(
      `→ (L${intent.locked_target.lane},${intent.locked_target.row === 0 ? 'F' : 'R'})`,
    );
  }
  return {
    text: parts.join(' · ') || intent.action.description,
    isFlanking: Boolean(intent.isFlanking),
  };
}

/**
 * Dedicated PixiJS v8 WebGL Battlefield Renderer.
 * Zero React imports — mounted via the thin `<BattlefieldCanvas />` React wrapper.
 */
export class BattlefieldStage {
  private app: Application | null = null;
  private readonly worldContainer = new Container();
  private readonly groundLayer = new Container();
  private readonly gridLayer = new Container();
  private readonly unitLayer = new Container();
  private readonly particles = new ParticleManager();
  private readonly vfx = new VfxLayer();
  private readonly camera = new CameraController();

  private rigs = new Map<string, UnitRig>();
  private layout: BattlefieldLayout = computeBattlefieldLayout(900, 560);
  private lastCombat: CombatState | null = null;
  private lastInteraction: StageInteractionState | null = null;
  private callbacks: BattlefieldCallbacks;
  private playbackTimers: number[] = [];
  private destroyed = false;

  constructor(callbacks: BattlefieldCallbacks) {
    this.callbacks = callbacks;
    this.worldContainer.addChild(
      this.groundLayer,
      this.particles.decalLayer,
      this.gridLayer,
      this.unitLayer,
      this.particles.particleLayer,
      this.particles.smokeLayer,
      this.vfx.container,
    );
  }

  public async mount(hostElement: HTMLElement): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: hostElement,
      antialias: true,
      backgroundColor: 0x0c0a09,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    hostElement.innerHTML = '';
    hostElement.appendChild(app.canvas);
    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    app.canvas.dataset.testid = 'pixi-battlefield-canvas';

    app.stage.addChild(this.worldContainer);
    this.layout = computeBattlefieldLayout(app.screen.width, app.screen.height);
    this.drawGroundBackdrop();

    app.renderer.on('resize', () => {
      if (!this.app || this.destroyed) {
        return;
      }
      this.layout = computeBattlefieldLayout(
        this.app.screen.width,
        this.app.screen.height,
      );
      this.drawGroundBackdrop();
      if (this.lastCombat && this.lastInteraction) {
        this.syncState(this.lastCombat, this.lastInteraction);
      }
    });

    app.ticker.add((ticker) => {
      if (this.destroyed) {
        return;
      }
      const deltaMs = ticker.deltaMS;
      const frozen = this.camera.update(deltaMs, this.worldContainer);
      if (frozen) {
        return;
      }

      const vehiclePts: Array<{ x: number; y: number }> = [];
      for (const rig of this.rigs.values()) {
        rig.update(deltaMs);
        if (rig.isVehicle && rig.alpha > 0.5) {
          vehiclePts.push({ x: rig.x, y: rig.y });
        }
      }

      const smokePts: Array<{ x: number; y: number }> = [];
      if (this.lastCombat) {
        for (const tile of this.layout.tiles) {
          if (hasSmokeOnTile(this.lastCombat, tile.side, tile.lane, tile.row)) {
            smokePts.push({ x: tile.centerX, y: tile.centerY });
          }
        }
      }

      this.particles.update(deltaMs, vehiclePts, smokePts);
      this.vfx.update(deltaMs);
    });

    if (this.lastCombat && this.lastInteraction) {
      this.syncState(this.lastCombat, this.lastInteraction);
    }
  }

  public getLayout(): BattlefieldLayout {
    return this.layout;
  }

  private drawGroundBackdrop(): void {
    const old = this.groundLayer.removeChildren();
    for (const c of old) {
      c.destroy();
    }
    const bg = new Graphics();
    bg.rect(0, 0, this.layout.width, this.layout.height).fill(0x110e0c);

    // Subtle desert salt-flat contour lines
    for (let y = 36; y < this.layout.height; y += 54) {
      bg.moveTo(0, y)
        .lineTo(this.layout.width, y)
        .stroke({ color: 0x292524, width: 1, alpha: 0.35 });
    }
    this.groundLayer.addChild(bg);
  }

  public syncState(
    combat: CombatState,
    interaction: StageInteractionState,
  ): void {
    this.lastCombat = combat;
    this.lastInteraction = interaction;
    if (!this.app || this.destroyed) {
      return;
    }

    this.redrawGridAndHeaders(combat, interaction);
    this.syncUnitRigs(combat);
    this.updateFlankTelegraphs(combat);
  }

  private redrawGridAndHeaders(
    combat: CombatState,
    interaction: StageInteractionState,
  ): void {
    const old = this.gridLayer.removeChildren();
    for (const c of old) {
      c.destroy();
    }

    const headerStyleEnemy = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 10,
      fontWeight: 'bold',
      fill: 0xfda4af,
      letterSpacing: 1.4,
    });
    const headerStylePlayer = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 10,
      fontWeight: 'bold',
      fill: 0x7dd3fc,
      letterSpacing: 1.4,
    });

    const enemyHeader = new Text({
      text: 'HOSTILE FORMATION (TOP) — REAR ABOVE · FRONT FACING DOWN ▼',
      style: headerStyleEnemy,
    });
    enemyHeader.x = 18;
    enemyHeader.y = this.layout.enemyHeaderY;
    this.gridLayer.addChild(enemyHeader);

    const playerHeader = new Text({
      text: 'PLAYER CARAVAN (BOTTOM) — FRONT FACING UP ▲ · REAR BELOW',
      style: headerStylePlayer,
    });
    playerHeader.x = 18;
    playerHeader.y = this.layout.playerHeaderY;
    this.gridLayer.addChild(playerHeader);

    // Center 3-lane Engagement Divider with Massed Fire counters
    for (const div of this.layout.dividers) {
      const count = combat.lane_fire_count[div.lane];
      const bonus = count >= 1 ? count * 2 : 0;
      const g = new Graphics();
      g.roundRect(div.x, div.y, div.width, div.height, 4)
        .fill({ color: count >= 1 ? 0x451a03 : 0x1c1917, alpha: 0.92 })
        .stroke({
          color: count >= 1 ? 0xf59e0b : 0x44403c,
          width: count >= 1 ? 1.5 : 1,
        });
      this.gridLayer.addChild(g);

      const label = new Text({
        text: `▼ ${LANE_LABELS[div.lane]} ▲   MF: ${count}${bonus > 0 ? ` (+${bonus})` : ''}`,
        style: new TextStyle({
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: 10,
          fontWeight: count >= 1 ? 'bold' : 'normal',
          fill: count >= 1 ? 0xfde68a : 0xa8a29e,
        }),
      });
      label.anchor.set(0.5);
      label.x = div.x + div.width / 2;
      label.y = div.y + div.height / 2;
      this.gridLayer.addChild(label);
    }

    // Interactive 3x2 Player & Enemy tiles
    for (const tile of this.layout.tiles) {
      const tileContainer = new Container();
      tileContainer.x = tile.x;
      tileContainer.y = tile.y;

      const isEnemyTarget =
        tile.side === 'ENEMY' &&
        interaction.validEnemyTargets.some(
          (t) => t.lane === tile.lane && t.row === tile.row,
        );

      const playerUnitHere =
        tile.side === 'PLAYER'
          ? combat.player_units.find(
              (u) =>
                u.current_hull > 0 &&
                u.position.lane === tile.lane &&
                u.position.row === tile.row,
            )
          : undefined;

      const isDeploySelected =
        interaction.isDeployment &&
        playerUnitHere !== undefined &&
        playerUnitHere.instance_id === interaction.selectedDeployUnitId;

      const isDeployTarget =
        interaction.isDeployment &&
        interaction.selectedDeployUnitId !== null &&
        !isDeploySelected &&
        tile.side === 'PLAYER';

      const isPlayerHighlighted =
        tile.side === 'PLAYER' &&
        interaction.highlightedPlayerTiles.some(
          (t) => t.lane === tile.lane && t.row === tile.row,
        );

      let fillColor = 0x181412;
      let strokeColor =
        tile.side === 'ENEMY'
          ? tile.row === ROW_FRONT
            ? 0x881337
            : 0x292524
          : tile.row === ROW_FRONT
            ? 0x0c4a6e
            : 0x292524;
      let strokeWidth = 1.2;

      if (isEnemyTarget) {
        fillColor = 0x451a03;
        strokeColor = 0xfbbf24;
        strokeWidth = 2.4;
      } else if (isDeploySelected) {
        fillColor = 0x064e3b;
        strokeColor = 0x34d399;
        strokeWidth = 2.4;
      } else if (isDeployTarget || isPlayerHighlighted) {
        fillColor = 0x064e3b;
        strokeColor = 0x10b981;
        strokeWidth = 1.8;
      }

      const bg = new Graphics();
      bg.roundRect(0, 0, tile.width, tile.height, 6)
        .fill({ color: fillColor, alpha: 0.85 })
        .stroke({ color: strokeColor, width: strokeWidth });
      tileContainer.addChild(bg);

      const coordText = new Text({
        text: `${LANE_LABELS[tile.lane]} · ${
          tile.row === ROW_FRONT
            ? tile.side === 'ENEMY'
              ? 'FRONT ▼'
              : 'FRONT ▲'
            : 'REAR'
        }`,
        style: new TextStyle({
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: 9,
          fill: 0x78716c,
        }),
      });
      coordText.x = 7;
      coordText.y = 4;
      tileContainer.addChild(coordText);

      // Target / Flank / Predicted Damage badge
      if (isEnemyTarget) {
        const preview =
          interaction.targetPreviews[`${tile.lane}-${tile.row}`];
        const tag = `${interaction.isPlayerFlankShot ? 'FLANK' : 'TARGET'}${
          preview ? ` ~${preview.totalDamage}` : ''
        }`;
        const badgeText = new Text({
          text: tag,
          style: new TextStyle({
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
            fontSize: 9,
            fontWeight: 'bold',
            fill: 0x0c0a09,
          }),
        });
        badgeText.anchor.set(1, 0);
        badgeText.x = tile.width - 8;
        badgeText.y = 4;
        const badgeBg = new Graphics();
        badgeBg
          .roundRect(
            tile.width - badgeText.width - 14,
            2,
            badgeText.width + 10,
            14,
            3,
          )
          .fill(0xfbbf24);
        tileContainer.addChild(badgeBg, badgeText);
      }

      // Pointer interaction directly on WebGL tiles
      const clickable =
        !interaction.inputLocked &&
        ((tile.side === 'PLAYER' &&
          (interaction.isDeployment ||
            isPlayerHighlighted ||
            playerUnitHere !== undefined)) ||
          (tile.side === 'ENEMY' &&
            isEnemyTarget &&
            interaction.isSelectedEnemyTargeting));

      tileContainer.eventMode = 'static';
      tileContainer.cursor = clickable ? 'pointer' : 'default';
      tileContainer.on('pointertap', () => {
        if (interaction.inputLocked) {
          return;
        }
        if (tile.side === 'PLAYER') {
          this.callbacks.onPlayerTileClick(tile.lane, tile.row);
        } else if (isEnemyTarget && interaction.isSelectedEnemyTargeting) {
          this.callbacks.onEnemyTileClick(tile.lane, tile.row);
        }
      });

      this.gridLayer.addChild(tileContainer);
    }
  }

  private syncUnitRigs(combat: CombatState): void {
    const activeIds = new Set<string>();

    // Sync Player units
    for (const unit of combat.player_units) {
      if (unit.current_hull <= 0) {
        const deadRig = this.rigs.get(unit.instance_id);
        if (deadRig) {
          deadRig.setAnimationState('wrecked');
        }
        continue;
      }
      activeIds.add(unit.instance_id);
      const def = UNIT_BY_ID.get(unit.unit_id);
      const rect = findTileRect(
        this.layout,
        'PLAYER',
        unit.position.lane,
        unit.position.row,
      );
      if (!rect) {
        continue;
      }

      const data = {
        instanceId: unit.instance_id,
        defId: unit.unit_id,
        name: def?.name ?? unit.unit_id,
        side: 'PLAYER' as const,
        currentHull: unit.current_hull,
        maxHull: unit.max_hull,
        armor: unit.armor,
        shield: unit.shield,
        cargoAssigned: unit.cargo_assigned,
        isVehicle: def?.tags.includes('VEHICLE') ?? false,
      };

      let rig = this.rigs.get(unit.instance_id);
      if (!rig) {
        rig = new UnitRig(data);
        this.rigs.set(unit.instance_id, rig);
        this.unitLayer.addChild(rig);
      }
      rig.setTargetPosition(rect.centerX, rect.centerY, rect.width, rect.height);
      rig.syncData(data);
    }

    // Sync Enemy units
    for (const enemy of combat.enemy_units) {
      if (enemy.current_hull <= 0) {
        const deadRig = this.rigs.get(enemy.instance_id);
        if (deadRig) {
          this.unitLayer.removeChild(deadRig);
          deadRig.destroy({ children: true });
          this.rigs.delete(enemy.instance_id);
        }
        continue;
      }
      activeIds.add(enemy.instance_id);
      const def = ENEMY_BY_ID.get(enemy.enemy_id);
      const rect = findTileRect(
        this.layout,
        'ENEMY',
        enemy.position.lane,
        enemy.position.row,
      );
      if (!rect) {
        continue;
      }
      const intentInfo = formatEnemyIntent(enemy);

      const data = {
        instanceId: enemy.instance_id,
        defId: enemy.enemy_id,
        name: def?.name ?? enemy.enemy_id,
        side: 'ENEMY' as const,
        currentHull: enemy.current_hull,
        maxHull: enemy.max_hull,
        armor: enemy.armor,
        shield: enemy.shield,
        intentText: intentInfo.text,
        isFlankingIntent: intentInfo.isFlanking,
        isVehicle: def?.tags.includes('VEHICLE') ?? false,
      };

      let rig = this.rigs.get(enemy.instance_id);
      if (!rig) {
        rig = new UnitRig(data);
        this.rigs.set(enemy.instance_id, rig);
        this.unitLayer.addChild(rig);
      }
      rig.setTargetPosition(rect.centerX, rect.centerY, rect.width, rect.height);
      rig.syncData(data);
    }

    // Clean up rigs no longer in combat state
    for (const [id, rig] of this.rigs.entries()) {
      if (!activeIds.has(id)) {
        this.unitLayer.removeChild(rig);
        rig.destroy({ children: true });
        this.rigs.delete(id);
      }
    }
  }

  private updateFlankTelegraphs(combat: CombatState): void {
    const arcs: Array<{ fromX: number; fromY: number; toX: number; toY: number }> =
      [];
    for (const enemy of combat.enemy_units) {
      if (enemy.current_hull <= 0 || !enemy.current_intent) {
        continue;
      }
      if (
        enemy.current_intent.isFlanking &&
        enemy.current_intent.preview_target
      ) {
        const fromRect = findTileRect(
          this.layout,
          'ENEMY',
          enemy.position.lane,
          enemy.position.row,
        );
        const toRect = findTileRect(
          this.layout,
          'PLAYER',
          enemy.current_intent.preview_target.lane,
          enemy.current_intent.preview_target.row,
        );
        if (fromRect && toRect) {
          arcs.push({
            fromX: fromRect.centerX,
            fromY: fromRect.centerY,
            toX: toRect.centerX,
            toY: toRect.centerY,
          });
        }
      }
    }
    this.vfx.renderFlankTelegraphs(arcs);
  }

  public playEvents(events: readonly CombatEvent[], speed: PlaybackSpeed): void {
    if (this.destroyed || events.length === 0) {
      return;
    }

    if (speed === 'INSTANT') {
      for (const ev of events) {
        soundManager.playForCombatEvent(ev);
      }
      return;
    }

    this.callbacks.onPlaybackChange?.(true);
    let elapsed = 0;

    for (const ev of events) {
      const delay = elapsed;
      const timerId = window.setTimeout(() => {
        if (!this.destroyed) {
          this.executeVisualEvent(ev, speed);
        }
      }, delay);
      this.playbackTimers.push(timerId);
      elapsed += getEventDurationMs(ev, speed);
    }

    const endId = window.setTimeout(() => {
      if (!this.destroyed) {
        this.callbacks.onPlaybackChange?.(false);
      }
    }, elapsed + 60);
    this.playbackTimers.push(endId);
  }

  private executeVisualEvent(event: CombatEvent, speed: PlaybackSpeed): void {
    soundManager.playForCombatEvent(event);
    const durMult = speed === '2x' ? 0.55 : 1;

    switch (event.type) {
      case 'ATTACK_FIRED': {
        const targetSide: GridSide =
          event.attackerSide === 'PLAYER' ? 'ENEMY' : 'PLAYER';
        const fromRect = findTileRect(
          this.layout,
          event.attackerSide,
          event.from.lane,
          event.from.row,
        );
        const toRect = findTileRect(
          this.layout,
          targetSide,
          event.to.lane,
          event.to.row,
        );
        const attackerRig = this.rigs.get(event.attackerInstanceId);
        attackerRig?.setAnimationState('fire');

        if (fromRect && toRect) {
          const muzzle = attackerRig
            ? attackerRig.getMuzzleWorldPosition()
            : { x: fromRect.centerX, y: fromRect.centerY };
          const color = event.attackerSide === 'PLAYER' ? 0xfbbf24 : 0xfb7185;
          this.particles.spawnMuzzleFlash(muzzle.x, muzzle.y, color);

          const kind = event.isFlanking
            ? 'flank_arc'
            : event.targeting === 'INDIRECT_ANY' ||
                event.targeting === 'INDIRECT_AOE_CROSS'
              ? 'mortar_arc'
              : 'tracer';

          this.vfx.spawnProjectile(
            kind,
            muzzle.x,
            muzzle.y,
            toRect.centerX,
            toRect.centerY,
            event.isFlanking ? 0xf43f5e : color,
            Math.round((kind === 'tracer' ? 240 : 340) * durMult),
          );

          if (event.targeting === 'INDIRECT_AOE_CROSS' && event.aoeTiles) {
            for (const tile of event.aoeTiles) {
              const r = findTileRect(this.layout, targetSide, tile.lane, tile.row);
              if (r) {
                this.vfx.spawnBlastRing(r.centerX, r.centerY, 0xf97316, 36);
                this.particles.spawnDirtPlume(r.centerX, r.centerY, true);
                this.particles.stampScorchDecal(r.centerX, r.centerY, 18);
              }
            }
          } else if (event.targeting === 'INDIRECT_ANY') {
            this.vfx.spawnBlastRing(toRect.centerX, toRect.centerY, 0xf59e0b, 30);
            this.particles.spawnDirtPlume(toRect.centerX, toRect.centerY, false);
            this.particles.stampScorchDecal(toRect.centerX, toRect.centerY, 15);
          }
        }
        break;
      }

      case 'DAMAGE_RESOLVED': {
        const targetRect = findTileRect(
          this.layout,
          event.targetSide,
          event.coord.lane,
          event.coord.row,
        );
        const rig = this.rigs.get(event.targetInstanceId);
        if (event.hullDamage > 0 || event.shieldAbsorbed > 0) {
          rig?.setAnimationState('hit');
        }
        if (targetRect) {
          if (event.hullDamage > 0) {
            this.vfx.spawnPopup(
              targetRect.centerX,
              targetRect.centerY - 12,
              `-${event.hullDamage} HULL`,
              0xfca5a5,
            );
            this.particles.spawnDirtPlume(
              targetRect.centerX,
              targetRect.centerY,
              event.hullDamage >= 6,
            );
            // Heavy impact camera trauma + 50ms hitstop
            if (event.hullDamage >= 6) {
              this.camera.addTrauma(0.55, 50);
              this.particles.stampScorchDecal(
                targetRect.centerX,
                targetRect.centerY,
                14,
              );
            } else {
              this.camera.addTrauma(0.25, 0);
            }
          }
          if (event.shieldAbsorbed > 0) {
            this.vfx.spawnPopup(
              targetRect.centerX,
              targetRect.centerY + 4,
              `SHD -${event.shieldAbsorbed}`,
              0x7dd3fc,
            );
          }
          if (
            event.hullDamage === 0 &&
            event.shieldAbsorbed === 0 &&
            event.armorBlocked > 0
          ) {
            this.vfx.spawnPopup(
              targetRect.centerX,
              targetRect.centerY,
              `BLOCKED (${event.armorBlocked} ARM)`,
              0xd6d3d1,
            );
          }
        }
        break;
      }

      case 'CARGO_LOST': {
        const rect = findTileRect(
          this.layout,
          'PLAYER',
          event.coord.lane,
          event.coord.row,
        );
        this.camera.addTrauma(0.75, 50);
        if (rect) {
          this.vfx.spawnPopup(
            rect.centerX,
            rect.centerY - 20,
            `-${event.amount} CARGO!`,
            0xfbbf24,
          );
        }
        break;
      }

      case 'STATUS_APPLIED': {
        const rect = findTileRect(
          this.layout,
          event.targetSide,
          event.coord.lane,
          event.coord.row,
        );
        if (rect) {
          this.vfx.spawnPopup(
            rect.centerX,
            rect.centerY - 8,
            `+${event.statusId}`,
            0xd8b4fe,
          );
        }
        break;
      }

      case 'SHIELD_GAINED': {
        const rect = findTileRect(
          this.layout,
          event.targetSide,
          event.coord.lane,
          event.coord.row,
        );
        if (rect) {
          this.vfx.spawnPopup(
            rect.centerX,
            rect.centerY - 8,
            `+${event.amount} SHD`,
            0x7dd3fc,
          );
        }
        break;
      }

      case 'UNIT_DESTROYED': {
        const rect = findTileRect(
          this.layout,
          event.targetSide,
          event.coord.lane,
          event.coord.row,
        );
        this.camera.addTrauma(0.65, 50);
        if (rect) {
          this.vfx.spawnBlastRing(rect.centerX, rect.centerY, 0xf43f5e, 42);
          this.particles.spawnDirtPlume(rect.centerX, rect.centerY, true);
          this.particles.stampScorchDecal(rect.centerX, rect.centerY, 22);
          this.vfx.spawnPopup(
            rect.centerX,
            rect.centerY - 14,
            'DESTROYED',
            0xfda4af,
          );
        }
        break;
      }

      default:
        break;
    }
  }

  public destroy(): void {
    this.destroyed = true;
    for (const id of this.playbackTimers) {
      window.clearTimeout(id);
    }
    this.playbackTimers = [];
    this.particles.destroy();
    this.vfx.destroy();
    for (const rig of this.rigs.values()) {
      rig.destroy({ children: true });
    }
    this.rigs.clear();
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
