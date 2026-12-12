(function(g){'use strict';function create(d){
const {state,recipes,itemDefinitions,safeInt,addInventoryItem,checkAchievements,toast,pushLog,save,render,onChange,triggerEquipmentAffixes=()=>({})}=d;
function craftItem(recipeId){
 const recipe=recipes.find(entry=>entry.id===recipeId);if(!recipe||state.level<recipe.level)return false;
 const output=itemDefinitions[recipe.output];if(!output)return false;
 if(state.gold<recipe.gold){toast('銀幣不足，無法製作。');return false;}
 for(const [id,quantity] of Object.entries(recipe.ingredients)){if(safeInt(state.inventory[id],0,0,1000000)<quantity){toast('素材不足：'+itemDefinitions[id].name);return false;}}
 if(output.equipSlot?state.equipmentInstances.length>=5000:safeInt(state.inventory[recipe.output],0,0,1000000)>=output.maxStack){toast('背包或裝備個體已達上限。');return false;}
 Object.entries(recipe.ingredients).forEach(([id,quantity])=>{state.inventory[id]-=quantity;if(state.inventory[id]<=0)delete state.inventory[id];});
 state.gold-=recipe.gold;addInventoryItem(recipe.output,1);state.craftedCount++;triggerEquipmentAffixes('on_craft',{recipe,output,log:false});onChange();
 pushLog('製作完成：「'+output.name+'」。');toast('製作成功：'+output.name);checkAchievements();save();render();return true;
}
return Object.freeze({craftItem});
}g.TalesWeaverCraftingSystem=Object.freeze({create});})(window);
