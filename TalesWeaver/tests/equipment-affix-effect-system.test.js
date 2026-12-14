'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../js/systems/status-effect-engine.js');
require('../js/systems/equipment-affix-effect-system.js');
require('../js/systems/equipment-affix-target-status-system.js');
let hp=40,mp=10;
const affixes=[
 {name:'吸血 I',effect_type:'proc',trigger:'on_hit',effect_code:'lifesteal',proc_chance:1,effect_value:.1},
 {name:'守護 I',effect_type:'proc',trigger:'on_damage_taken',effect_code:'damage_reduction',proc_chance:1,effect_value:.2},
 {name:'尋寶 I',effect_type:'proc',trigger:'on_drop',effect_code:'drop_bonus',proc_chance:1,effect_value:.1},
 {name:'鳳凰重生 I',effect_type:'proc',trigger:'on_lethal',effect_code:'revive',proc_chance:1,effect_value:.2}
];
const system=TalesWeaverEquipmentAffixEffectSystem.create({getEquippedAffixes:()=>affixes,random:()=>0,getCurrentHp:()=>hp,setCurrentHp:v=>hp=v,maxHp:()=>100,getCurrentMp:()=>mp,setCurrentMp:v=>mp=v,maxMp:()=>100});
const hit=system.trigger('on_hit',{damage:50,targetHpPct:1,log:false});assert.equal(hit.healing,5);assert.equal(hp,45);
const defense=system.trigger('on_damage_taken',{damage:100,log:false});assert.equal(defense.damageReduction,.2);
const drop=system.trigger('on_drop',{log:false});assert.equal(drop.dropMultiplier,.1);
const revive=system.trigger('on_lethal',{log:false});assert.equal(revive.revive,true);assert.equal(revive.healing,20);
assert.equal(system.getActiveCount(),4);
affixes.push({name:'暈擊 I',effect_type:'proc',trigger:'on_hit',effect_code:'stun',proc_chance:1,effect_value:.1});
const control=system.trigger('on_hit',{damage:10,log:false});
assert.equal(control.statusEffects.length,1);
assert.equal(control.statusEffects[0].type,'stun');
assert.equal(control.statusEffects[0].durationMs,2500,'stun action duration is normalized to milliseconds');
const burnFast=system.trigger('on_hit',{damage:10,actionIntervalMs:850,log:false}).statusEffects.find(x=>x.type==='burn_dot');
const burnSlowAffix={name:'灼傷 I',effect_type:'proc',trigger:'on_hit',effect_code:'burn_dot',proc_chance:1,effect_value:.1};
affixes.push(burnSlowAffix);
const burnSlow=system.trigger('on_hit',{damage:10,actionIntervalMs:2500,log:false}).statusEffects.find(x=>x.type==='burn_dot');
assert.equal(burnFast.tickDamageScale,undefined,'DOT rate must not scale with attack interval');
assert.equal(burnSlow.tickDamageScale,undefined,'DOT rate must remain independent of attack interval');
assert.equal(burnFast.durationMs,2550,'DOT duration still follows three action intervals');
assert.equal(burnSlow.durationMs,7500,'DOT duration still follows three action intervals');
console.log('Equipment affix effect system tests passed.');

const targetStatus=TalesWeaverEquipmentAffixTargetStatusSystem.create();
const foe={id:'status_test',name:'狀態測試魔物',isBoss:false};
targetStatus.apply(foe,[{type:'bleed_dot',magnitude:.12,durationMs:7500,tickDamageScale:.4},{type:'stun',magnitude:.1,durationMs:2500,tickDamageScale:.4},{type:'fear',magnitude:.1,durationMs:5000,tickDamageScale:.4}]);
let action=targetStatus.resolveAction(foe);
assert.equal(action.skipTurn,true,'stun cancels the target action while active');
assert.equal(action.damageMultiplier,.8,'fear reduces target damage while active');
assert.equal(targetStatus.getActive(foe).find(x=>x.type==='stun').remainingMs,2500);
const first=targetStatus.advanceTime(foe,1000,1000);
assert.equal(first.damage,12,'DOT damage scales continuously with elapsed milliseconds');
assert.equal(targetStatus.getActive(foe).find(x=>x.type==='stun').remainingMs,1500);
assert.equal(targetStatus.resolveAction(foe).skipTurn,true,'status remains active until its time deadline');
const second=targetStatus.advanceTime(foe,1500,1000);
assert.equal(second.damage,18,'fractional DOT damage is preserved across time slices');
assert.equal(targetStatus.resolveAction(foe).skipTurn,false,'stun expires by elapsed time, not action count');
assert.equal(targetStatus.resolveAction(foe).damageMultiplier,.8,'fear remains until its own deadline');
const third=targetStatus.advanceTime(foe,2500,1000);
assert.equal(third.damage,30);
assert.equal(targetStatus.resolveAction(foe).damageMultiplier,1,'fear expires after 5000ms');
const fourth=targetStatus.advanceTime(foe,2500,1000);
assert.equal(fourth.damage,30);
assert.equal(targetStatus.getActive(foe).length,0,'all statuses expire at their millisecond deadlines');
console.log('Equipment affix effect system tests passed.');