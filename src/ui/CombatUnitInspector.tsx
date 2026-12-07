import { createPortal } from 'react-dom';
import { ENEMY_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../data';
import {
  formatStatusDecay,
  getEffectiveEnemyArmor,
  getEffectiveUnitArmor,
  getEnemyIntentDamagePreview,
  hasSmokeOnTile,
  ROW_FRONT,
  STATUS_EFFECT_REGISTRY,
  type CombatState,
  type UnitCrossEffectLink,
} from '../engine/combat';
import { ArmorPlateIcon, CargoIcon } from './icons/DieselIcons';
import { STATUS_VISUAL_STYLES, StatusBadge } from './StatusBadge';

interface CombatUnitInspectorProps {
  combat: CombatState;
  target: { side: 'PLAYER' | 'ENEMY'; instanceId: string };
  crossEffects: readonly UnitCrossEffectLink[];
  onClose: () => void;
}

/**
 * Compact touch-friendly tactical inspector showing full unit/enemy stats,
 * effective armor, mod, passive, cargo integrity, active statuses, aura links,
 * and enemy intent details without relying on desktop hover tooltips.
 */
export function CombatUnitInspector({
  combat,
  target,
  crossEffects,
  onClose,
}: CombatUnitInspectorProps) {
  const playerUnit =
    target.side === 'PLAYER'
      ? combat.player_units.find(
          (u) => u.instance_id === target.instanceId && u.current_hull > 0,
        ) ?? null
      : null;
  const enemyUnit =
    target.side === 'ENEMY'
      ? combat.enemy_units.find(
          (e) => e.instance_id === target.instanceId && e.current_hull > 0,
        ) ?? null
      : null;

  if (!playerUnit && !enemyUnit) {
    return null;
  }

  const playerDef = playerUnit ? UNIT_BY_ID.get(playerUnit.unit_id) ?? null : null;
  const enemyDef = enemyUnit ? ENEMY_BY_ID.get(enemyUnit.enemy_id) ?? null : null;
  const mod = playerUnit?.mod_id ? MOD_BY_ID.get(playerUnit.mod_id) ?? null : null;

  const name = playerDef?.name ?? enemyDef?.name ?? target.instanceId;
  const tags = playerDef?.tags ?? enemyDef?.tags ?? [];
  const position = playerUnit?.position ?? enemyUnit!.position;
  const currentHull = playerUnit?.current_hull ?? enemyUnit!.current_hull;
  const maxHull = playerUnit?.max_hull ?? enemyUnit!.max_hull;
  const shield = playerUnit?.shield ?? enemyUnit!.shield;
  const baseArmor = playerUnit?.armor ?? enemyUnit!.armor;
  const effectiveArmor = playerUnit
    ? getEffectiveUnitArmor(combat, playerUnit)
    : getEffectiveEnemyArmor(enemyUnit!);
  const statuses = playerUnit?.status_effects ?? enemyUnit!.status_effects;
  const smoked =
    target.side === 'PLAYER' &&
    hasSmokeOnTile(combat, 'PLAYER', position.lane, position.row);

  const intent = enemyUnit?.current_intent ?? null;
  const intentPreview = enemyUnit
    ? getEnemyIntentDamagePreview(combat, enemyUnit)
    : null;

  const content = (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
    >
      <aside
        data-testid="unit-tactical-inspector"
        role="dialog"
        aria-label={`Inspect ${name}`}
        onClick={(e) => e.stopPropagation()}
        className="panel-riveted rth-touch-scroll max-h-[calc(100dvh-2rem)] w-[min(370px,94vw)] overflow-y-auto rounded-lg border-2 border-amber-500/80 p-3 text-xs text-stone-100 shadow-2xl space-y-2"
      >
        <div className="flex items-start justify-between gap-2 border-b border-stone-700/80 pb-1.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-black uppercase ${
                  target.side === 'PLAYER'
                    ? 'bg-sky-950 text-sky-300 border border-sky-600/70'
                    : 'bg-rose-950 text-rose-300 border border-rose-600/70'
                }`}
              >
                {target.side === 'PLAYER' ? 'League' : 'Raider'}
              </span>
              <h3 className="stencil-heading truncate text-sm font-extrabold text-amber-200">
                {name}
              </h3>
              <span className="font-mono text-[10px] text-stone-400">
                L{position.lane}·{position.row === ROW_FRONT ? 'FRONT' : 'REAR'}
              </span>
            </div>
            {tags.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1 font-mono text-[9px]">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-stone-800 px-1.5 py-0.5 text-stone-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            data-testid="close-unit-inspector-btn"
            onClick={onClose}
            className="shrink-0 rounded border border-stone-700 bg-stone-900 px-2 py-0.5 font-mono text-xs text-stone-300"
          >
            ✕
          </button>
        </div>

        {/* Core Stats Row */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          <span className="rounded border border-rose-700/70 bg-rose-950/50 px-2 py-0.5 font-bold text-rose-100">
            HP {currentHull}/{maxHull}
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-stone-600 bg-stone-900 px-2 py-0.5 font-bold text-stone-100">
            <ArmorPlateIcon className="h-3.5 w-3.5" />
            ARM {effectiveArmor}
            {effectiveArmor !== baseArmor && (
              <span className="text-[10px] text-amber-300">(base {baseArmor})</span>
            )}
          </span>
          {shield > 0 && (
            <StatusBadge statusId="SHIELD" value={shield} />
          )}
          {playerUnit && playerUnit.cargo_assigned > 0 && (
            <span className="inline-flex items-center gap-1 rounded border border-amber-500/80 bg-amber-950/70 px-2 py-0.5 font-bold text-amber-200">
              <CargoIcon className="h-3.5 w-3.5" />
              {playerUnit.cargo_assigned} Cargo
            </span>
          )}
        </div>

        {/* Cargo Integrity Warning */}
        {playerUnit && playerUnit.cargo_assigned > 0 && (
          <div className="rounded border border-amber-700/70 bg-amber-950/35 px-2 py-1 text-[11px] text-amber-200">
            Dropping below{' '}
            <strong>
              {playerUnit.mod_id === 'mod_reinforced_bed' ? '25%' : '50%'}
            </strong>{' '}
            Health destroys 1 Cargo; reaching 0 Health destroys all assigned Cargo.
            Reaching 0 Total Cargo = <strong>INSTANT DEFEAT</strong>.
          </div>
        )}

        {/* Enemy Intent Breakdown */}
        {enemyUnit && intent && intentPreview && (
          <div className="rounded border border-rose-700/70 bg-rose-950/35 p-2 space-y-1">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase text-rose-300">
              <strong>Next Intent</strong>
              {intentPreview.isStunned ? (
                <span className="font-bold text-stone-300">STUNNED (0 DMG)</span>
              ) : (
                <span className="font-bold text-amber-200">
                  {intentPreview.baseDamage > 0
                    ? `${intentPreview.effectiveDamage} DMG${
                        intentPreview.effectiveDamage !== intentPreview.baseDamage
                          ? ` (base ${intentPreview.baseDamage})`
                          : ''
                      }`
                    : intent.action.shield
                      ? `+${intent.action.shield} Shield`
                      : 'Tactical Action'}
                </span>
              )}
            </div>
            <p className="text-[11px] leading-snug text-stone-200">
              {intent.action.description}
            </p>
            {intent.isFlanking && (
              <p className="font-mono text-[10px] text-amber-300">
                Flank Shot: Bypasses front cover (Rigid Doctrine adds +3 bonus damage).
              </p>
            )}
            {intentPreview.isSmokedOut && (
              <p className="font-mono text-[10px] text-stone-300">
                Blocked by Smoke: Direct Fire deals 0 damage.
              </p>
            )}
            {intentPreview.isSuppressed && intentPreview.baseDamage > 0 && (
              <p className="font-mono text-[10px] text-sky-300">
                Suppressed: Outgoing damage halved (50% floor).
              </p>
            )}
          </div>
        )}

        {/* Unit Passive & Mod */}
        {playerDef?.passive_description && (
          <div className="rounded border border-stone-800 bg-stone-900/80 px-2 py-1.5 text-[11px] text-stone-200">
            <strong className="text-amber-300">Passive:</strong>{' '}
            {playerDef.passive_description}
          </div>
        )}
        {mod && (
          <div className="rounded border border-emerald-800/70 bg-emerald-950/30 px-2 py-1.5 text-[11px] text-emerald-200">
            <strong>Mod — {mod.name}:</strong> {mod.description}
          </div>
        )}

        {/* Cross-Effect Links */}
        {crossEffects.length > 0 && (
          <div className="rounded border border-teal-700/70 bg-teal-950/30 px-2 py-1.5 space-y-0.5 text-[11px] text-teal-200">
            <div className="font-mono text-[10px] font-bold uppercase text-teal-300">
              Active Aura / Tactical Links
            </div>
            {crossEffects.map((link) => (
              <div key={`${link.targetInstanceId}-${link.label}`}>
                <strong>{link.label}</strong>{' '}
                <span className="font-mono text-[10px] text-teal-300/80">
                  ({link.direction === 'OUTGOING' ? '→' : '←'} L
                  {link.targetCoord.lane}·
                  {link.targetCoord.row === ROW_FRONT ? 'F' : 'R'})
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Active Status Effects */}
        {(statuses.length > 0 || smoked) && (
          <div className="space-y-1 border-t border-stone-800 pt-1.5">
            <div className="font-mono text-[10px] font-bold uppercase text-stone-400">
              Active Status Effects
            </div>
            {smoked && (
              <div className="rounded border border-stone-700 bg-stone-900/90 px-2 py-1 text-[11px]">
                <strong className={STATUS_VISUAL_STYLES.SMOKE.textClass}>
                  Smoke:
                </strong>{' '}
                {STATUS_EFFECT_REGISTRY.SMOKE.description}{' '}
                <span className="font-mono text-[10px] text-stone-400">
                  ({formatStatusDecay(STATUS_EFFECT_REGISTRY.SMOKE.decay)})
                </span>
              </div>
            )}
            {statuses.map((st) => {
              const def = STATUS_EFFECT_REGISTRY[st.id];
              const vis = STATUS_VISUAL_STYLES[st.id];
              return (
                <div
                  key={st.id}
                  className="rounded border border-stone-800 bg-stone-900/90 px-2 py-1 text-[11px]"
                >
                  <strong className={vis.textClass}>
                    {def.name}
                    {st.stacks ? ` (${st.stacks})` : ''}:
                  </strong>{' '}
                  {def.description}{' '}
                  <span className="font-mono text-[10px] text-stone-400">
                    ({formatStatusDecay(def.decay)})
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );

  if (typeof document === 'undefined') {
    return content;
  }
  return createPortal(content, document.body);
}
