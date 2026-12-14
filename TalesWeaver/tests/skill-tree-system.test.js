'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

const document = { getElementById: () => null };
const context = { document, window: { document } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'js/data-loader.js'), 'utf8'), context);
vm.runInNewContext(fs.readFileSync(path.join(root, 'js/systems/skill-tree-system.js'), 'utf8'), context);
const parseCSV = context.window.TalesWeaverData.parseCSV;
const read = name => fs.readFileSync(path.join(root, 'database', name), 'utf8');
const classes = parseCSV(read('class_mastery.csv'));
const nodes = parseCSV(read('skill_tree.csv'));
const talents = parseCSV(read('character_talents.csv'));
const masteryProgression = parseCSV(read('class_mastery_progression.csv'));
const system = context.window.TalesWeaverSkillTreeSystem.create({
  classes, nodes, talents, masteryProgression, talentProgression: parseCSV(read('character_talent_progression.csv')),
  characterIds: ['boris','lucian','mila','tichiel','maximin','ispin','sivelin','naya']
});

assert.equal(Object.keys(system.classes).length, 8);
assert.equal(Object.keys(system.nodes).length, 208);
assert.equal(Object.keys(system.talents).length, 64);
assert.equal(system.nodesByClass.swordsman.length, 26);
assert.equal(system.talentsByCharacter.boris.length, 8);

let progress = system.createProgress('boris');
assert.equal(system.validateProgress(progress), true);
const missingBuild = JSON.parse(JSON.stringify(progress));
delete missingBuild.classProgress.swordsman.builds;
assert.notEqual(system.validateProgress(missingBuild), true, 'saved class progress must reject missing Build configurations');
const invalidBuildSkill = JSON.parse(JSON.stringify(progress));
invalidBuildSkill.classProgress.swordsman.builds[0].activeSkills = ['not_a_class_skill'];
invalidBuildSkill.classProgress.swordsman.builds[0].activeSkillsConfigured = true;
assert.notEqual(system.validateProgress(invalidBuildSkill), true, 'saved Build rotations must reject unknown or unlearned skills');
assert.equal(progress.classProgress.swordsman.masteryLevel, 1);
assert.equal(progress.classProgress.swordsman.skillPoints, 0);
assert.equal(system.masteryExpRequired(1), 20);
assert.equal(system.masteryExpRequired(100), 0);
const firstMastery = system.applyMasteryExperience(progress, 'swordsman', 19, 200);
assert.equal(firstMastery.ok, true);
assert.equal(firstMastery.progress.classProgress.swordsman.masteryLevel, 1);
assert.equal(firstMastery.progress.classProgress.swordsman.masteryExp, 19);
const secondMastery = system.applyMasteryExperience(firstMastery.progress, 'swordsman', 1, 200);
assert.equal(secondMastery.progress.classProgress.swordsman.masteryLevel, 2);
assert.equal(secondMastery.progress.classProgress.swordsman.skillPoints, 1);
assert.equal(system.validateProgress(secondMastery.progress), true);
const multiMastery = system.applyMasteryExperience(progress, 'swordsman', 1000, 200);
assert.ok(multiMastery.levelsGained > 1, 'large valid awards can advance multiple mastery levels');
assert.equal(system.validateProgress(multiMastery.progress), true);
assert.equal(progress.activeClassId, null, 'a new character must not be assigned a class without player choice');
assert.equal(system.validateProgress(system.normalizeProgress(progress, 'boris')), true);
const wrongCharacter = system.normalizeProgress({ ...progress, characterId: 'lucian' }, 'boris');
assert.equal(wrongCharacter.characterId, 'boris');
assert.equal(wrongCharacter.recovery.originalProgress.characterId, 'lucian',
  'mismatched character progress must be preserved for recovery');

const selected = system.setActiveClass(progress, 'swordsman');
assert.equal(selected.ok, true);
assert.equal(selected.progress.activeClassId, 'swordsman');

