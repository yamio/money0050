'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
const combatSource = fs.readFileSync(path.join(root, 'js/systems/combat-system.js'), 'utf8');
const monsterRuntime = fs.readFileSync(path.join(root, 'js/systems/monster-runtime-system.js'), 'utf8');
const uiSource = fs.readFileSync(path.join(root, 'js/systems/ui-controller.js'), 'utf8');
const characterSource = fs.readFileSync(path.join(root, 'js/systems/character-system.js'), 'utf8');
const affixGeneratorSource = fs.readFileSync(path.join(root, 'js/systems/monster-affix-system.js'), 'utf8');
const rewardSource = fs.readFileSync(path.join(root, 'js/systems/reward-system.js'), 'utf8');
const validator = fs.readFileSync(path.join(root, 'js/core/save-validator.js'), 'utf8');
const normalizer = fs.readFileSync(path.join(root, 'js/core/save-normalizer.js'), 'utf8');
const affixes = fs.readFileSync(path.join(root, 'database/monster_affixes.csv'), 'utf8').replace(/^\uFEFF/, '');
const effects = fs.readFileSync(path.join(root, 'database/monster_affix_effects.csv'), 'utf8').replace(/^\uFEFF/, '');
const rows = effects.trim().split(/\r?\n/).slice(1).map(line => line.split(','));
const codes = new Set(rows.map(row => row[1]));
const required = ["proc_guard_low_hp","proc_regen_per_second","proc_lifesteal","proc_element_fire","proc_slow","proc_weaken_atk","proc_stagger","proc_first_strike","proc_reflect","proc_poison","proc_silence","proc_split_on_death","proc_execute_player","proc_shield_periodic","proc_survive_lethal","proc_element_lightning","proc_weaken_def","proc_freeze","proc_summon_minion","proc_shield_low_hp","proc_haste_window","proc_element_surge","proc_dread_aura","proc_mirror_clone","proc_phase_cataclysm","proc_world_guard","proc_phase_eternal","proc_primal_elements","proc_apocalypse_summon"];
const allRuntimeSources=[main,combatSource,monsterRuntime,characterSource,affixGeneratorSource,rewardSource].join('\n');
const allEffectCodes=[...codes];
assert.equal(allEffectCodes.length,43,'monster affix catalog must define 43 unique runtime effect codes');
for(const code of allEffectCodes){
  assert.ok(allRuntimeSources.includes(code),'effect code has no runtime implementation reference: '+code);
}
assert.equal(new Set(rows.map(row=>row[0])).size,60,'all 60 monster affixes must have one effect definition');
for (const code of required) {
  assert.ok(codes.has(code), 'missing CSV effect ' + code);
  assert.ok(main.includes("'" + code + "'") || combatSource.includes("'" + code + "'") || monsterRuntime.includes("'" + code + "'") || characterSource.includes("'" + code + "'"), 'missing combat integration ' + code);
}
assert.match(combatSource, /tryMonsterSplit\(foe\)/, 'split must intercept lethal damage');
assert.match(combatSource, /equipmentAffixTargetStatusSystem\.advanceTime\(target,ms,foeMaxHp\(target\)\)/, 'monster DOT must advance on elapsed combat time');
assert.match(combatSource, /equipmentAffixTargetStatusSystem\.resolveAction\(target\)/, 'monster controls must be queried without consuming turns');
assert.doesNotMatch(combatSource, /equipmentAffixTargetStatusSystem\.tick\(/, 'monster status duration must not use action-turn ticks');
assert.match(main, /combatSystem\.advanceMonsterStatusEffects\(ms\)/, 'main must route elapsed time to monster statuses');

assert.match(combatSource, /hasPlayerStatus\('silence'\)/, 'silence must block skill casts based on active status presence');
assert.match(combatSource, /hasPlayerStatus\('stun'\)/, 'stun must block player actions even when its magnitude is zero');
assert.match(validator, /'silence'/, 'silence must be accepted by save import validation');
assert.match(normalizer, /'silence'/, 'silence must survive save normalization');
assert.match(combatSource, /summons\.turn % 3/, 'summoned units must deal actual periodic damage');
assert.match(monsterRuntime, /setEnemyHp\(Math\.min\(foeMaxHp\(foe\),getEnemyHp\(\)\+healed\)\)/, 'eternal phase must heal');
assert.match(characterSource, /function magicAttackPower[^{]+\{[^}]*playerStatusMagnitude\('weaken_atk'\)/, 'attack weakening must affect magic too');
assert.ok(main.includes('haste_window') || combatSource.includes('haste_window'), 'timewarp must activate and persist a haste window');
assert.match(uiSource, /active-effect-badge/, 'active monster shields and phases must be visible in battle UI');
assert.match(combatSource, /options\.offline===true&&isOfflineBoss\(\)/, 'offline boss fights must be paused by combat controller');
assert.match(main, /isOfflineBoss: \(\) => Boolean\(currentFoe && currentFoe\.isBoss\)/, 'main must identify offline boss state');
assert.match(main, /simulate\(elapsed, \{ offline: true \}\)/, 'offline settlement must use offline mode');
assert.match(monsterRuntime, /ratio<=\.4&&apocalypse>0/, 'apocalypse summon must honor its 40% HP trigger');
assert.match(main, /pageWasHidden[\s\S]*simulate\(hiddenDuration, \{ offline: true \}\)/, 'background tab catch-up must use offline mode');
const defenseBody = monsterRuntime.slice(monsterRuntime.indexOf('function applyMonsterDefenses'), monsterRuntime.indexOf('function tryMonsterSplit'));
assert.ok(!defenseBody.includes('handlePlayerDefeat()'), 'defeat resolution must occur after incoming damage is fully applied');

const vm = require('node:vm');
const runtimeContext = { window: {}, Math, Number, Object, String };
vm.createContext(runtimeContext);
vm.runInContext(monsterRuntime, runtimeContext);
const defeatState = { playerStatusEffects: [{ type: 'stun' }], gold: 0, level: 1, bossPhase: 1, bossTurn: 0, bossBleedTurns: 0 };
let defeatHp = 0, defeatEnemyHp = 5, clearedSharedStatuses = 0;
const runtime = runtimeContext.window.TalesWeaverMonsterRuntimeSystem.create({
  monstersById: {}, monsterAffixDefinitions: {}, monsterAffixEffectRows: [], monsterAffixRuleRows: [],
  monsterAffixGenerator: {}, state: defeatState, economyConfig: { recovery_fee_rate: 0 },
  getCurrentMap: () => ({}), getCurrentFoe: () => ({ id: 'test-rat', name: '測試怪', hp: 10, isBoss: false }),
  getCurrentMonsterInstance: () => null, setCurrentMonsterInstance: () => {},
  getEnemyHp: () => defeatEnemyHp, setEnemyHp: value => { defeatEnemyHp = value; },
  getCurrentHp: () => defeatHp, setCurrentHp: value => { defeatHp = value; }, maxHp: () => 100,
  clearPlayerStatuses: () => { clearedSharedStatuses++; },
  getPlayerDefeatedThisAction: () => false, setPlayerDefeatedThisAction: () => {},
  getSuppressLog: () => true, setBattleStatus: () => {}, pushLog: () => {}, onRecoveryFee: () => {}
});
assert.equal(runtime.handlePlayerDefeat(), true, 'direct combat defeat must be handled');
assert.equal(clearedSharedStatuses, 1, 'every player defeat must clear the shared status engine');
assert.equal(defeatState.playerStatusEffects.length, 0, 'player defeat must clear persisted status snapshots too');

console.log('Monster affix audit passed: 60 definitions, 43 effect codes, ' + required.length + ' critical proc integrations.');
