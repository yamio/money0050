'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
global.window=global;
require('../js/systems/status-effect-engine.js');
require('../js/systems/equipment-affix-target-status-system.js');
require('../js/systems/combat-system.js');

const statuses=TalesWeaverEquipmentAffixTargetStatusSystem.create();
const first={id:'slime',name:'果凍怪',isBoss:false},second={id:'wolf',name:'森林狼',isBoss:false};
statuses.apply(first,[{type:'stun',durationMs:2000,magnitude:0},{type:'bleed_dot',durationMs:3000,magnitude:.1,tickDamageScale:1}]);
assert.equal(statuses.getActive(first).length,2);
statuses.clear(first);
assert.deepEqual(statuses.getActive(first),[],'changing targets must clear the previous monster status list');
statuses.apply(second,[{type:'stun',durationMs:1000,magnitude:0}]);
assert.equal(statuses.resolveAction(second).skipTurn,true,'stun must suppress the target action');

let currentHp=100,enemyHp=100,retaliationCalls=0,bonusCalls=0,strikeCalls=0,classTurns=0;\nconst playerStatuses={};
const foe={id:'stunned_foe',name:'暈眩測試魔物',isBoss:false,stats:{atk:1,def:0,agi:0},specialAbilities:{}};
const targetStatuses=TalesWeaverEquipmentAffixTargetStatusSystem.create();
targetStatuses.apply(foe,[{type:'stun',durationMs:2000,magnitude:0}]);
let combat;
combat=TalesWeaverCombatSystem.create({
 state:{classGuardTurns:0,classGuardRate:0},getCurrentFoe:()=>foe,getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},
 getCurrentHp:()=>currentHp,setCurrentHp:v=>{currentHp=v;},getPlayerDefeatedThisAction:()=>false,setPlayerDefeatedThisAction:()=>{},
 getClassSkill:()=>null,advanceClassSkillTurn:()=>{classTurns++;},strike:()=>{strikeCalls++;return{defeated:false};},
 runEnemyRetaliate:target=>{retaliationCalls++;combat.enemyRetaliates(target);},
 runEnemyBonusAttacks:target=>{bonusCalls++;combat.enemyBonusAttacks(target);},
 equipmentAffixTargetStatusSystem:targetStatuses,foeMaxHp:()=>1000,getSuppressLog:()=>true,pushLog:()=>{},
 effectiveFoeStats:()=>({atk:1}),CombatRules:{},equipmentBonuses:()=>({}),defense:()=>0,magicDefense:()=>0,maxHp:()=>100,
 monsterAffixEffect:()=>null,monsterEffectValue:()=>0,monsterRuntimeFlag:()=>false,monsterFlagValue:()=>0,
 triggerMonsterThresholdEffects:()=>{},applyMonsterDefenses:(_foe,damage)=>damage,tryMonsterSplit:()=>false,
 currentMonsterRewardGold:()=>0,defeatEnemy:()=>0,handlePlayerDefeat:()=>{},safeInt:(v,d)=>Number.isSafeInteger(v)?v:d,
 getCurrentMonsterInstance:()=>null,getPlayerDefeatedThisAction:()=>false,playerStatusMagnitude:type=>playerStatuses[type]||0,
 getCurrentSp:()=>0,setCurrentSp:()=>{},getCurrentMp:()=>0,setCurrentMp:()=>{},getLastResourceFallbackMessage:()=>'',setLastResourceFallbackMessage:()=>{},
 isOfflineBoss:()=>false,offlineBossTick:()=>{},isAutoBattle:()=>true,advanceCombatTime:()=>{},attackInterval:()=>1000,
 getAttackRemainder:()=>0,setAttackRemainder:()=>{},performAction:()=>{},getSuppressLog:()=>true,setSuppressLog:()=>{},log:()=>{},
 getCurrentMonsterInstance:()=>null,monsterRuntimeFlag:()=>false,setMonsterRuntimeFlag:()=>{},setBattleStatus:()=>{},toast:()=>{},
 recordCombatMetric:()=>{},applyPlayerStatus:()=>{},triggerEquipmentAffixes:()=>({}),getCurrentSp:()=>0,getCurrentMp:()=>0,
 getCurrentFoe:()=>foe,getCurrentHp:()=>currentHp,getEnemyHp:()=>enemyHp
});
targetStatuses.apply(foe,[{type:'bleed_dot',durationMs:2000,magnitude:.1,tickDamageScale:1}]);
combat.advanceMonsterStatusEffects(1000);
assert.equal(enemyHp,75,'combat clock must apply monster DOT damage from elapsed milliseconds');
assert.equal(targetStatuses.getActive(foe).find(x=>x.type==='stun').remainingMs,1000,'status time advances independently of action resolution');
combat.performSelectedSkill(false);
assert.equal(retaliationCalls,1,'the enemy response should be evaluated once');
assert.equal(bonusCalls,1,'the bonus-attack phase should be reached but suppressed by stun');
assert.equal(strikeCalls,1,'the player should still perform their own attack');
assert.equal(currentHp,100,'a stunned monster must not damage the player');
assert.equal(targetStatuses.getActive(foe).length,2,'active stun and DOT remain on the same target');
assert.equal(targetStatuses.getActive(foe).find(x=>x.type==='stun').remainingMs,1000,'action resolution must not consume duration');\n
playerStatuses.freeze=.5;
const frozenStrikeCount=strikeCalls,frozenTurnCount=classTurns;
combat.performSelectedSkill(false);
assert.equal(strikeCalls,frozenStrikeCount,'player freeze prevents the player attack action');
assert.equal(classTurns,frozenTurnCount+1,'a frozen action still advances action-based class-skill cooldowns once');
playerStatuses.freeze=0;
playerStatuses.silence=.5;
const silencedStrikeCount=strikeCalls;
combat.performSelectedSkill(false);
assert.equal(strikeCalls,silencedStrikeCount+1,'player silence blocks class skills but still permits a basic attack');
playerStatuses.silence=0;


const root=path.resolve(__dirname,'..');
const main=fs.readFileSync(path.join(root,'js/main.js'),'utf8');
assert.match(main,/equipmentAffixTargetStatusSystem\.clear\(currentFoe\)/,'replacing a foe must clear old target statuses');
assert.match(main,/equipmentAffixTargetStatusSystem\.clear\(value\)/,'new foe ids must not inherit stale statuses');
assert.match(main,/TalesWeaverCombatClock\.create\(\)/,'main must initialize the central combat clock');
assert.match(main,/combatClock\.register\('player-systems', 10/,'player time systems must subscribe to the central clock');
assert.match(main,/combatClock\.register\('monster-status', 20/,'monster status time must subscribe to the central clock');
assert.match(main,/advanceCombatTime = ms => combatClock\.tick\(ms\)/,'combat actions must advance time only through the central clock');
assert.match(main,/offlineBossTick:\s*\(ms\) =>[\s\S]{0,350}?currentSp =/,'offline boss pause path must retain resource regeneration');



enemyHp=30;
targetStatuses.apply(foe,[{type:'burn_dot',durationMs:1000,magnitude:.5,tickDamageScale:1}]);
combat.advanceMonsterStatusEffects(1000);
assert.equal(enemyHp,0,'combined monster DOT effects can defeat a target through the combat status time path');
assert.deepEqual(targetStatuses.getActive(foe),[],'monster status effects are cleared immediately when DOT defeats the target');
\nconsole.log('Combat status cleanup and stun action-lock tests passed.');