const learnedOnce = system.grantMasteryLevel(selected.progress, 'swordsman', 2);
assert.equal(learnedOnce.ok, true);
const investedOnce = system.investNode(learnedOnce.progress, 'swordsman', 'sw_core_01');
assert.equal(investedOnce.ok, true);
const damagedProgress = JSON.parse(JSON.stringify(investedOnce.progress));
damagedProgress.classProgress.swordsman.builds[0].activeSkills = ['missing_skill'];
damagedProgress.classProgress.swordsman.builds[0].activeSkillsConfigured = true;
const recoveredProgress = system.normalizeProgress(damagedProgress, 'boris');
assert.equal(system.validateProgress(recoveredProgress), true,
  'invalid progress must be replaced by a safe playable state');
assert.equal(recoveredProgress.activeClassId, null,
  'unsafe progress must not be used as live gameplay state');
assert.equal(recoveredProgress.recovery.originalProgress.activeClassId, 'swordsman',
  'the original locked class must remain recoverable');
assert.equal(recoveredProgress.recovery.originalProgress.classProgress.swordsman.masteryLevel, 2,
  'the original mastery level must remain recoverable');
assert.equal(recoveredProgress.recovery.originalProgress.classProgress.swordsman.nodeRanks.sw_core_01, 1,
  'the original invested skill rank must remain recoverable');
assert.match(recoveredProgress.recovery.reason, /Build/);
const recoveredAgain = system.normalizeProgress(recoveredProgress, 'boris');
assert.equal(recoveredAgain.recovery.originalProgress.classProgress.swordsman.nodeRanks.sw_core_01, 1,
  'recovery data must survive subsequent normalization and saves');

const restoredPartial = system.restoreRecovery(recoveredProgress, 'boris');
assert.equal(restoredPartial.ok, true,
  'valid sections can be salvaged without reintroducing the invalid section');
assert.equal(restoredPartial.progress.activeClassId, 'swordsman',
  'the permanently selected class must remain locked during partial recovery');
assert.equal(restoredPartial.progress.classProgress.swordsman.nodeRanks.sw_core_01, undefined,
  'invalid class records must not be restored into live state');
assert.equal(restoredPartial.partial, true);
assert.ok(restoredPartial.skippedSections.includes('職業：劍士'));

const intactButOtherClassDamaged = JSON.parse(JSON.stringify(selected.progress));
intactButOtherClassDamaged.classProgress.guardian.builds[0].activeSkills = ['missing_skill'];
intactButOtherClassDamaged.classProgress.guardian.builds[0].activeSkillsConfigured = true;
const partialShell = system.normalizeProgress(intactButOtherClassDamaged, 'boris');
const salvaged = system.restoreRecovery(partialShell, 'boris');
assert.equal(salvaged.ok, true);
assert.equal(salvaged.progress.activeClassId, 'swordsman');
assert.equal(salvaged.progress.classProgress.swordsman.masteryLevel, 1);
assert.equal(salvaged.progress.classProgress.guardian.masteryLevel, 1,
  'invalid class record must fall back to safe defaults');
assert.equal(salvaged.partial, true);
assert.equal(system.validateProgress(salvaged.progress), true,
  'partially recovered progress must remain valid for gameplay');

const recoverableShell = system.createProgress('boris');
recoverableShell.recovery = {
  schemaVersion: 1,
  reason: 'test recovery',
  originalProgress: JSON.parse(JSON.stringify(selected.progress))
};
const restored = system.restoreRecovery(recoverableShell, 'boris');
assert.equal(restored.ok, true, 'valid original progress can be restored');
assert.equal(restored.progress.activeClassId, 'swordsman');
assert.equal(Object.hasOwn(restored.progress, 'recovery'), false,
  'fully successful recovery must clear recovery metadata');
const discarded = system.discardRecovery(recoverableShell);
assert.equal(discarded.ok, true);
assert.equal(Object.hasOwn(discarded.progress, 'recovery'), false,
  'discard action must remove only recovery metadata');
