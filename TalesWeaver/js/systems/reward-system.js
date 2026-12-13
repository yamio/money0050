(function(g){'use strict';function create(d){
const {state,Progression,economyConfig,skillsById,itemDefinitions,equipmentDropPools,isRecord,safeInt,
getCurrentHp,setCurrentHp,maxHp,getCurrentFoe,setCurrentFoe,getCurrentMonsterInstance,setCurrentMonsterInstance,
getEnemyHp,setEnemyHp,foeMaxHp,currentMap,pickFoe,createMonsterInstance,effectiveFoeStats,currentMonsterRewardGold,currentMonsterDropMultiplier,
addEquipmentInstance,addInventoryStack,onInventoryChange,onProgressChange,pushLog,toast,getSuppressLog,setDropLine,trackQuestKill,checkAchievements,grantClassMasteryExp,grantCharacterTalentPoints,triggerEquipmentAffixes=()=>({}),recordCombatReward=()=>{}}=d;
function expMultiplierFor(foeLevel){return Progression.expMultiplier(state.level,foeLevel);}
function expPenaltyLabel(foe){const rate=expMultiplierFor(foe.level);return rate===0?'等級差距過大：無法獲得一般經驗值。':'等級差距經驗倍率：'+Math.round(rate*100)+'%';}
function gainExp(amount){
 const result=Progression.applyExperience(state.level,state.exp,amount,Progression.TABLE_MAX_LEVEL);state.exp=result.exp;onProgressChange();
 if(!result.levelsGained)return;state.level=result.level;state.statPoints=Math.min(1000000,state.statPoints+Progression.ATTRIBUTE_POINTS_PER_LEVEL);setCurrentHp(maxHp());
  if(typeof grantCharacterTalentPoints==='function')grantCharacterTalentPoints(state.level);
 pushLog('等級提升！現在是 Lv. '+state.level+'，獲得 3 點素質點數。');toast('等級提升！Lv. '+state.level);
}
function addInventoryItem(itemId,quantity,dropLevel=null){
 const item=itemDefinitions[itemId];if(!item||!Number.isInteger(quantity)||quantity<1)return false;
 if(item.equipSlot){if(state.equipmentInstances.length+quantity>5000)return false;for(let i=0;i<quantity;i++)if(!addEquipmentInstance(itemId,dropLevel==null?state.level:dropLevel))return false;}
 else if(!addInventoryStack(itemId,quantity))return false;
 onInventoryChange();return true;
}
function awardMonsterDrops(foe){
 const ids=Array.isArray(foe.dropItemIds)?foe.dropItemIds:(foe.dropItemId?[foe.dropItemId]:[]),rates=Array.isArray(foe.dropRates)?foe.dropRates:[foe.dropRate||0],acquired=[];
 ids.forEach((itemId,index)=>{const baseRate=Math.max(0,Math.min(1,Number(rates[index]??rates[0])||0)),dropProc=triggerEquipmentAffixes('on_drop',{foe,log:false}),rate=Math.min(1,baseRate*currentMonsterDropMultiplier(foe)*(1+(Number(dropProc.dropMultiplier)||0)));if(!itemId||Math.random()>=rate)return;const item=itemDefinitions[itemId];if(!item){pushLog('掉落資料錯誤：找不到物品 '+itemId+'。');return;}if(addInventoryItem(itemId,1)){acquired.push(item.name);recordCombatReward({lootItems:1});setDropLine('拾獲了「'+item.name+'」');pushLog('拾獲道具：'+item.name+'。');}else pushLog('「'+item.name+'」已達堆疊上限，未能拾取。');});
 return acquired;
}
function rollEquipmentDrop(foe){
 const guaranteed=state.kills%200===0,base=foe.level>=13?.005:(foe.level>=8?.0035:.0025),dropProc=triggerEquipmentAffixes('on_drop',{foe,equipment:true,log:false}),dropRate=Math.min(1,base*currentMonsterDropMultiplier(foe)*(1+(Number(dropProc.dropMultiplier)||0)));if(!guaranteed&&Math.random()>=dropRate)return;
 let id='';
 if(equipmentDropPools.length&&equipmentDropPools[0].itemId){
  const map=currentMap(),mapPool=equipmentDropPools.filter(row=>!row.mapId||(map&&row.mapId===map.id));
  let candidates=mapPool.filter(row=>row.requiredLevel<=foe.level&&row.requiredLevel>=Math.max(1,foe.level-9));
  if(!candidates.length)candidates=mapPool.filter(row=>row.requiredLevel<=foe.level).sort((a,b)=>b.requiredLevel-a.requiredLevel).slice(0,12);
  if(!candidates.length)return;
  const totalWeight=candidates.reduce((sum,row)=>sum+Math.max(0,Number(row.dropWeight)||1),0);
  let ticket=Math.random()*totalWeight;
  const selected=candidates.find(row=>{ticket-=Math.max(0,Number(row.dropWeight)||1);return ticket<0;})||candidates[candidates.length-1];
  id=selected.itemId;
 }else{
  const pool=equipmentDropPools.find(x=>foe.level<=x.maxFoeLevel)||equipmentDropPools[equipmentDropPools.length-1];
  id=pool.ids[Math.floor(Math.random()*pool.ids.length)];
 }
 const item=itemDefinitions[id];
 if(addInventoryItem(id,1,foe.level)){const inst=state.equipmentInstances[state.equipmentInstances.length-1];recordCombatReward({lootItems:1});setDropLine('取得裝備：「'+item.name+'」');pushLog('取得裝備：'+item.name+'（'+inst.quality+'）。');}
}
function defeatBoss(foe){
 const map=currentMap(),bossProc=triggerEquipmentAffixes('on_kill',{foe,log:false}),expRate=expMultiplierFor(foe.level),focusSkill=skillsById.focus,expBonus=state.focusKillsRemaining>0&&expRate>0?1+Math.max(0,focusSkill&&focusSkill.effectType==='exp_bonus'?focusSkill.effectValue:.2):1,expAward=Math.floor(foe.exp*expRate*expBonus);
 if(expRate>0&&state.focusKillsRemaining>0)state.focusKillsRemaining--;
 state.gold=Math.min(1000000000000,state.gold+Math.floor(foe.gold*(1+(Number(bossProc.goldMultiplier)||0))));const battleFee=Math.min(state.gold,Math.ceil(foe.gold*economyConfig.battle_fee_rate));state.gold-=battleFee;onProgressChange();if(expAward>0){gainExp(expAward);if(typeof grantClassMasteryExp==='function')grantClassMasteryExp(Math.max(1,Math.floor(expAward*.025)),foe);}
 state.bossKills++;if(!state.bossClears.includes(foe.id))state.bossClears.push(foe.id);
 state.bossCooldowns=isRecord(state.bossCooldowns)?state.bossCooldowns:{};state.bossCooldowns[foe.id]=Date.now()+24*60*60*1000;
 state.equipmentInstances.forEach(instance=>{if(Object.values(state.equipment).includes(instance.instanceId))instance.durability=Math.max(0,instance.durability-5);});
 const bossDrops=awardMonsterDrops(foe);state.gold=Math.min(1000000000000,state.gold+economyConfig.boss_clear_bonus);state.bossTurn=0;state.bossPhase=1;state.bossBleedTurns=0;
 pushLog('首領「'+foe.name+'」已被擊敗，'+(bossDrops.length?'取得 '+bossDrops.join('、'):'未取得掉落物')+'，獲得首領獎勵 '+economyConfig.boss_clear_bonus+' G（戰鬥維護費 '+battleFee+' G）。');toast('首領討伐成功！');
 trackQuestKill(foe);checkAchievements();const next=pickFoe(map);setCurrentFoe(next);setCurrentMonsterInstance(createMonsterInstance(next));setEnemyHp(foeMaxHp(next));return expAward;
}
function defeatEnemy(foe){
 if(foe.isBoss)return defeatBoss(foe);const map=currentMap();state.kills++;
 const rewardGold=currentMonsterRewardGold(foe),killProc=triggerEquipmentAffixes('on_kill',{foe,log:false}),goldBefore=state.gold;state.gold=Math.min(1000000000000,state.gold+Math.floor(rewardGold*(1+(Number(killProc.goldMultiplier)||0))));const goldEarned=Math.max(0,state.gold-goldBefore),battleFee=Math.min(state.gold,Math.ceil(rewardGold*economyConfig.battle_fee_rate));state.gold-=battleFee;recordCombatReward({kills:1,goldEarned,goldFees:battleFee});onProgressChange();
 const expRate=expMultiplierFor(foe.level),focusSkill=skillsById.focus,expBonus=state.focusKillsRemaining>0&&expRate>0?1+Math.max(0,focusSkill&&focusSkill.effectType==='exp_bonus'?focusSkill.effectValue:.2):1;
 if(expRate>0&&state.focusKillsRemaining>0)state.focusKillsRemaining--;
 const foeStats=effectiveFoeStats(foe),expAward=Math.floor((Number(foeStats.exp)||0)*expRate*expBonus);recordCombatReward({expGained:expAward});
 if(expAward>0){gainExp(expAward);if(typeof grantClassMasteryExp==='function')grantClassMasteryExp(Math.max(1,Math.floor(expAward*.05)),foe);}else if(!getSuppressLog())toast('等級差距過大，沒有獲得經驗值。');
 awardMonsterDrops(foe);rollEquipmentDrop(foe);trackQuestKill(foe);checkAchievements();
 const next=pickFoe(map);setCurrentFoe(next);setCurrentMonsterInstance(createMonsterInstance(next));setEnemyHp(foeMaxHp(next));return expAward;
}
return Object.freeze({expMultiplierFor,expPenaltyLabel,gainExp,addInventoryItem,awardMonsterDrops,rollEquipmentDrop,defeatBoss,defeatEnemy});
}g.TalesWeaverRewardSystem=Object.freeze({create});})(window);
