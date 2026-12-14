'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context={window:{},Math,Number,Object,String};vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/../js/systems/status-effect-engine.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/../js/systems/character-system.js','utf8'),context);
const state={character:'boris',startingType:0,level:10,stats:{stab:3,hack:4,dex:2,agi:4,int:2,mr:2,def:3},autoBattle:true,playerStatusEffects:[]};
const bonus={hp:10,sp:5,mp:4,atk:3,matk:2,def:2,mdef:1,attackSpeedPct:.05};
let hp=100,sp=10,mp=20,enemyHp=20,regenFlag=null,defeats=0,logs=[];
const character=context.window.TalesWeaverCharacterSystem.create({
 state,characters:{boris:{bonus:2}},Progression:{expRequired:level=>100+level},startFor:()=>({hp:100,sp:20,mp:30}),
 effectiveStat:key=>(state.stats[key]||0)+(bonus[key]||0),equipmentBonuses:()=>bonus,
 getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 getCurrentFoe:()=>({id:'rat'}),getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},
 monsterAffixEffect:()=>({effect_value:.01}),monsterRuntimeFlag:()=>null,setMonsterRuntimeFlag:(t,v)=>{regenFlag={type:t,...v};},
 foeMaxHp:()=>100,handlePlayerDefeat:()=>defeats++,getSuppressLog:()=>false,pushLog:m=>logs.push(m)
});
assert.equal(character.maxHp(),220);assert.equal(character.maxSp(),65);assert.equal(character.maxMp(),54);
assert.equal(character.attackPower(),45);assert.equal(character.magicAttackPower(),38);assert.equal(character.defense(),2);assert.equal(character.magicDefense(),2);
assert.equal(character.expNeeded(),110);
character.applyPlayerStatus('slow',4000,.25);assert.equal(character.playerStatusMagnitude('slow'),.25);
character.applyPlayerStatus('poison',1000,.1);
assert.ok(Math.abs(character.attackInterval()-2734.375)<.001);
character.advanceResources(1000);
assert.equal(hp,98);assert.ok(sp>13.3&&sp<13.5);assert.ok(mp>21.1&&mp<21.3);
assert.equal(enemyHp,21);assert.equal(regenFlag.type,'regen');assert.equal(defeats,0);
assert.equal(state.playerStatusEffects.find(x=>x.type==='slow').remainingMs,3000);

character.applyPlayerStatus('weaken_atk',5000,.2);
character.applyPlayerStatus('weaken_def',3000,.1);
character.applyPlayerStatus('weaken_atk',2000,.4);
assert.equal(character.playerStatusMagnitude('weaken_atk'),.4,'same player debuff keeps the stronger magnitude');
assert.equal(state.playerStatusEffects.find(x=>x.type==='weaken_atk').remainingMs,5000,'same player debuff keeps the longer deadline');
assert.equal(state.playerStatusEffects.length,4,'different player status types coexist without duplicate entries');
character.advancePlayerStatusEffects(2000);
assert.equal(state.playerStatusEffects.find(x=>x.type==='weaken_atk').remainingMs,3000);
assert.equal(state.playerStatusEffects.find(x=>x.type==='weaken_def').remainingMs,1000);
character.advancePlayerStatusEffects(1000);
assert.equal(character.playerStatusMagnitude('weaken_def'),0,'player debuff expires at its exact elapsed-time deadline');
assert.equal(character.playerStatusMagnitude('weaken_atk'),.4);
\nconsole.log('Character stat, status, resource regeneration and attack interval tests passed.');