assert.equal(recoverableShell.recovery.reason, 'test recovery',
  'discard must not mutate the input progress object');

const attemptedClassChange = system.setActiveClass(selected.progress, 'guardian');
assert.equal(attemptedClassChange.ok, false, 'a selected class cannot be changed');
assert.match(attemptedClassChange.reason, /無法更改/);
assert.equal(system.setActiveClass(selected.progress, 'swordsman').ok, true, 'reselecting the locked class is harmless');

for (let i = 0; i < 79; i++) {
  const result = system.grantMasteryLevel(progress, 'swordsman', 80);
  assert.equal(result.ok, true);
  progress = result.progress;
}
assert.equal(progress.classProgress.swordsman.masteryLevel, 80);
assert.equal(progress.classProgress.swordsman.skillPoints, 79);

for (let i = 1; i <= 8; i++) {
  const id = 'sw_core_' + String(i).padStart(2, '0');
  const result = system.investNode(progress, 'swordsman', id);
  assert.equal(result.ok, true, 'core node should unlock in sequence: ' + id);
  progress = result.progress;
}
progress.classProgress.swordsman.builds[0].activeSkills = ['cs_sw_core_03'];
progress.classProgress.swordsman.builds[0].activeSkillsConfigured = true;
assert.equal(system.validateProgress(progress), true,
  'indexed validation must accept a learned active skill belonging to the class');
progress.classProgress.swordsman.builds[0].activeSkills = ['not_a_class_skill'];
assert.notEqual(system.validateProgress(progress), true,
  'indexed validation must reject unknown skills');
progress.classProgress.swordsman.builds[0].activeSkills = ['cs_sw_core_03'];
assert.equal(system.canInvest(progress, 'swordsman', 'sw_a_01').ok, true);
for (let i = 1; i <= 8; i++) {
  const id = 'sw_a_' + String(i).padStart(2, '0');
  const result = system.investNode(progress, 'swordsman', id);
  assert.equal(result.ok, true, 'branch A node should unlock in sequence: ' + id);
  progress = result.progress;
}
const ultimateA = system.investNode(progress, 'swordsman', 'sw_ult_a');
assert.equal(ultimateA.ok, true);
progress = ultimateA.progress;
for (let i = 1; i <= 8; i++) {
  const id = 'sw_b_' + String(i).padStart(2, '0');
  const result = system.investNode(progress, 'swordsman', id);
  assert.equal(result.ok, false, 'branch B must be blocked after selecting branch A: ' + id);
  if (i === 1) assert.match(result.reason, /A\/B 專精/);
}
assert.equal(system.investNode(progress, 'swordsman', 'sw_ult_b').ok, false);
assert.equal(system.validateProgress(progress), true,
  'a save with one complete specialization branch must remain valid');

const legacyMixedBranch = JSON.parse(JSON.stringify(progress));
legacyMixedBranch.classProgress.swordsman.nodeRanks.sw_b_01 = 1;
legacyMixedBranch.classProgress.swordsman.skillPoints -= 1;
assert.match(system.validateProgress(legacyMixedBranch), /A\/B 專精分支不可同時投資/,
  'save validation must reject legacy data containing both specialization branches');
const migratedMixedBranch = system.normalizeProgress(legacyMixedBranch, 'boris');
assert.equal(system.validateProgress(migratedMixedBranch), true,
  'legacy mixed-branch saves must migrate into a valid state');
assert.equal(migratedMixedBranch.classProgress.swordsman.nodeRanks.sw_core_08, 1,
  'legacy migration must preserve core investments');
assert.equal(migratedMixedBranch.classProgress.swordsman.nodeRanks.sw_a_01, undefined,
  'legacy migration must refund specialization A investments');
assert.equal(migratedMixedBranch.classProgress.swordsman.nodeRanks.sw_b_01, undefined,
  'legacy migration must refund specialization B investments');
