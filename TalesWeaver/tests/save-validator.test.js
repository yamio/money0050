'use strict';
const assert = require('node:assert/strict');
global.window = global;
require('../js/core/save-validator.js');
const base = { character: 'boris', level: 1, gold: 0 };
const instance = {
  schemaVersion: 1, instanceId: 'eq-test-1', equipmentId: 'gear_test',
  upgradeLevel: 0, durability: 100, maxDurability: 100,
  quality: 'common', affixes: [], gems: []
};
assert.equal(TalesWeaverSaveValidator.validateImport({ ...base, equipmentInstances: [instance] }), true);
assert.equal(TalesWeaverSaveValidator.validateImport({ ...base, level: 200 }), true);
assert.equal(TalesWeaverSaveValidator.validateImport({ ...base, skillProgressByCharacter: { boris: { schemaVersion: 1 } } }), true);
assert.match(TalesWeaverSaveValidator.validateImport({ ...base, skillProgressByCharacter: [] }), /格式無效/);
assert.match(TalesWeaverSaveValidator.validateImport({ ...base, level: 201 }), /等級或金幣/);
assert.match(TalesWeaverSaveValidator.validateImport({ ...base, level: 1.5 }), /等級或金幣/);
assert.match(
  TalesWeaverSaveValidator.validateImport({ ...base, equipmentInstances: [instance, { ...instance }] }),
  /ID 不可重複/
);
const silence = { type: 'silence', remainingMs: 3000, magnitude: .5, carryMs: 0 };
assert.equal(TalesWeaverSaveValidator.validateImport({ ...base, playerStatusEffects: [silence] }), true);
console.log('Save validator tests passed.');
