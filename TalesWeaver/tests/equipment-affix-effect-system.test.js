'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../js/systems/equipment-affix-effect-system.js');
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
console.log('Equipment affix effect system tests passed.');
