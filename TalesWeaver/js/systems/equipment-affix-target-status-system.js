// Monster-facing adapter for the shared millisecond status timeline.
(function(root){'use strict';
function create(sharedEngine){
 const engine=sharedEngine||root.TalesWeaverStatusEffectEngine.create();
 const activeTargetKeys=new Set();
 const ownerKey=target=>target&&target.id?'monster:'+String(target.id):null;
 function apply(target,effects){
  const key=ownerKey(target);if(!key||!Array.isArray(effects)||!effects.length)return 0;
  const allowed=effects.filter(effect=>effect&&engine.supports(effect.type,'monster')&&Number(effect.durationMs)>0);
  const accepted=engine.apply(key,allowed,{maxEffects:8,maxMagnitude:.5});
  if(accepted)activeTargetKeys.add(key);
  return accepted;
 }
 function advanceTime(target,ms,maxHp){
  const key=ownerKey(target);if(!key)return{damage:0,expired:[],active:[]};
  let damage=0;
  const result=engine.advanceTime(key,ms,(effect,elapsed)=>{
   if(engine.definition(effect.type)?.kind!=='dot')return;
   const damagePerSecond=Math.max(1,Number(maxHp)||1)*Math.min(.04,effect.magnitude*.25)*Math.max(0,Number(effect.tickDamageScale)||1);
   const accumulated=(Number(effect.damageCarry)||0)+damagePerSecond*elapsed/1000;
   const dealt=Math.floor(accumulated);
   effect.damageCarry=accumulated-dealt;
   damage+=dealt;
  });
  if(!result.active.length)activeTargetKeys.delete(key);
  return{damage,expired:result.expired,active:result.active};
 }
 function resolveAction(target){
  const key=ownerKey(target);if(!key)return{skipTurn:false,damageMultiplier:1,active:[]};
  const active=engine.getActive(key);
  let skipTurn=false,damageMultiplier=1;
  active.forEach(effect=>{
   const definition=engine.definition(effect.type);if(!definition)return;
   const action=definition.actions?.monster||definition.action;
   if(action==='skip_action')skipTurn=true;
   else if(action==='damage_multiplier')damageMultiplier=Math.min(damageMultiplier,definition.multiplier);
   else if(action==='boss_damage_multiplier'&&target.isBoss)damageMultiplier=Math.min(damageMultiplier,definition.multiplier);
  });
  return{skipTurn,damageMultiplier,active:active.map(effect=>effect.type)};
 }
 function clear(target){const key=ownerKey(target);if(key){engine.clear(key);activeTargetKeys.delete(key);}}
 function clearAll(){activeTargetKeys.forEach(key=>engine.clear(key));activeTargetKeys.clear();}
 return Object.freeze({apply,advanceTime,resolveAction,clear,clearAll,getActive:target=>{const key=ownerKey(target);return key?engine.getActive(key):[];}});
}
root.TalesWeaverEquipmentAffixTargetStatusSystem=Object.freeze({create});
})(window);
