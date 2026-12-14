'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

global.window = global;
global.document = { getElementById: () => null };
require('../js/data-loader.js');
require('../js/systems/skill-tree-system.js');
require('../js/core/save-manager.js');
require('../js/core/save-normalizer.js');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, 'database', name), 'utf8');
const parse = TalesWeaverData.parseCSV;
const characters = {
  boris: { starts: [{}] }, lucian: { starts: [{}] }, mila: { starts: [{}] },
  tichiel: { starts: [{}] }, maximin: { starts: [{}] }, ispin: { starts: [{}] },
  sivelin: { starts: [{}] }, naya: { starts: [{}] }
};
const characterIds = Object.keys(characters);
const classIds = parse(read('class_mastery.csv')).map(row => row.class_id);
assert.equal(classIds.length, 8, 'the regression matrix must cover all eight classes');

const tree = TalesWeaverSkillTreeSystem.create({
  classes: parse(read('class_mastery.csv')),
  nodes: parse(read('skill_tree.csv')),
  talents: parse(read('character_talents.csv')),
  masteryProgression: parse(read('class_mastery_progression.csv')),
  talentProgression: parse(read('character_talent_progression.csv')),
  characterIds
});

function createSpecializationProgress(characterId, classId, branchId) {
  let progress = tree.createProgress(characterId);
  const selected = tree.setActiveClass(progress, classId);
  assert.equal(selected.ok, true);
  progress = selected.progress;

  const cap = tree.classes[classId].masteryCap;
  while (progress.classProgress[classId].masteryLevel < cap) {
    const granted = tree.grantMasteryLevel(progress, classId, 200);
    assert.equal(granted.ok, true, classId + ' mastery progression');
    progress = granted.progress;
  }

  const pathNodes = Object.values(tree.nodes)
    .filter(node => node.classId === classId && (node.branchId === 'core' || node.branchId === branchId))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  assert.ok(pathNodes.length > 0, classId + ' ' + branchId + ' specialization nodes');

  for (const node of pathNodes) {
    const invested = tree.investNode(progress, classId, node.id);
    assert.equal(invested.ok, true, classId + '/' + node.id + ': ' + invested.reason);
    progress = invested.progress;
  }

  const data = progress.classProgress[classId];
  const build = data.builds.find(item => item.buildId === data.activeBuildId);
  const activeNode = pathNodes.find(node => node.type === 'active' && node.skillId);
  const passiveNode = pathNodes.find(node => node.type === 'passive');
  assert.ok(activeNode, classId + ' ' + branchId + ' active skill');
  assert.ok(passiveNode, classId + ' ' + branchId + ' passive skill');
  build.activeSkills = [activeNode.skillId];
  build.activeSkillsConfigured = true;
  build.passiveSkills = [passiveNode.id];

  const opposite = branchId === 'a' ? 'b' : 'a';
  const oppositeNode = Object.values(tree.nodes).find(node =>
    node.classId === classId && node.branchId === opposite
  );
  assert.ok(oppositeNode, classId + ' opposite branch exists');
  const rejected = tree.canInvest(progress, classId, oppositeNode.id);
  assert.equal(rejected.ok, false, classId + ' must reject simultaneous A/B specialization');
  assert.ok(rejected.reason.includes('A/B 專精必須互斥'), rejected.reason);

  assert.equal(tree.validateProgress(progress), true, classId + ' ' + branchId + ' valid progress');
  return progress;
}

const expected = [];
for (let index = 0; index < classIds.length; index += 1) {
  const characterId = characterIds[index];
  const classId = classIds[index];
  for (const branchId of ['a', 'b']) {
    expected.push({
      characterId, classId, branchId,
      progress: createSpecializationProgress(characterId, classId, branchId)
    });
  }
}

const defaults = {
  character: 'boris', startingType: 0, characterSelectionLocked: true,
  level: 200, exp: 0, gold: 50, kills: 0, statPoints: 0,
  stats: { stab: 3, hack: 4, dex: 1, agi: 1, int: 1, mr: 2, def: 3 },
  weapon: 0, potions: 5, map: 'test_map', skill: 'slash', autoBattle: true,
  inventory: {}, equipment: { weapon: null }, equipmentInstances: [],
  focusKillsRemaining: 0, classSkillCooldowns: {}, classSkillTurn: 0,
  classGuardTurns: 0, classGuardRate: 0, lastSeen: Date.now(),
  currentHp: null, currentSp: null, currentMp: null, foeIndex: null,
  enemyHp: null, monsterInstance: null, attackRemainder: 0,
  currentEnemyKind: 'normal', bossId: null, bossTurn: 0, bossPhase: 1,
  bossBleedTurns: 0, bossClears: [], bossCooldowns: {}, mapsVisited: ['test_map'],
  activeQuestId: null, questProgress: 0, completedQuests: 0,
  completedQuestIds: [], dailyQuestCompletions: {}, dailyQuestDay: '',
  craftedCount: 0, bossKills: 0, achievementsUnlocked: [],
  skillProgressByCharacter: {}
};
const safeInt = (value, fallback, min, max) =>
  Number.isSafeInteger(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const normalizer = TalesWeaverSaveNormalizer.createSaveNormalizer({
  SAVE_VERSION: 3, defaults, characters, statsFromStart: () => ({ ...defaults.stats }),
  safeInt, isRecord, maps: [{ id: 'test_map', requirement: 1, foes: [], boss: null }],
  itemDefinitions: {}, itemIdByName: {}, equipmentSlots: [['weapon', '武器']],
  emptyEquipment: () => ({ weapon: null }), economyConfig: { weapon_upgrade_cap: 30 },
  skillsById: { slash: { duration: 0 } }, questDefinitions: [],
  achievementDefinitions: [], skillTreeSystem: tree
});

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
}
const storage = new MemoryStorage();
const manager = TalesWeaverSaveManager.createSaveManager(storage, 'save', 'backup');
for (const item of expected) {
  const payload = JSON.stringify({
    ...defaults,
    skillProgressByCharacter: { [item.characterId]: item.progress },
    classSkillCooldowns: { [item.classId + '_' + item.branchId]: 3 },
    classSkillTurn: 12
  });
  assert.equal(manager.write(payload), true);
  const restored = normalizer.normalize(JSON.parse(manager.readPrimary()));
  const progress = restored.skillProgressByCharacter[item.characterId];
  assert.ok(progress, item.characterId + ' restored progress');
  assert.equal(progress.activeClassId, item.classId);
  assert.equal(tree.validateProgress(progress), true, item.classId + '/' + item.branchId + ' restored skill tree');
  const classData = progress.classProgress[item.classId];
  assert.ok(Object.keys(classData.nodeRanks).some(id => tree.nodes[id].branchId === item.branchId));
  assert.equal(classData.builds[0].activeSkillsConfigured, true);
  assert.equal(classData.builds[0].activeSkills.length, 1);
  assert.equal(classData.builds[0].passiveSkills.length, 1);
  assert.equal(restored.classSkillTurn, 12);
}
assert.equal(expected.length, 16, 'all 16 class specialization configurations must be exercised');

console.log('Phase 7 Build regression matrix passed: 8 classes x A/B (16 independent character save round-trips), specialization exclusivity, prerequisites, active/passive Build slots and validation.');
