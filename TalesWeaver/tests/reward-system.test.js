'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context={window:{},Math,Number,Object,String,Date};vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/../js/systems/reward-system.js','utf8'),context);
const state={level:10,exp:0,statPoints:0,gold:0,kills:0,focusKillsRemaining:0,bossKills:0,bossClears:[],bossCooldowns:{},bossTurn:0,bossPhase:1,bossBleedTurns:0,equipmentInstances:[{instanceId:'g1',durability:90}],equipment:{weapon:'g1'},inventory:{ore:0}};
let currentFoe={id:'rat',isBoss:false},currentInstance={monsterId:'rat'},enemyHp=20,currentHp=50,inventoryChanges=0,progressChanges=0,quests=0,achievements=0,logs=[],toasts=[];
const economyConfig={battle_fee_rate:.1,boss_clear_bonus:10};
const equipmentDropPools=[{maxFoeLevel:99,ids:['sword']}];
let appliedMaxLevel=null,masteryAwards=[],talentAwards=[],grantNextLevel=false;
const reward=context.window.TalesWeaverRewardSystem.create({
 state,Progression:{LEGACY_MAX_LEVEL:99,TABLE_MAX_LEVEL:200,ATTRIBUTE_POINTS_PER_LEVEL:3,expMultiplier:()=>1,applyExperience:(level,exp,amount,maxLevel)=>{appliedMaxLevel=maxLevel;if(grantNextLevel){grantNextLevel=false;return{exp:0,levelsGained:1,level:20};}return{exp:exp+amount,levelsGained:0,level};}},
 economyConfig,skillsById:{},itemDefinitions:{ore:{name:'礦石',maxStack:99},sword:{name:'測試劍',equipSlot:'weapon'},map_sword:{name:'地圖專屬劍',equipSlot:'weapon'},wrong_sword:{name:'錯誤地圖劍',equipSlot:'weapon'}},equipmentDropPools,
 isRecord:v=>!!v&&typeof v==='object'&&!Array.isArray(v),safeInt:(v,d)=>Number.isInteger(v)?v:d,
 getCurrentHp:()=>currentHp,setCurrentHp:v=>{currentHp=v;},maxHp:()=>100,getCurrentFoe:()=>currentFoe,setCurrentFoe:v=>{currentFoe=v;},
 getCurrentMonsterInstance:()=>currentInstance,setCurrentMonsterInstance:v=>{currentInstance=v;},getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},
 foeMaxHp:f=>f.hp||100,currentMap:()=>({id:'map'}),pickFoe:()=>({id:'next',level:10,hp:40,goldMin:1,goldMax:2}),
 createMonsterInstance:f=>({monsterId:f.id}),effectiveFoeStats:f=>f,currentMonsterRewardGold:()=>20,currentMonsterDropMultiplier:()=>1,
 addEquipmentInstance:id=>{state.equipmentInstances.push({instanceId:'new-'+id});return true;},
 addInventoryStack:(id,n)=>{state.inventory[id]=(state.inventory[id]||0)+n;return true;},
 onInventoryChange:()=>inventoryChanges++,onProgressChange:()=>progressChanges++,grantClassMasteryExp:(amount,foe)=>masteryAwards.push({amount,foe:foe.id}),grantCharacterTalentPoints:level=>talentAwards.push(level),pushLog:m=>logs.push(m),toast:m=>toasts.push(m),
 getSuppressLog:()=>false,setDropLine:()=>{},trackQuestKill:()=>quests++,checkAchievements:()=>achievements++
});
assert.equal(reward.addInventoryItem('ore',2),true);assert.equal(state.inventory.ore,2);assert.equal(inventoryChanges,1);
assert.equal(reward.addInventoryItem('sword',1),true);assert.equal(state.equipmentInstances.length,2);assert.equal(inventoryChanges,2);
const originalRandom=Math.random,originalKills=state.kills;
try{
 state.kills=1;Math.random=()=>0.003;const beforeDrop=state.equipmentInstances.length;
 reward.rollEquipmentDrop({level:1});
 assert.equal(state.equipmentInstances.length,beforeDrop,'low-level equipment drop chance must be below 0.3%');
 state.kills=2;Math.random=()=>0.002;
 reward.rollEquipmentDrop({level:1});
 assert.equal(state.equipmentInstances.length,beforeDrop+1,'low-level equipment drop chance must be 0.25%');
 state.kills=200;Math.random=()=>0.999;
 reward.rollEquipmentDrop({level:20});
 assert.equal(state.equipmentInstances.length,beforeDrop+2,'equipment pity drop must trigger at 200 kills');
 equipmentDropPools.splice(0,equipmentDropPools.length,
  {mapId:'map',itemId:'map_sword',requiredLevel:10,dropWeight:1},
  {mapId:'other',itemId:'wrong_sword',requiredLevel:10,dropWeight:1}
 );
 state.kills=201;Math.random=()=>0;
 const beforeMapDrop=state.equipmentInstances.length;
 reward.rollEquipmentDrop({level:10});
 assert.equal(state.equipmentInstances.length,beforeMapDrop+1,'map-specific equipment pool must grant one item');
 assert.equal(state.equipmentInstances[state.equipmentInstances.length-1].instanceId,'new-map_sword','equipment drop must use the active map pool only');
}finally{Math.random=originalRandom;state.kills=originalKills;}
reward.gainExp(10);assert.equal(state.exp,10);assert.equal(progressChanges,1);assert.equal(appliedMaxLevel,200);
grantNextLevel=true;reward.gainExp(100);assert.equal(state.level,20);assert.equal(state.statPoints,3);assert.deepEqual(talentAwards,[20],'character level milestone must grant character talent points exactly once');
const exp=reward.defeatEnemy({id:'rat',name:'史萊姆',level:10,hp:20,exp:5,gold:20,dropItemIds:[],dropRates:[],isBoss:false});
assert.equal(exp,5);assert.equal(state.kills,1);assert.equal(state.gold,18);assert.equal(state.exp,5);assert.equal(quests,1);assert.equal(achievements,1);assert.equal(currentFoe.id,'next');assert.equal(enemyHp,40);assert.deepEqual(masteryAwards,[{amount:1,foe:'rat'}]);
const bossExp=reward.defeatBoss({id:'boss',name:'區域首領',level:10,hp:100,exp:20,gold:50,isBoss:true,dropItemIds:[],dropRates:[]});
assert.equal(bossExp,20);assert.equal(state.bossKills,1);assert.ok(state.bossClears.includes('boss'));assert.ok(state.bossCooldowns.boss>Date.now());
assert.equal(state.equipmentInstances[0].durability,85);assert.equal(state.gold,73);assert.equal(quests,2);assert.equal(achievements,2);assert.equal(currentFoe.id,'next');assert.deepEqual(masteryAwards,[{amount:1,foe:'rat'},{amount:1,foe:'boss'}]);
console.log('Reward system experience, loot, equipment grants and boss reward tests passed.');
