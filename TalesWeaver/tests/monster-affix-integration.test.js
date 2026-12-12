'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
const validator = fs.readFileSync(path.join(root, 'js/core/save-validator.js'), 'utf8');
const normalizer = fs.readFileSync(path.join(root, 'js/core/save-normalizer.js'), 'utf8');
const affixes = fs.readFileSync(path.join(root, 'database/monster_affixes.csv'), 'utf8').replace(/^\uFEFF/, '');
const effects = fs.readFileSync(path.join(root, 'database/monster_affix_effects.csv'), 'utf8').replace(/^\uFEFF/, '');
const rows = effects.trim().split(/\r?\n/).slice(1).map(line => line.split(','));
const codes = new Set(rows.map(row => row[1]));
const required = [
  'proc_silence','proc_split_on_death','proc_execute_player','proc_shield_periodic',
  'proc_shield_low_hp','proc_element_lightning','proc_element_surge','proc_primal_elements',
  'proc_summon_minion','proc_apocalypse_summon','proc_dread_aura','proc_mirror_clone',
  'proc_phase_cataclysm','proc_phase_eternal','proc_world_guard','proc_haste_window'
];
for (const code of required) {
  assert.ok(codes.has(code), 'missing CSV effect ' + code);
  assert.ok(main.includes("'" + code + "'"), 'missing combat integration ' + code);
}
assert.match(main, /tryMonsterSplit\(foe\)/, 'split must intercept lethal damage');
assert.match(main, /playerStatusMagnitude\('silence'\)/, 'silence must block skill casts');
assert.match(validator, /'silence'/, 'silence must be accepted by save import validation');
assert.match(normalizer, /'silence'/, 'silence must survive save normalization');
assert.match(main, /summons\.turn % 3/, 'summoned units must deal actual periodic damage');
assert.match(main, /enemyHp = Math\.min\(foeMaxHp\(foe\), enemyHp \+ healed\)/, 'eternal phase must heal');
assert.match(main, /function magicAttackPower[^{]+\{[^}]*playerStatusMagnitude\('weaken_atk'\)/, 'attack weakening must affect magic too');
assert.match(main, /haste_window/, 'timewarp must activate and persist a haste window');
console.log('Monster affix combat integration checks passed (' + required.length + ' effects).');
