'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const uiSource=fs.readFileSync(__dirname+'/../js/systems/ui-controller.js','utf8');
const mainSource=fs.readFileSync(__dirname+'/../js/main.js','utf8');
const htmlSource=fs.readFileSync(__dirname+'/../TalesWeaver.html','utf8');
class FakeElement{
 constructor(dataset={}){this.dataset=dataset;this.children=[];this.className='';this.textContent='';this.disabled=false;this.attributes={};this.handlers={};this.classList={toggle:()=>{}};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=[...nodes];}
 setAttribute(k,v){this.attributes[k]=v;}
 addEventListener(name,fn){this.handlers[name]=fn;}
 querySelector(selector){
  if(selector.includes('quest-tab="inProgress"'))return this.progressTab;
  if(selector.includes('quest-tab="complete"'))return this.completeTab;
  if(selector.includes('achievement-tab="incomplete"'))return this.incompleteTab;
  if(selector.includes('achievement-tab="complete"'))return this.achievementCompleteTab;
  return null;
 }
 querySelectorAll(){return [];}
 closest(){return this;}
}
const questTabs=new FakeElement();
questTabs.progressTab=new FakeElement({'questTab':'inProgress'});
questTabs.completeTab=new FakeElement({'questTab':'complete'});
const achievementTabs=new FakeElement();
achievementTabs.incompleteTab=new FakeElement({'achievementTab':'incomplete'});
achievementTabs.achievementCompleteTab=new FakeElement({'achievementTab':'complete'});
const equipmentRoot=new FakeElement(),inventoryRoot=new FakeElement(),craftingRoot=new FakeElement(),questRoot=new FakeElement(),achievementRoot=new FakeElement(),mapRoot=new FakeElement(),bossButton=new FakeElement();
const document={createElement:()=>new FakeElement(),getElementById:()=>new FakeElement(),querySelectorAll:()=>[]};
const active={id:'q-active',name:'追蹤魔物',description:'擊敗魔物',amount:3,exp:20,gold:10,repeatable:false};
const finished={id:'q-done',name:'已完成任務',description:'完成一次',amount:1,exp:10,gold:5,repeatable:false};
const repeat={id:'q-repeat',name:'每日委託',description:'每日擊敗魔物',amount:1,exp:10,gold:5,repeatable:true,dailyLimit:2};
const exhausted={id:'q-exhausted',name:'額度用盡',description:'每日委託',amount:1,exp:10,gold:5,repeatable:true,dailyLimit:1};
const state={activeQuestId:active.id,questProgress:1,completedQuestIds:[finished.id],dailyQuestCompletions:{[repeat.id]:1,[exhausted.id]:1},achievementsUnlocked:[],inventory:{},equipment:{weapon:'gear-1'},equipmentInstances:[],gold:0,level:10};
const gear={instanceId:'gear-1',equipmentId:'sword',upgradeLevel:2,quality:'rare',durability:80,maxDurability:100,affixes:[]};
const item={name:'測試長劍'};
const ctx={window:{},document,Math,Number,Object,String,Set};
vm.createContext(ctx);vm.runInContext(uiSource,ctx);
const ui=ctx.window.TalesWeaverUIController.create({
 document,equipmentRoot,inventoryRoot,craftingRoot,questRoot,questTabs,achievementRoot,achievementTabs,mapRoot,bossButton,
 state,equipmentSlots:[['weapon','武器']],getEquipmentInstance:()=>gear,getEquipmentDefinition:()=>item,equipmentQualityName:x=>x,
 equipmentAffixDefinitions:{},formatEquipmentStats:()=> 'ATK +10',equipmentInstanceStats:()=>({atk:10}),itemDefinitions:{},
 getCurrentHp:()=>50,setCurrentHp:()=>{},maxHp:()=>100,safeInt:(v,d)=>Number.isInteger(v)?v:d,equipItem:()=>true,
 unequipItem:()=>true,save:()=>{},render:()=>{},toast:()=>{},pushLog:()=>{},addInventoryItem:()=>true,setInventoryNeedsRender:()=>{},
 craftingRecipes:[],questDefinitions:[active,finished,repeat,exhausted],achievementDefinitions:[],maps:[],currentMap:()=>({boss:null,requirement:1}),
 currentFoe:()=>null,changeMap:()=>{},craftItem:()=>{},acceptQuest:()=>{},refreshDailyQuestDay:()=>{},dailyQuestCount:id=>state.dailyQuestCompletions[id]||0,
 level:()=>state.level,updateBossButtonText:()=>{}
});
ui.renderQuests();
assert.equal(questTabs.progressTab.textContent,'進行中 (2)');
assert.equal(questTabs.completeTab.textContent,'完成 (3)');
assert.equal(questRoot.children.length,2,'in-progress view shows current quest and available repeatable quest');
ui.bindEvents();
questTabs.handlers.click({target:{closest:()=>questTabs.completeTab}});
assert.equal(questRoot.children.length,3,'completed view shows completed one-time, partially completed daily and exhausted repeatable quests');
assert.equal(questRoot.children[0].children[0].textContent,'已完成任務');
assert.equal(questRoot.children[1].children[0].textContent,'每日委託');
assert.equal(questRoot.children[2].children[0].textContent,'額度用盡');
ui.renderEquipment();
const equipmentRow=equipmentRoot.children[0];
assert.equal(equipmentRow.children[1].className,'equipment-slot-info');
assert.equal(equipmentRow.children[2].className,'equipment-slot-actions','unequip action must be below equipment details');
assert.match(equipmentRow.children[2].children[0].textContent,/卸下/);
assert.ok(htmlSource.includes('id="questTabs"'),'quest tab container exists in HTML');
assert.ok(htmlSource.includes('data-quest-tab="inProgress"')&&htmlSource.includes('data-quest-tab="complete"'),'both quest tabs exist in HTML');
assert.ok(mainSource.includes('uiController.bindGameEvents('),'main delegates DOM event registration');
assert.ok(mainSource.includes('uiController.renderQuests()'),'main delegates quest rendering');
assert.match(uiSource, /const duration=Math\.ceil\(Number\(effect\.remainingMs\)\/1000\)\+'秒'/, 'all player and monster statuses must display the shared millisecond duration');
assert.doesNotMatch(uiSource, /Number\(effect\.remaining\)\+'回合'/, 'status badges must not read the removed turn-count field');
console.log('UI controller quest tabs, equipment action layout and event delegation tests passed.');