assert.equal(migratedMixedBranch.classProgress.swordsman.skillPoints,
  legacyMixedBranch.classProgress.swordsman.skillPoints + 10,
  'legacy migration must refund all points invested in both branches');

const beforeResetPoints = progress.classProgress.swordsman.skillPoints;
const reset = system.resetClassTree(progress, 'swordsman');
assert.equal(reset.ok, true);
assert.equal(reset.refunded, 17);
assert.equal(reset.progress.classProgress.swordsman.skillPoints, beforeResetPoints + 17);
assert.deepEqual(Object.keys(reset.progress.classProgress.swordsman.nodeRanks), []);
progress = reset.progress;

for (let i = 1; i <= 8; i++) {
  const id = 'sw_core_' + String(i).padStart(2, '0');
  const result = system.investNode(progress, 'swordsman', id);
  assert.equal(result.ok, true, 'core node should be reusable after specialization reset: ' + id);
  progress = result.progress;
}
for (let i = 1; i <= 8; i++) {
  const id = 'sw_b_' + String(i).padStart(2, '0');
  const result = system.investNode(progress, 'swordsman', id);
  assert.equal(result.ok, true, 'branch B should be selectable after full reset: ' + id);
  progress = result.progress;
}
const ultimateB = system.investNode(progress, 'swordsman', 'sw_ult_b');
assert.equal(ultimateB.ok, true, 'branch B ultimate should unlock when branch B is selected');
progress = ultimateB.progress;
assert.equal(system.investNode(progress, 'swordsman', 'sw_a_01').ok, false,
  'branch A must be blocked after selecting branch B');
assert.equal(system.validateProgress(progress), true);

const beforeSecondResetPoints = progress.classProgress.swordsman.skillPoints;
const secondReset = system.resetClassTree(progress, 'swordsman');
assert.equal(secondReset.ok, true);
assert.equal(secondReset.refunded, 17);
assert.equal(secondReset.progress.classProgress.swordsman.skillPoints, beforeSecondResetPoints + 17);
progress = secondReset.progress;

for (let i = 0; i < 5; i++) {
  const result = system.investNode(progress, 'swordsman', 'sw_core_01');
  assert.equal(result.ok, true);
  progress = result.progress;
}
assert.equal(system.investNode(progress, 'swordsman', 'sw_core_01').ok, false);
assert.equal(system.validateProgress(progress), true);

for (const classId of Object.keys(system.classes)) {
  const classNodes = system.nodesByClass[classId];
  const coreNodes = classNodes.filter(node => node.branchId === 'core').sort((a, b) => a.sortOrder - b.sortOrder);
  const branchA = classNodes.filter(node => node.branchId === 'a').sort((a, b) => a.sortOrder - b.sortOrder)[0];
  const branchB = classNodes.filter(node => node.branchId === 'b').sort((a, b) => a.sortOrder - b.sortOrder)[0];
  for (const [first, blocked] of [[branchA, branchB], [branchB, branchA]]) {
    let probe = system.createProgress('boris');
    probe.classProgress[classId].masteryLevel = 100;
    probe.classProgress[classId].skillPoints = 99;
    for (const node of coreNodes) {
      const result = system.investNode(probe, classId, node.id);
      assert.equal(result.ok, true, classId + ' core prerequisite should unlock: ' + node.id);
      probe = result.progress;
    }
    const selected = system.investNode(probe, classId, first.id);
    assert.equal(selected.ok, true, classId + ' should allow first specialization: ' + first.id);
    const rejected = system.investNode(selected.progress, classId, blocked.id);
    assert.equal(rejected.ok, false, classId + ' must reject opposite specialization: ' + blocked.id);
    assert.match(rejected.reason, /A\/B 專精/);
  }
}

