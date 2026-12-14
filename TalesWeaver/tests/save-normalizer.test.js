'use strict';
const assert = require('node:assert/strict');
global.window = global;
require('../js/core/save-normalizer.js');
const defaults = {
  character: 'boris', startingType: 0, characterSelectionLocked: false, level: 1, exp: 0, gold: 50, kills: 0,
  statPoints: 0, stats: { stab: 3, hack: 4, dex: 1, agi: 1, int: 1, mr: 2, def: 3 },
  weapon: 0, potions: 5, map: 'test_map', skill: 'slash', autoBattle: true,
  inventory: {}, equipment: { weapon: null }, equipmentInstances: null,
  combatStats: { damageDealt: 0, dpsDamageDealt: 0, damageTaken: 0, healing: 0, combatTimeMs: 0, kills: 0, goldEarned: 0, goldFees: 0, expGained: 0, lootItems: 0, potionsUsed: 0 }, currentCombatStats: { damageDealt: 0, dpsDamageDealt: 0, damageTaken: 0, healing: 0, combatTimeMs: 0, kills: 0, goldEarned: 0, goldFees: 0, expGained: 0, lootItems: 0, potionsUsed: 0 },
  focusKillsRemaining: 0, classSkillCooldowns: {}, classSkillTurn: 0, classGuardTurns: 0, classGuardRate: 0, lastSeen: Date.now(), currentHp: null, currentSp: null, currentMp: null,
  foeIndex: null, enemyHp: null, monsterInstance: null, attackRemainder: 0,
  currentEnemyKind: 'normal', bossId: null, bossTurn: 0, bossPhase: 1, bossBleedTurns: 0,
  bossClears: [], bossCooldowns: {}, mapsVisited: ['test_map'], activeQuestId: null,
  questProgress: 0, completedQuests: 0, completedQuestIds: [], dailyQuestCompletions: {},
  dailyQuestDay: '', craftedCount: 0, bossKills: 0, achievementsUnlocked: [],
  skillProgressByCharacter: { boris: { schemaVersion: 1, characterId: 'boris', marker: 'fresh' } }
};
const safeInt = (value, fallback, min, max) => Number.isSafeInteger(Number(value))
  ? Math.max(min, Math.min(max, Number(value))) : fallback;
