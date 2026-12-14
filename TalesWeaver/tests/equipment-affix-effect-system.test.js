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
assert.equal(control.statusEffects[0].duration,1,'stun is limited to one enemy action');
console.log('Equipment affix effect system tests passed.');

const targetStatus=TalesWeaverEquipmentAffixTargetStatusSystem.create();
const foe={id:'status_test',name:'狀態測試魔物',isBoss:false};
targetStatus.apply(foe,[{type:'bleed_dot',magnitude:.12,duration:3},{type:'stun',magnitude:.1,duration:1},{type:'fear',magnitude:.1,duration:2}]);
const tick1=targetStatus.tick(foe,1000);
assert.equal(tick1.damage,30,'DoT damage scales at 3% max HP for this magnitude');
assert.equal(tick1.skipTurn,true,'stun cancels one enemy action');
assert.ok(tick1.active.includes('fear'));
assert.equal(tick1.damageMultiplier,.8,'fear reduces the target attack power for its full duration');
const tick2=targetStatus.tick(foe,1000);
assert.equal(tick2.damage,30);
assert.equal(tick2.skipTurn,false,'stun expires after one enemy action');
assert.equal(targetStatus.getActive(foe).some(x=>x.type==='fear'),false,'fear expires after two enemy actions');
const tick3=targetStatus.tick(foe,1000);
assert.equal(tick3.damage,30);
assert.equal(targetStatus.getActive(foe).length,0,'statuses expire after their duration');
