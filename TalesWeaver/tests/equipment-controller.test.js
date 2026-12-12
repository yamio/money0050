'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context={window:{},Math,Number,Object,String};vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/../js/systems/equipment-controller.js','utf8'),context);
const state={level:10,stats:{str:5},gold:100,inventory:{ore:5,basic_protection_seal:1},equipment:{weapon:null},equipmentInstances:[{instanceId:'gear1',equipmentId:'sword',upgradeLevel:0,durability:50,maxDurability:100}]};
const item={name:'測試長劍',equipSlot:'weapon',requiredLevel:1,requiredStats:{}};
let hp=50,sp=5,mp=10,changes=0,saves=0,renders=0,attempts=0;
const controller=context.window.TalesWeaverEquipmentController.create({
 state,equipmentSlots:[['weapon','武器']],getEquipmentInstance:id=>state.equipmentInstances.find(x=>x.instanceId===id)||null,
 getEquipmentDefinition:()=>item,equipmentSystem:{attemptUpgrade:(inst)=>{attempts++;return{success:true,destroyed:false,instance:{...inst,upgradeLevel:inst.upgradeLevel+1}};},repair:inst=>({...inst,durability:inst.maxDurability})},
 equipmentUpgradeCosts:{'1':{material_id:'ore',material_count:1,gold_cost:10}},equipmentRepairConfig:{gold_base:5,gold_per_missing_durability:.1,material_id:'ore',material_per_20_missing:1},
 safeInt:(v,d)=>Number.isInteger(v)?v:d,maxHp:()=>100,maxSp:()=>10,maxMp:()=>20,
 getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 toast:()=>{},save:()=>saves++,render:()=>renders++,onChange:()=>changes++
});
assert.equal(controller.equipItem('gear1'),true);assert.equal(state.equipment.weapon,'gear1');assert.equal(hp,50);assert.equal(sp,5);assert.equal(mp,10);
assert.equal(controller.unequipItem('weapon'),true);assert.equal(state.equipment.weapon,null);
assert.equal(controller.upgradeEquipment('gear1'),true);assert.equal(state.gold,90);assert.equal(state.inventory.ore,4);assert.equal(state.equipmentInstances[0].upgradeLevel,1);assert.equal(attempts,1);
assert.equal(controller.repairEquipment('gear1'),true);assert.equal(state.equipmentInstances[0].durability,100);assert.ok(saves>=2);assert.ok(renders>=2);assert.equal(changes,4);
console.log('Equipment controller equip, upgrade, repair and resource preservation tests passed.');