const legacyTalentSave=system.createProgress('boris');delete legacyTalentSave.characterTalentProgress.earnedPoints;
const legacyTalentProgress=system.normalizeProgress(legacyTalentSave,'boris',25);
const missingTalentProgress=system.normalizeProgress(null,'boris',25);
assert.equal(missingTalentProgress.characterTalentProgress.points,2,'legacy save without per-character skill progress must still receive milestone talent points');
assert.equal(legacyTalentProgress.characterTalentProgress.earnedPoints,2,'legacy character save at Lv.25 must receive two milestone talent points');
assert.equal(legacyTalentProgress.characterTalentProgress.points,2,'legacy unspent talent points must be migrated without loss');
let milestone=system.createProgress('boris');
const beforeMilestone=system.grantTalentPoints(milestone,9);
assert.equal(beforeMilestone.pointsGranted,0,'no talent points are awarded before the first level milestone');
milestone=system.grantTalentPoints(milestone,10).progress;
assert.equal(milestone.characterTalentProgress.points,1);
assert.equal(milestone.characterTalentProgress.earnedPoints,1);
assert.equal(system.grantTalentPoints(milestone,10).pointsGranted,0,'repeated level checks must not duplicate talent points');
milestone=system.grantTalentPoints(milestone,20).progress;
assert.equal(milestone.characterTalentProgress.points,2);
assert.equal(system.validateProgress(milestone),true);
const resetTalents=system.resetTalentTree(milestone);
assert.equal(resetTalents.ok,true);
assert.equal(resetTalents.refunded,0);
assert.equal(resetTalents.progress.characterTalentProgress.earnedPoints,2);
assert.equal(system.validateProgress(resetTalents.progress),true);

const talentProgress = system.createProgress('boris', 'swordsman');
talentProgress.characterTalentProgress.points = 2;
talentProgress.characterTalentProgress.earnedPoints = 2;
const talentA1 = system.investTalent(talentProgress, 10, 'boris_talent_a_01');
assert.equal(talentA1.ok, true);
const talentA2 = system.investTalent(talentA1.progress, 10, 'boris_talent_a_02');
assert.equal(talentA2.ok, true);
assert.equal(talentA2.progress.characterTalentProgress.points, 0);
assert.equal(system.investTalent(talentA2.progress, 10, 'boris_talent_a_03').ok, false);
const talentReset=system.resetTalentTree(talentA2.progress);
assert.equal(talentReset.ok,true);
assert.equal(talentReset.refunded,2);
assert.equal(talentReset.progress.characterTalentProgress.points,2);
assert.deepEqual(Object.keys(talentReset.progress.characterTalentProgress.nodeRanks),[]);
assert.equal(talentReset.progress.characterTalentProgress.earnedPoints,2);
assert.equal(system.validateProgress(talentReset.progress),true);

const invalidPrerequisite = JSON.parse(JSON.stringify(progress));
invalidPrerequisite.classProgress.swordsman.nodeRanks.sw_core_02 = 1;
assert.notEqual(system.validateProgress(invalidPrerequisite), true);
const invalidBudget = JSON.parse(JSON.stringify(progress));
invalidBudget.classProgress.swordsman.skillPoints += 1;
assert.notEqual(system.validateProgress(invalidBudget), true);
const capped = system.grantMasteryLevel({ ...progress, classProgress: {
  ...progress.classProgress, swordsman: { ...progress.classProgress.swordsman, masteryLevel: 100, skillPoints: 99 - system.investedCost('swordsman', progress.classProgress.swordsman.nodeRanks) }
}}, 'swordsman');
assert.equal(capped.ok, false);

const badNodes = nodes.concat([{ ...nodes[0], node_id: nodes[0].node_id }]);
assert.throws(() => context.window.TalesWeaverSkillTreeSystem.create({
  classes, nodes: badNodes, talents, masteryProgression, talentProgression: parseCSV(read('character_talent_progression.csv')),
  characterIds: ['boris','lucian','mila','tichiel','maximin','ispin','sivelin','naya']
}), /無效或重複/);

console.log('Skill tree system checks passed: 8 classes, 208 class nodes, 64 character talents, mastery, unlocks, exclusivity, reset and validation.');
