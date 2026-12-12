'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = global;
require('../js/systems/equipment-system.js');
require('../js/systems/equipment-affix-effect-system.js');
const base = path.resolve(__dirname, '../database');
function csv(name) {
  const lines = fs.readFileSync(path.join(base, name), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = lines.shift().split(',');
  return lines.map(line => {
    const cells = line.split(',');
    return Object.fromEntries(headers.map((key, i) => [key, cells[i] || '']));
  });
}
assert.equal(csv('equipment_quality.csv').length, 6);
assert.ok(csv('equipment_affixes.csv').length >= 1200, 'equipment affixes must include tier variants');
const affixRows=csv('equipment_affixes.csv');
assert.equal(new Set(affixRows.map(row=>row.family_id)).size,250,'equipment affix database must contain exactly 250 base families');
assert.equal(new Set(affixRows.map(row=>row.name.replace(/ (I|II|III|IV|V)$/,''))).size,250,'all 250 affix family names must be unique');
assert.equal(new Set(affixRows.filter(row=>row.family_id.startsWith('legacy_')).map(row=>row.family_id)).size,23,'all 23 legacy families must remain distinct');
for(const family of new Set(affixRows.map(row=>row.family_id).filter(id=>!id.startsWith('legacy_'))))assert.equal(affixRows.filter(row=>row.family_id===family).length,5,'new affix family must have five tier variants: '+family);
assert.ok(csv('equipment_affix_pools.csv').length>10000,'equipment affix pools must cover all slots');
assert.equal(csv('equipment_quality.csv').filter(row => Number(row.min_level) >= 150).length, 1);
assert.equal(csv('upgrade_rates.csv').length, 30);
const system = TalesWeaverEquipmentSystem.create({
  qualities: csv('equipment_quality.csv'),
  affixes: csv('equipment_affixes.csv'),
  pools: csv('equipment_affix_pools.csv'),
  upgrades: csv('upgrade_rates.csv'),
  protection: csv('upgrade_protection.csv'),
  durability: csv('durability.csv')
});
const definitions = Object.fromEntries(csv('items.csv').map(row => [row.item_id, {
  item_id: row.item_id, equipSlot: row.category === '武器' ? 'weapon' : null
}]));
const definition = { item_id: 'test_blade', equipSlot:'weapon', atk: 10 };
const common = system.createInstance(definition, {
  instanceId: 'test-common', quality: 'common', affixes: [], upgradeLevel: 0
});
assert.equal(system.validateInstance(common, { test_blade: definition }), true);
assert.equal(system.calculateStats(definition, common).atk, 10);
const upgraded = { ...common, upgradeLevel: 10 };
assert.equal(system.calculateStats(definition, upgraded).atk, 15);
const damaged = { ...common, durability: 0 };
assert.deepEqual(system.calculateStats(definition, damaged), {});
const repaired = system.repair(damaged);
assert.equal(repaired.durability, 100);
const generated = system.generateInstance(definition, {
  instanceId: 'test-generated', level: 40, random: () => .9
});
assert.equal(system.validateInstance(generated, { test_blade: definition }), true);
assert.ok(generated.affixes.length >= 2);
assert.ok(generated.affixes.every(id=>csv('equipment_affix_pools.csv').some(row=>row.affix_id===id&&row.slot==='weapon')),'generated affixes must belong to the equipment slot pools');
assert.equal(new Set(generated.affixes.map(id => system.getAffix(id).stat)).size, generated.affixes.length, 'generated affixes must not repeat the same stat');
const lowLevel = system.generateInstance(definition, { instanceId: 'low-level', level: 1, random: () => .999 });
assert.ok(['common','uncommon'].includes(lowLevel.quality), 'level 1 cannot roll rare or higher quality');
const endgame = system.generateInstance(definition, { instanceId: 'endgame', level: 180, random: () => .999 });
assert.equal(endgame.quality, 'mythic', 'level 180 can roll mythic quality');
const success = system.attemptUpgrade({ ...common, upgradeLevel: 0 }, { random: () => 0 });
assert.equal(success.success, true);
assert.equal(success.instance.upgradeLevel, 1);
const destroyInput = { ...common, upgradeLevel: 5 };
let destructionRolls = [.999, 0];
const destroyed = system.attemptUpgrade(destroyInput, { random: () => destructionRolls.shift() ?? 0 });
assert.equal(destroyed.destroyed, true);
const belowConditionalButAboveActual = system.attemptUpgrade(destroyInput, {
  random: (() => { const rolls = [.999, .005]; return () => rolls.shift() ?? .005; })()
});
assert.equal(belowConditionalButAboveActual.destroyed, false, 'destruction chance must include failure probability');
assert.equal(belowConditionalButAboveActual.instance.upgradeLevel, 4);
const protectedInput = { ...common, upgradeLevel: 5 };
let rolls = [.999, 0];
const protectedResult = system.attemptUpgrade(protectedInput, {
  protectionId: 'basic_seal', random: () => rolls.shift() ?? 0
});
assert.equal(protectedResult.destroyed, false);
assert.equal(protectedResult.instance.upgradeLevel, 4);
assert.equal(system.maxUpgrade, 30);

const percentAffix = system.createInstance(definition, {
  instanceId: 'test-percent-affix', quality: 'rare', affixes: ['crit_rate'], upgradeLevel: 0
});
assert.equal(system.calculateStats(definition, percentAffix).critPct, 0.02,
  'percentage affixes must contribute percentage-point values to ratio stats');
assert.throws(() => TalesWeaverEquipmentSystem.create({
  qualities: csv('equipment_quality.csv'),
  affixes: [...csv('equipment_affixes.csv'), {
    affix_id: 'invalid_pct_atk', stat: 'atk', operation: 'pct', value: '0.1'
  }],
  upgrades: csv('upgrade_rates.csv'),
  protection: csv('upgrade_protection.csv'),
  durability: csv('durability.csv')
}), /詞綴運算設定無效/, 'percentage operation must target a percentage stat');
console.log('Equipment system tests passed.');

assert.ok(affixRows.some(row=>row.effect_type==='proc'&&row.trigger==='on_hit'&&row.effect_code==='lifesteal'),'combat affixes must define executable life-steal procs');
assert.ok(affixRows.some(row=>row.effect_type==='proc'&&row.trigger==='on_damage_taken'&&row.effect_code==='damage_reduction'),'defensive affixes must define executable damage reduction procs');
