// Monster-facing adapter for the shared millisecond status timeline.
(function(root){'use strict';
function create(sharedEngine){
 const engine=sharedEngine||root.TalesWeaverStatusEffectEngine.create();
 const activeTargetKeys=new Set();
 const ownerKey=target=>target&&target.id?'monster:'+String(target.id):null;
 const DOT_TYPES=new Set(['bleed_dot','burn_dot','poison_dot']);
 function apply(target,effects,actionIntervalMs=2500){
  const key=ownerKey(target);if(!key||!Array.isArray(effects)||!effects.length)return 0;
  const interval=Math.max(850,Number(actionIntervalMs)||2500);
  const allowed=effects.filter(effect=>effect&&['bleed_dot','burn_dot','poison_dot','stun','bind','silence','fear'].includes(effect.type))
   .map(effect=>({...effect,durationMs:Number.isFinite(Number(effect.durationMs))?Number(effect.durationMs):Math.max(1,Number(effect.duration)||1)*interval,tickDamageScale:1000/interval}));
  const accepted=engine.apply(key,allowed,{maxEffects:8,maxMagnitude:.5});
  if(accepted)activeTargetKeys.add(key);
  return accepted;
 }
 function advanceTime(target,ms,maxHp){
  const key=ownerKey(target);if(!key)return{damage:0,expired:[],active:[]};
  let damage=0;
  const result=engine.advanceTime(key,ms,(effect,elapsed)=>{
   if(!DOT_TYPES.has(effect.type))return;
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
   if(effect.type==='stun')skipTurn=true;
   else if(effect.type==='bind')damageMultiplier=Math.min(damageMultiplier,.85);
   else if(effect.type==='fear')damageMultiplier=Math.min(damageMultiplier,.8);
   else if(effect.type==='silence'&&target.isBoss)damageMultiplier=Math.min(damageMultiplier,.9);
  });
  return{skipTurn,damageMultiplier,active:active.map(effect=>effect.type)};
 }
 function clear(target){const key=ownerKey(target);if(key){engine.clear(key);activeTargetKeys.delete(key);}}
 function clearAll(){activeTargetKeys.forEach(key=>engine.clear(key));activeTargetKeys.clear();}
 return Object.freeze({apply,advanceTime,resolveAction,clear,clearAll,getActive:target=>{const key=ownerKey(target);return key?engine.getActive(key):[];}});
}
root.TalesWeaverEquipmentAffixTargetStatusSystem=Object.freeze({create});
})(window);