const normalizer = TalesWeaverSaveNormalizer.createSaveNormalizer({
  SAVE_VERSION: 3, defaults, characters: { boris: { starts: [{}] } },
  statsFromStart: () => ({ ...defaults.stats }), safeInt,
  isRecord: value => value !== null && typeof value === 'object' && !Array.isArray(value),
  maps: [{ id: 'test_map', requirement: 1, foes: [], boss: { id: 'test_boss' } }],
  itemDefinitions: {
    sword: { equipSlot: 'weapon' }, armor: { equipSlot: 'armor' }
  }, itemIdByName: {}, equipmentSlots: [['weapon', '武器'], ['armor', '防具']],
  emptyEquipment: () => ({ weapon: null, armor: null }), economyConfig: { weapon_upgrade_cap: 30 },
  skillsById: { slash: { duration: 0 } },
  questDefinitions: [
    { id: 'quest_a', amount: 5, repeatable: true },
    { id: 'quest_b', amount: 2, repeatable: false }
  ],
  achievementDefinitions: [{ id: 'ach_a' }],
  skillTreeSystem: { normalizeProgress: (saved, characterId) => saved && saved.characterId === characterId
    ? { ...saved } : { schemaVersion: 1, characterId, marker: 'fresh' } }
});
const normalized = normalizer.normalize({
  character: 'boris', startingType: 0, level: 150, exp: 123, gold: 10,
  stats: { ...defaults.stats }, map: 'test_map', skill: 'slash'
});
assert.equal(normalized.level, 150, 'normalizer must preserve a valid level 150 save');
assert.equal(normalized.exp, 123, 'normalizer must preserve EXP below the level 200 cap');
assert.equal(normalized.skillProgressByCharacter.boris.marker, 'fresh', 'legacy saves receive initialized skill progress');
assert.equal(normalized.characterSelectionLocked, false, 'new or explicitly unlocked saves remain eligible for initial character selection');
const combatState = normalizer.normalize({
  character: 'boris', level: 10, gold: 10,
  classSkillCooldowns: { cs_sw_core_03: 7, invalid: -1, bad: 1.5 },
  classSkillTurn: 5, classGuardTurns: 1, classGuardRate: 0.35,
  combatStats: { damageDealt: 12345, damageTaken: 4567, healing: 890 },
  currentCombatStats: { damageDealt: 1200, damageTaken: 300, healing: 150 },
  combatEncounterSerial: 12, currentCombatTargetKey: '12|test_map|slime'
});
assert.deepEqual(combatState.classSkillCooldowns, { cs_sw_core_03: 7 }, 'class skill cooldowns must survive save normalization while invalid entries are discarded');
assert.equal(combatState.classSkillTurn, 5, 'class skill turn must survive save normalization');
assert.equal(combatState.classGuardTurns, 1, 'pending class guard state must survive save normalization');
assert.equal(combatState.classGuardRate, 0.35, 'class guard strength must survive save normalization');
assert.deepEqual(combatState.combatStats, { damageDealt: 12345, damageTaken: 4567, healing: 890 }, 'lifetime combat statistics must survive save normalization');
assert.deepEqual(combatState.currentCombatStats, { damageDealt: 1200, damageTaken: 300, healing: 150 }, 'current encounter statistics must survive save normalization');
assert.equal(combatState.combatEncounterSerial, 12, 'encounter serial must survive save normalization');
assert.equal(combatState.currentCombatTargetKey, '12|test_map|slime', 'current encounter identity must survive save normalization');
const equipmentInstances = normalizer.normalize({
  character: 'boris', level: 10, gold: 10,
  equipment: { weapon: 'duplicate-id', armor: 'armor-instance' },
  equipmentInstances: [
    { instanceId: 'duplicate-id', equipmentId: 'sword' },
    { instanceId: 'duplicate-id', equipmentId: 'armor' },
    { instanceId: 'armor-instance', equipmentId: 'armor' }
  ]
});
assert.equal(equipmentInstances.equipment.weapon, 'duplicate-id', 'the first valid duplicate instance ID must retain Array.find semantics');
assert.equal(equipmentInstances.equipment.armor, 'armor-instance', 'indexed equipment lookup must resolve the matching equipment slot');
const locked = normalizer.normalize({ character: 'boris', startingType: 0, characterSelectionLocked: true, level: 10, gold: 10 });
assert.equal(locked.characterSelectionLocked, true, 'the character and starting type lock must survive save normalization');
const retained = normalizer.normalize({ character: 'boris', level: 10, gold: 10, skillProgressByCharacter: { boris: { schemaVersion: 1, characterId: 'boris', marker: 'retained' } } });
assert.equal(retained.skillProgressByCharacter.boris.marker, 'retained', 'valid per-character skill progress must survive normalization');
const repaired = normalizer.normalize({ character: 'boris', level: 10, gold: 10, skillProgressByCharacter: { boris: { schemaVersion: 1, characterId: 'lucian', marker: 'wrong-character' } } });
assert.equal(repaired.skillProgressByCharacter.boris.marker, 'fresh', 'invalid skill progress resets only its own character substate');
const indexedDefinitions = normalizer.normalize({
  character: 'boris', level: 10, gold: 10, map: 'test_map',
  bossClears: ['test_boss', 'invalid_boss', 'test_boss'],
  bossCooldowns: { test_boss: 100, invalid_boss: 200 },
  mapsVisited: ['test_map', 'invalid_map', 'test_map'],
  activeQuestId: 'quest_a', questProgress: 4,
  completedQuestIds: ['quest_b', 'invalid_quest', 'quest_b'],
  dailyQuestCompletions: { quest_a: 2, quest_b: 3, invalid_quest: 1 },
  achievementsUnlocked: ['ach_a', 'invalid_achievement', 'ach_a']
});
assert.deepEqual(indexedDefinitions.bossClears, ['test_boss'], 'boss clear IDs must retain only defined bosses and remain unique');
assert.deepEqual(indexedDefinitions.bossCooldowns, { test_boss: 100 }, 'boss cooldowns must retain only defined bosses');
assert.deepEqual(indexedDefinitions.mapsVisited, ['test_map'], 'visited maps must retain only defined maps and remain unique');
assert.equal(indexedDefinitions.activeQuestId, 'quest_a', 'active quest lookup must preserve valid quest IDs');
assert.equal(indexedDefinitions.questProgress, 4, 'quest progress must use the matching quest definition');
assert.deepEqual(indexedDefinitions.completedQuestIds, ['quest_b'], 'completed quest IDs must retain only defined quests and remain unique');
assert.deepEqual(indexedDefinitions.dailyQuestCompletions, { quest_a: 2 }, 'daily completion counts must retain only repeatable quests');
assert.deepEqual(indexedDefinitions.achievementsUnlocked, ['ach_a'], 'unlocked achievements must retain only defined IDs and remain unique');

const maxed = normalizer.normalize({
  character: 'boris', startingType: 0, level: 200, exp: 999, gold: 10,
  stats: { ...defaults.stats }, map: 'test_map', skill: 'slash'
});
assert.equal(maxed.level, 200);
assert.equal(maxed.exp, 0, 'level 200 must not retain overflow EXP');
console.log('Save normalizer level 200 tests passed.');
