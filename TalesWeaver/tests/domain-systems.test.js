'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function load(file){const math=Object.create(Math);math.random=()=>0;const context={window:{},Math:math,Number,Object,String,Date};vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../js/systems/'+file,'utf8'),context);return context.window;}
const craftingApi=load('crafting-system.js');
const state={level:10,gold:100,inventory:{ore:3},craftedCount:0,equipmentInstances:[]};
const items={ore:{name:'礦石',maxStack:99},potion:{name:'治療藥水',maxStack:10}};
let saves=0,renders=0,achievements=0,changes=0,grants=0;
const crafting=craftingApi.TalesWeaverCraftingSystem.create({
 state,recipes:[{id:'potion_recipe',level:1,output:'potion',gold:20,ingredients:{ore:2}}],itemDefinitions:items,
 safeInt:(v,d)=>Number.isInteger(v)?v:d,addInventoryItem:id=>{grants++;state.inventory[id]=(state.inventory[id]||0)+1;return true;},
 checkAchievements:()=>achievements++,toast:()=>{},pushLog:()=>{},save:()=>saves++,render:()=>renders++,onChange:()=>changes++
});
assert.equal(crafting.craftItem('potion_recipe'),true);
assert.equal(state.gold,80);assert.equal(state.inventory.ore,1);assert.equal(state.inventory.potion,1);assert.equal(state.craftedCount,1);
assert.equal(saves,1);assert.equal(renders,1);assert.equal(achievements,1);assert.equal(changes,1);assert.equal(grants,1);
state.inventory.ore=0;assert.equal(crafting.craftItem('potion_recipe'),false);assert.equal(state.gold,80);

const worldApi=load('world-system.js');
const worldState={map:'a',level:10,mapsVisited:['a'],bossCooldowns:{},bossTurn:4,bossPhase:2,bossBleedTurns:2,monsterInstance:{old:true}};
const maps=[
 {id:'a',name:'起始村',requirement:1,minLevel:1,maxLevel:5,foes:[{id:'rat',level:2,goldMin:3,goldMax:5,hp:20}],boss:null},
 {id:'b',name:'地圖',requirement:5,minLevel:5,maxLevel:8,foes:[{id:'wolf',level:6,goldMin:5,goldMax:8,hp:40}],boss:{id:'boss_b',name:'區域首領',level:8,hp:300}}
];
let foe={id:'rat',level:2,isBoss:false},instance={old:true},enemyHp=20,remainder=88,checks=0,saved=0,rendered=0,logs=[],toasts=[],dropLine='';
const world=worldApi.TalesWeaverWorldSystem.create({
 maps,state:worldState,safeInt:(v,d)=>Number.isInteger(v)?v:d,
 getCurrentFoe:()=>foe,setCurrentFoe:v=>{foe=v;},setCurrentMonsterInstance:v=>{instance=v;},
 setEnemyHp:v=>{enemyHp=v;},foeMaxHp:f=>f.hp||100,createMonsterInstance:f=>({monsterId:f.id}),
 getAttackRemainder:()=>remainder,setAttackRemainder:v=>{remainder=v;},checkAchievements:()=>checks++,
 pushLog:m=>logs.push(m),toast:m=>toasts.push(m),save:()=>saved++,render:()=>rendered++,setDropLine:v=>{dropLine=v;}
});
assert.equal(world.currentMap().id,'a');
const picked=world.pickFoe(maps[1]);assert.equal(picked.id,'wolf');assert.equal(picked.gold,5);
world.changeMap('b');
assert.equal(worldState.map,'b');assert.equal(foe.id,'wolf');assert.equal(instance.monsterId,'wolf');assert.equal(enemyHp,40);
assert.equal(remainder,0);assert.equal(worldState.bossTurn,0);assert.equal(worldState.bossPhase,1);assert.equal(worldState.bossBleedTurns,0);
assert.equal(dropLine,'探索中：地圖');assert.equal(checks,1);assert.equal(saved,1);assert.equal(rendered,1);
world.challengeBoss('b');
assert.equal(foe.id,'boss_b');assert.equal(foe.isBoss,true);assert.equal(instance,null);assert.equal(enemyHp,300);
assert.equal(checks,2);assert.equal(saved,2);assert.equal(rendered,2);
worldState.bossCooldowns.boss_b=Date.now()+3600000;foe={id:'wolf',isBoss:false};world.challengeBoss('b');
assert.ok(toasts.some(t=>t.includes('冷卻')));assert.equal(foe.id,'wolf');
console.log('Crafting and world system tests passed.');
