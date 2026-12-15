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
assert.equal(character.maxHp(),224,'maximum HP must include DEF x4 and MR x2');state.stats.mr+=5;assert.equal(character.maxHp(),234,'each additional MR must grant 2 HP');state.stats.mr-=5;state.stats.def+=1;assert.equal(character.maxHp(),228,'each additional DEF must grant 4 HP');state.stats.def-=1;assert.equal(character.maxSp(),65);assert.equal(character.maxMp(),54);
assert.equal(character.attackPower(),45);assert.equal(character.magicAttackPower(),38);assert.equal(character.defense(),2);assert.equal(character.magicDefense(),2);
assert.equal(character.expNeeded(),110);
assert.equal(character.applyPlayerStatus('slow',4000,.25),true);assert.equal(character.playerStatusMagnitude('slow'),.25);
assert.equal(character.applyPlayerStatus('weaken_atk',5000,.1,3),true);
character.applyPlayerStatus('weaken_atk',5000,.1,3);
assert.equal(state.playerStatusEffects.find(x=>x.type==='weaken_atk').stacks,2,'player status adapter must preserve stack metadata');
assert.equal(character.playerStatusMagnitude('weaken_atk'),.2);
assert.equal(character.applyPlayerStatus('stun',2500,0),true,'zero-magnitude player stun must be accepted by the shared status adapter');
assert.equal(character.playerStatusMagnitude('stun'),0,'control presence must not be inferred from magnitude');
assert.equal(character.hasPlayerStatus('stun'),true,'zero-magnitude stun must still be recognized as active');
character.removePlayerStatus('stun');
character.applyPlayerStatus('poison',1000,.1);
assert.ok(Math.abs(character.attackInterval()-2734.375)<.001);
character.advanceResources(1000);
assert.equal(hp,98);assert.ok(sp>13.3&&sp<13.5);assert.ok(mp>21.1&&mp<21.3);
assert.equal(enemyHp,21);assert.equal(regenFlag.type,'regen');assert.equal(defeats,0);
assert.equal(state.playerStatusEffects.find(x=>x.type==='slow').remainingMs,3000);
assert.equal(character.removePlayerStatus('slow'),true,'cleanse must remove an active player status');
assert.equal(character.playerStatusMagnitude('slow'),0);
assert.equal(character.removePlayerStatus('slow'),false,'cleanse must report when no matching status exists');
hp=100;
assert.equal(character.applyPlayerStatus('bleed_dot',2000,.1),true,'player adapter must accept bleed DOT');
character.advancePlayerStatusEffects(500);
assert.equal(hp,98,'player DOT must retain fractional damage after the first half-second');
character.advancePlayerStatusEffects(500);
assert.equal(hp,95,'player DOT damage must accumulate consistently across split elapsed-time updates');
assert.equal(state.playerStatusEffects.find(x=>x.type==='bleed_dot').remainingMs,1000,'player DOT duration must use elapsed milliseconds');
assert.equal(character.applyPlayerStatus('burn_dot',1000,.2),true,'player adapter must accept burn DOT');
assert.equal(character.applyPlayerStatus('poison_dot',1000,.1),true,'player adapter must accept poison DOT');
assert.equal(character.playerStatusMagnitude('burn_dot'),.2);
assert.equal(character.playerStatusMagnitude('poison_dot'),.1);
character.removePlayerStatus('burn_dot');
character.removePlayerStatus('poison_dot');
hp=1;
character.applyPlayerStatus('slow',5000,.2);
character.applyPlayerStatus('poison',1000,.1);
character.advancePlayerStatusEffects(1000);
assert.equal(defeats,1,'lethal poison must invoke the player defeat handler');
assert.equal(state.playerStatusEffects.length,0,'player defeat must clear all remaining statuses');
assert.equal(character.playerStatusMagnitude('slow'),0,'control statuses must not survive player defeat');
console.log('Character stat, status, resource regeneration and attack interval tests passed.');
