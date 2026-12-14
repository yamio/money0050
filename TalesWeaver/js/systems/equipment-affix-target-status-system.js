// Monster-facing adapter for the shared status effect engine.
(function(root){'use strict';
function create(sharedEngine){
 const engine=sharedEngine||root.TalesWeaverStatusEffectEngine.create();
 const activeTargetKeys=new Set();
 const ownerKey=target=>target&&target.id?'monster:'+String(target.id):null;
 function apply(target,effects){
  const key=ownerKey(target);if(!key||!Array.isArray(effects)||!effects.length)return 0;
  const allowed=effects.filter(effect=>effect&&['bleed_dot','burn_dot','poison_dot','stun','bind','silence','fear'].includes(effect.type));
  const accepted=engine.apply(key,allowed,{durationUnit:'turn',maxEffects:8,maxMagnitude:.5});
  if(accepted)activeTargetKeys.add(key);
  return accepted;
 }
 function tick(target,maxHp){
  const key=ownerKey(target);if(!key)return{damage:0,skipTurn:false,damageMultiplier:1,active:[]};
  let damage=0,skipTurn=false,damageMultiplier=1;
  const result=engine.advanceTurn(key,1,effect=>{
   if(['bleed_dot','burn_dot','poison_dot'].includes(effect.type))damage+=Math.max(1,Math.floor(Math.max(1,Number(maxHp)||1)*Math.min(.04,effect.magnitude*.25)));
   else if(effect.type==='stun')skipTurn=true;
   else if(effect.type==='bind')damageMultiplier=Math.min(damageMultiplier,.85);
   else if(effect.type==='fear')damageMultiplier=Math.min(damageMultiplier,.8);
   else if(effect.type==='silence'&&target.isBoss)damageMultiplier=Math.min(damageMultiplier,.9);
  });
  return{damage,skipTurn,damageMultiplier,active:result.active.map(effect=>effect.type)};
 }
 function clear(target){const key=ownerKey(target);if(key){engine.clear(key);activeTargetKeys.delete(key);}}
 function clearAll(){activeTargetKeys.forEach(key=>engine.clear(key));activeTargetKeys.clear();}
 return Object.freeze({apply,tick,clear,clearAll,getActive:target=>{const key=ownerKey(target);return key?engine.getActive(key):[];}});
}
root.TalesWeaverEquipmentAffixTargetStatusSystem=Object.freeze({create});
})(window);
