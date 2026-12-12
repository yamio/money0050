(function(g){'use strict';function create(d){
const {state,equipmentSlots,getEquipmentInstance,getEquipmentDefinition,equipmentSystem,equipmentUpgradeCosts,equipmentRepairConfig,safeInt,
maxHp,maxSp,maxMp,getCurrentHp,setCurrentHp,getCurrentSp,setCurrentSp,getCurrentMp,setCurrentMp,toast,save,render,onChange}=d;
function preserveResources(action){
 const ratios={hp:getCurrentHp()/Math.max(1,maxHp()),sp:getCurrentSp()/Math.max(1,maxSp()),mp:getCurrentMp()/Math.max(1,maxMp())};
 action();
 setCurrentHp(Math.max(1,Math.min(maxHp(),maxHp()*ratios.hp)));
 setCurrentSp(Math.max(0,Math.min(maxSp(),maxSp()*ratios.sp)));
 setCurrentMp(Math.max(0,Math.min(maxMp(),maxMp()*ratios.mp)));
}
function equipItem(id){
 const inst=getEquipmentInstance(id),item=getEquipmentDefinition(inst);if(!inst||!item||!item.equipSlot||inst.durability<=0)return false;
 if(state.level<item.requiredLevel){toast('需要 Lv.'+item.requiredLevel+' 才能裝備。');return false;}
 const unmet=Object.entries(item.requiredStats||{}).find(([key,value])=>value>0&&(state.stats[key]||0)<value);
 if(unmet){toast('裝備需求不足：'+unmet[0].toUpperCase()+' '+unmet[1]);return false;}
 preserveResources(()=>{state.equipment[item.equipSlot]=id;});onChange();toast('已裝備「'+item.name+'」。');return true;
}
function unequipItem(slot){if(!equipmentSlots.some(([value])=>value===slot)||!state.equipment[slot])return false;preserveResources(()=>{state.equipment[slot]=null;});onChange();return true;}
function upgradeEquipment(id,useProtection=false){
 const inst=getEquipmentInstance(id);if(!inst)return false;const row=equipmentUpgradeCosts[String(inst.upgradeLevel+1)];if(!row){toast('已達強化上限。');return false;}
 const mat=row.material_id,n=safeInt(row.material_count,0,0,999),gold=safeInt(row.gold_cost,0,0,1e9);
 if(state.gold<gold||safeInt(state.inventory[mat],0,0,1e6)<n){toast('強化所需銀幣或素材不足。');return false;}
 if(useProtection&&safeInt(state.inventory.basic_protection_seal,0,0,999)<1){toast('沒有普通保護符。');return false;}
 state.gold-=gold;state.inventory[mat]-=n;if(!state.inventory[mat])delete state.inventory[mat];
 if(useProtection){state.inventory.basic_protection_seal--;if(!state.inventory.basic_protection_seal)delete state.inventory.basic_protection_seal;}
 const result=equipmentSystem.attemptUpgrade(inst,{protectionId:useProtection?'basic_seal':null}),index=state.equipmentInstances.findIndex(x=>x.instanceId===id);
 if(result.destroyed){state.equipmentInstances.splice(index,1);for(const [slot] of equipmentSlots)if(state.equipment[slot]===id)state.equipment[slot]=null;}
 else state.equipmentInstances[index]=result.instance;
 toast(result.success?'強化成功：+'+result.instance.upgradeLevel:(result.destroyed?'強化失敗，裝備破壞。':'強化失敗。'));onChange();save();render();return true;
}
function repairEquipment(id){
 const inst=getEquipmentInstance(id);if(!inst||inst.durability>=inst.maxDurability)return false;
 const missing=inst.maxDurability-inst.durability,gold=Math.ceil(Number(equipmentRepairConfig.gold_base)+missing*Number(equipmentRepairConfig.gold_per_missing_durability)),mat=equipmentRepairConfig.material_id,n=Math.ceil(missing/20)*Number(equipmentRepairConfig.material_per_20_missing);
 if(state.gold<gold||safeInt(state.inventory[mat],0,0,1e6)<n){toast('修理所需銀幣或素材不足。');return false;}
 state.gold-=gold;state.inventory[mat]-=n;if(!state.inventory[mat])delete state.inventory[mat];
 const index=state.equipmentInstances.findIndex(x=>x.instanceId===id);state.equipmentInstances[index]=equipmentSystem.repair(inst);
 toast('裝備已修復。');onChange();save();render();return true;
}
return Object.freeze({preserveResources,equipItem,unequipItem,upgradeEquipment,repairEquipment});
}g.TalesWeaverEquipmentController=Object.freeze({create});})(window);
