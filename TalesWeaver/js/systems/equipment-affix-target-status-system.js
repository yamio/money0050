// Runtime status effects applied to enemies by equipment affixes. State is intentionally transient.
(function(root){'use strict';
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,Number(v)||0));
 function create(){const targets=new Map();
  function apply(target,effects){if(!target||!target.id||!Array.isArray(effects)||!effects.length)return 0;let list=targets.get(String(target.id))||[];
   for(const raw of effects){const type=String(raw&&raw.type||'');if(!['bleed_dot','burn_dot','poison_dot','stun','bind','silence','fear'].includes(type))continue;const duration=Math.floor(clamp(raw.duration,1,5)),magnitude=clamp(raw.magnitude,0,.5),old=list.find(x=>x.type===type);if(old){old.remaining=Math.max(old.remaining,duration);old.magnitude=Math.max(old.magnitude,magnitude);}else list.push({type,remaining:duration,magnitude});}
   targets.set(String(target.id),list.slice(0,8));return effects.length;}
  function tick(target,maxHp){if(!target||!target.id)return{damage:0,skipTurn:false,damageMultiplier:1,active:[]};const key=String(target.id),list=targets.get(key)||[];let damage=0,skipTurn=false,damageMultiplier=1;
   for(const s of list){if(s.remaining<=0)continue;if(['bleed_dot','burn_dot','poison_dot'].includes(s.type))damage+=Math.max(1,Math.floor(Math.max(1,Number(maxHp)||1)*Math.min(.04,s.magnitude*.25)));else if(s.type==='stun')skipTurn=true;else if(s.type==='bind')damageMultiplier=Math.min(damageMultiplier,.85);else if(s.type==='fear')damageMultiplier=Math.min(damageMultiplier,.8);else if(s.type==='silence'&&target.isBoss)damageMultiplier=Math.min(damageMultiplier,.9);s.remaining--;}
   const active=list.filter(s=>s.remaining>0);if(active.length)targets.set(key,active);else targets.delete(key);return{damage,skipTurn,damageMultiplier,active:active.map(s=>s.type)};}
  function clear(target){if(target&&target.id)targets.delete(String(target.id));}
  function clearAll(){targets.clear();}
  return Object.freeze({apply,tick,clear,clearAll,getActive:target=>(targets.get(String(target&&target.id))||[]).map(x=>({...x}))});}
 root.TalesWeaverEquipmentAffixTargetStatusSystem=Object.freeze({create});
})(window);
