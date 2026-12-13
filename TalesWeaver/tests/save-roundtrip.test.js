'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const pathLib=require('node:path');
global.window=global;
global.document={getElementById:()=>null};
require('../js/data-loader.js');
require('../js/systems/skill-tree-system.js');
require('../js/core/save-manager.js');
require('../js/core/game-state.js');
require('../js/core/save-normalizer.js');
const root=pathLib.resolve(__dirname,'..'),read=name=>fs.readFileSync(pathLib.join(root,'database',name),'utf8');
const parse=TalesWeaverData.parseCSV;
const characters={boris:{starts:[{}]},lucian:{starts:[{}]},mila:{starts:[{}]},tichiel:{starts:[{}]},maximin:{starts:[{}]},ispin:{starts:[{}]},sivelin:{starts:[{}]},naya:{starts:[{}]}};
const characterIds=Object.keys(characters);
const tree=TalesWeaverSkillTreeSystem.create({
 classes:parse(read('class_mastery.csv')),nodes:parse(read('skill_tree.csv')),
 talents:parse(read('character_talents.csv')),masteryProgression:parse(read('class_mastery_progression.csv')),
 talentProgression:parse(read('character_talent_progression.csv')),
 characterIds
});
const safeInt=(value,fallback,min,max)=>Number.isSafeInteger(Number(value))?Math.max(min,Math.min(max,Number(value))):fallback;
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const defaults={
 character:'boris',startingType:0,characterSelectionLocked:true,level:25,exp:0,gold:50,kills:0,statPoints:0,
 stats:{stab:3,hack:4,dex:1,agi:1,int:1,mr:2,def:3},weapon:0,potions:5,map:'test_map',skill:'slash',autoBattle:true,
 inventory:{},equipment:{weapon:null},equipmentInstances:[],focusKillsRemaining:0,classSkillCooldowns:{},classSkillTurn:0,classGuardTurns:0,classGuardRate:0,
 lastSeen:Date.now(),currentHp:null,currentSp:null,currentMp:null,foeIndex:null,enemyHp:null,monsterInstance:null,attackRemainder:0,
 currentEnemyKind:'normal',bossId:null,bossTurn:0,bossPhase:1,bossBleedTurns:0,bossClears:[],bossCooldowns:{},mapsVisited:['test_map'],
 activeQuestId:null,questProgress:0,completedQuests:0,completedQuestIds:[],dailyQuestCompletions:{},dailyQuestDay:'',
 craftedCount:0,bossKills:0,achievementsUnlocked:[],skillProgressByCharacter:{boris:tree.createProgress('boris')}
};
const normalizer=TalesWeaverSaveNormalizer.createSaveNormalizer({
 SAVE_VERSION:3,defaults,characters,statsFromStart:()=>({...defaults.stats}),safeInt,isRecord,
 maps:[{id:'test_map',requirement:1,foes:[],boss:null}],itemDefinitions:{},itemIdByName:{},
 equipmentSlots:[['weapon','武器']],emptyEquipment:()=>({weapon:null}),economyConfig:{weapon_upgrade_cap:30},
 skillsById:{slash:{duration:0}},questDefinitions:[],achievementDefinitions:[],skillTreeSystem:tree
});
class MemoryStorage{
 constructor(){this.data=new Map();}
 getItem(key){return this.data.has(key)?this.data.get(key):null;}
 setItem(key,value){this.data.set(key,String(value));}
}
const storage=new MemoryStorage(),manager=TalesWeaverSaveManager.createSaveManager(storage,'save','backup');
const progress=tree.createProgress('boris');
let selected=tree.setActiveClass(progress,'swordsman');assert.equal(selected.ok,true);
let mastery=selected.progress;for(let i=0;i<9;i++){const result=tree.grantMasteryLevel(mastery,'swordsman',25);assert.equal(result.ok,true);mastery=result.progress;}
let invested=tree.investNode(mastery,'swordsman','sw_core_01');assert.equal(invested.ok,true);
invested=tree.investNode(invested.progress,'swordsman','sw_core_02');assert.equal(invested.ok,true);
invested=tree.investNode(invested.progress,'swordsman','sw_core_03');assert.equal(invested.ok,true);
const classData=invested.progress.classProgress.swordsman;
classData.builds[0].activeSkills=['cs_sw_core_03'];classData.builds[0].activeSkillsConfigured=true;
invested.progress.characterTalentProgress.points=3;invested.progress.characterTalentProgress.earnedPoints=4;
invested.progress.characterTalentProgress.nodeRanks.boris_talent_a_01=1;
assert.equal(tree.validateProgress(invested.progress),true);
const original={
 ...defaults,
 skillProgressByCharacter:{boris:invested.progress},
 classSkillCooldowns:{cs_sw_core_03:4},classSkillTurn:12,
 level:25,exp:321,inventory:{health_potion:7}
};
const payload=JSON.stringify(original);
assert.equal(manager.write(payload),true);
assert.equal(manager.readPrimary(),payload);
const reloaded=normalizer.normalize(JSON.parse(manager.readPrimary()));
const restored=reloaded.skillProgressByCharacter.boris;
assert.equal(restored.activeClassId,'swordsman');
assert.equal(restored.classProgress.swordsman.masteryLevel,10);
assert.equal(restored.classProgress.swordsman.nodeRanks.sw_core_01,1);
assert.equal(restored.classProgress.swordsman.nodeRanks.sw_core_03,1);
assert.deepEqual(restored.classProgress.swordsman.builds[0].activeSkills,['cs_sw_core_03']);
assert.equal(restored.classProgress.swordsman.builds[0].activeSkillsConfigured,true);
assert.equal(restored.characterTalentProgress.points,3);
assert.equal(restored.characterTalentProgress.earnedPoints,4);
assert.equal(restored.characterTalentProgress.nodeRanks.boris_talent_a_01,1);
assert.deepEqual(reloaded.classSkillCooldowns,{cs_sw_core_03:4});
assert.equal(reloaded.classSkillTurn,12);
assert.equal(reloaded.level,25);
assert.equal(reloaded.exp,321);
assert.equal(tree.validateProgress(restored),true);
const second={...original,gold:99};
manager.write(JSON.stringify(second));
assert.equal(JSON.parse(manager.readBackup()).gold,50,'second save must preserve previous valid snapshot as backup');
const store=TalesWeaverGameState.createStore(reloaded);
const snapshot=store.snapshot();
assert.deepEqual(snapshot.skillProgressByCharacter.boris.classProgress.swordsman.nodeRanks,{sw_core_01:1,sw_core_02:1,sw_core_03:1});
assert.equal(snapshot.skillProgressByCharacter.boris.characterTalentProgress.points,3);
console.log('Save round-trip tests passed: class lock, mastery, invested ranks, Build rotation, talent points/ranks, combat cooldowns, level EXP and backup snapshot.');
