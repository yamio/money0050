'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = global;
require('../js/systems/monster-affix-system.js');
const root = path.resolve(__dirname, '../database');
function csv(name) {
  const source = fs.readFileSync(path.join(root, name), 'utf8').replace(/^\uFEFF/, '').trim();
  const rows = []; let row = [], value = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(value); value = ''; }
    else if (c === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
    else if (c !== '\r') value += c;
  }
  row.push(value); rows.push(row);
  const headers = rows.shift();
  return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(headers.map((h,i)=>[h,r[i] ?? ''])));
}
const affixes = csv('monster_affixes.csv');
const effects = csv('monster_affix_effects.csv');
const rules = csv('monster_affix_rules.csv');
const compatibility = csv('monster_affix_compatibility.csv');
const monsters = csv('monsters.csv');
const generator = TalesWeaverMonsterAffixSystem.create({ affixes, effects, rules, compatibility });
const source = monsters.find(row => String(row.monster_type).toUpperCase() !== 'BOSS');
const monster = {
  id: source.monster_id, level: Number(source.level), hp: Number(source.hp),
  atk: Number(source.atk), def: Number(source.def), matk: Number(source.matk),
  mdef: Number(source.mdef), dex: Number(source.dex), agi: Number(source.agi),
  exp: Number(source.exp), goldMin: Number(source.gold_min), goldMax: Number(source.gold_max),
  monsterType: source.monster_type
};
const first = generator.generate(monster, { seed: 987654321, mapLevel: 88 });
const second = generator.generate(monster, { seed: 987654321, mapLevel: 88 });
assert.deepEqual(first, second, 'same seed must generate identical rank, affixes and stats');
assert.ok(first.stats.hp >= 1 && first.stats.atk >= 0);
assert.ok(first.affixIds.length <= 5);
assert.equal(new Set(first.affixIds).size, first.affixIds.length);
for (const rule of compatibility.filter(r => ['exclusive_pair','same_effect_family'].includes(r.rule_type))) {
  assert.ok(!(first.affixIds.includes(rule.affix_a_id) && first.affixIds.includes(rule.affix_b_id)),
    'incompatible affix pair selected: ' + rule.rule_id);
}
const boss = generator.generate({ ...monster, id: 'test_boss', monsterType: 'BOSS' }, { seed: 1, mapLevel: 88 });
assert.equal(boss.rankId, 'boss');
assert.deepEqual(boss.affixIds, []);
console.log('Monster affix generator tests passed.');
