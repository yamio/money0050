'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function readCsv(name) {
  const source = fs.readFileSync(path.join(__dirname, '../database', name), 'utf8').trim();
  const [header, ...lines] = source.split(/\r?\n/);
  const keys = header.split(',');
  return lines.filter(Boolean).map(line => {
    const values = line.split(',');
    return Object.fromEntries(keys.map((key, index) => [key, values[index] ?? '']));
  });
}

const maps = readCsv('maps.csv');
const monsters = readCsv('monsters.csv');
const start = maps.findIndex(map => map.map_id === 'crystalcave');
assert.notEqual(start, -1, 'Crystal Cave must exist in map data');

const affectedIds = new Set(maps.slice(start).flatMap(map => [
  ...map.monster_ids.split(';').filter(Boolean),
  map.boss_id
].filter(Boolean)));
const byId = new Map(monsters.map(monster => [monster.monster_id, monster]));
const combatStats = ['hp', 'atk', 'def', 'matk', 'mdef', 'dex', 'agi'];

assert.equal(affectedIds.size, 98, 'Crystal Cave onward should cover 98 unique monsters and bosses');
for (const id of affectedIds) {
  const monster = byId.get(id);
  assert.ok(monster, 'missing monster definition: ' + id);
  for (const stat of combatStats) {
    assert.ok(Number.isFinite(Number(monster[stat])), id + ' must have numeric ' + stat);
    assert.ok(Number(monster[stat]) >= 0, id + ' must not have negative ' + stat);
  }
}

assert.deepEqual(
  combatStats.map(stat => Number(byId.get('mon_crystal_bug')[stat])),
  [2800, 35, 3, 0, 2, 16, 13],
  'Crystal Cave regular monster combat stats should be reduced by 20% (nearest integer)'
);
assert.deepEqual(
  combatStats.map(stat => Number(byId.get('crystal_colossus')[stat])),
  [49600, 77, 8, 0, 3, 26, 26],
  'Crystal Cave boss combat stats should be reduced by 20% (nearest integer)'
);
assert.deepEqual(
  combatStats.map(stat => Number(byId.get('eternal_core')[stat])),
  [814258, 184, 41, 212, 33, 160, 160],
  'final-map boss combat stats should be reduced by 20% (nearest integer)'
);
assert.equal(Number(byId.get('mon_crystal_bug').exp), 290, 'EXP must remain unchanged');
assert.equal(Number(byId.get('mon_crystal_bug').gold_min), 55, 'gold must remain unchanged');
assert.equal(Number(byId.get('mon_jelly_chicken').hp), 110, 'maps before Crystal Cave must remain unchanged');
console.log('Crystal Cave onward monster strength tests passed.');
