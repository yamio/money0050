// Monster-facing adapter for the shared millisecond status timeline.
(function(root){'use strict';
function create(sharedEngine){
 const engine=sharedEngine||root.TalesWeaverStatusEffectEngine.create();
 const activeTargetKeys=new Set();
 const ownerKey=target=>target&&target.id?'monster:'+String(target.id):null;
 function apply(target,effects){
  const key=ownerKey(target);if(!key||!Array.isArray(effects)||!effects.length)return 0;
  const valid=effects.filter(effect=>effect&&Number(effect.durationMs)>0);
  const accepted=engine.apply(key,valid,{targetType:'monster',maxEffects:8,maxMagnitude:.5});
  if(accepted)activeTargetKeys.add(key);
  return accepted;
 }
 function advanceTime(target,ms,maxHp){
  const key=ownerKey(target);if(!key)return{damage:0,expired:[],active:[]};
  let damage=0;const damageByType={},activeMsByType={};
  const result=engine.advanceTime(key,ms,(effect,elapsed)=>{
   activeMsByType[effect.type]=(activeMsByType[effect.type]||0)+elapsed;
   if(engine.definition(effect.type)?.kind!=='dot')return;
   const dot=engine.calculateDotDamage(effect.type,maxHp,effect.magnitude,elapsed,effect.damageCarry||0,{tickDamageScale:effect.tickDamageScale});
   effect.damageCarry=dot.carry;
   damageByType[effect.type]=(damageByType[effect.type]||0)+dot.damage;
   damage+=dot.damage;
  });
  if(!result.active.length)activeTargetKeys.delete(key);
  return{damage,damageByType,activeMsByType,expired:result.expired,active:result.active};
 }
 function resolveAction(target){
  const key=ownerKey(target);if(!key)return{skipTurn:false,damageMultiplier:1,active:[]};
  const active=engine.getActive(key);
  let skipTurn=false,damageMultiplier=1,silenced=false;
  active.forEach(effect=>{
   const definition=engine.definition(effect.type);if(!definition)return;
   const action=definition.actions?.monster||definition.action;
   if(action==='skip_action')skipTurn=true;
   else if(action==='damage_multiplier')damageMultiplier=Math.min(damageMultiplier,definition.multiplier);
   else if(action==='silence_boss_magic'&&target.isBoss)silenced=true;
  });
  return{skipTurn,damageMultiplier,silenced,active:active.map(effect=>effect.type)};
 }
 function clear(target){const key=ownerKey(target);if(key){engine.clear(key);activeTargetKeys.delete(key);}}
 function clearAll(){activeTargetKeys.forEach(key=>engine.clear(key));activeTargetKeys.clear();}
 return Object.freeze({apply,advanceTime,resolveAction,clear,clearAll,getActive:target=>{const key=ownerKey(target);return key?engine.getActive(key):[];}});
}
root.TalesWeaverEquipmentAffixTargetStatusSystem=Object.freeze({create});
})(window);
