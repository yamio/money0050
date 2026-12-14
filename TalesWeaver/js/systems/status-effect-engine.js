(function(root){'use strict';
const STATUS_DEFINITIONS=Object.freeze({
 poison:Object.freeze({label:'中毒',kind:'dot',targets:Object.freeze(['player']),action:'dot',dot:Object.freeze({mode:'stepped',rate:.01,intervalMs:1000,minDamage:1})}),
 slow:Object.freeze({label:'緩速',kind:'control',targets:Object.freeze(['player']),action:'attack_interval'}),
 freeze:Object.freeze({label:'凍結',kind:'control',targets:Object.freeze(['player']),action:'skip_action'}),
 weaken_atk:Object.freeze({label:'攻擊弱化',kind:'debuff',targets:Object.freeze(['player']),action:'weaken_atk'}),
 weaken_def:Object.freeze({label:'防禦弱化',kind:'debuff',targets:Object.freeze(['player']),action:'weaken_def'}),
 silence:Object.freeze({label:'沉默',kind:'control',targets:Object.freeze(['player','monster']),actions:Object.freeze({player:'silence',monster:'boss_damage_multiplier'}),multiplier:.9}),
 bleed_dot:Object.freeze({label:'流血',kind:'dot',targets:Object.freeze(['monster']),action:'dot',dot:Object.freeze({mode:'continuous',ratePerMagnitude:.25,maxRate:.04,minDamage:1})}),
 burn_dot:Object.freeze({label:'灼傷',kind:'dot',targets:Object.freeze(['monster']),action:'dot',dot:Object.freeze({mode:'continuous',ratePerMagnitude:.25,maxRate:.04,minDamage:1})}),
 poison_dot:Object.freeze({label:'中毒',kind:'dot',targets:Object.freeze(['monster']),action:'dot',dot:Object.freeze({mode:'continuous',ratePerMagnitude:.25,maxRate:.04,minDamage:1})}),
 stun:Object.freeze({label:'暈眩',kind:'control',targets:Object.freeze(['monster']),action:'skip_action'}),
 bind:Object.freeze({label:'束縛',kind:'control',targets:Object.freeze(['monster']),action:'damage_multiplier',multiplier:.85}),
 fear:Object.freeze({label:'恐懼',kind:'debuff',targets:Object.freeze(['monster']),action:'damage_multiplier',multiplier:.8})
});
function create(){
 const owners=new Map();
 const keyOf=value=>String(value);
 const listOf=key=>owners.get(key)||[];
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
 const definition=type=>STATUS_DEFINITIONS[String(type)]||null;
 const supports=(type,target)=>{const item=definition(type);return Boolean(item&&item.targets.includes(String(target)));};
 function apply(owner,effects,options={}){
  if(owner===undefined||owner===null||!Array.isArray(effects))return 0;
  const key=keyOf(owner),maxEffects=Math.max(1,Math.floor(Number(options.maxEffects)||8)),maxMagnitude=clamp(options.maxMagnitude===undefined ? .8 : options.maxMagnitude,0,1);
  const list=listOf(key);let accepted=0;
  for(const raw of effects){
   const type=String(raw&&raw.type||'');if(!STATUS_DEFINITIONS[type]||(options.targetType&&!supports(type,options.targetType)))continue;
   const durationRaw=raw&&(raw.durationMs!==undefined?raw.durationMs:raw.remainingMs);
   const duration=Math.max(0,Number(durationRaw)||0);if(duration<=0)continue;
   const magnitude=clamp(raw.magnitude,0,maxMagnitude),old=list.find(item=>item.type===type);
   if(old){old.remainingMs=Math.max(old.remainingMs,duration);old.magnitude=Math.max(old.magnitude,magnitude);if(Number.isFinite(Number(raw.tickDamageScale)))old.tickDamageScale=Math.max(0,Number(raw.tickDamageScale));}
   else if(list.length<maxEffects)list.push({type,remainingMs:duration,magnitude,carryMs:0,damageCarry:0,tickDamageScale:Math.max(0,Number(raw.tickDamageScale)||1)});
   else continue;
   accepted++;
  }
  if(list.length)owners.set(key,list);return accepted;
 }
 function advance(owner,amount,onEffect){
  const key=keyOf(owner),list=listOf(key);if(!list.length)return{expired:[],active:[],stopped:false};
  const elapsed=Math.max(0,Number(amount)||0),expired=[],remaining=[];let stopped=false;
  for(const effect of list){
   if(effect.remainingMs<=0)continue;
   const step=Math.min(elapsed,effect.remainingMs);
   if(typeof onEffect==='function'&&step>0){const result=onEffect(effect,step);if(result===false){stopped=true;break;}}
   effect.remainingMs-=step;
   if(effect.remainingMs>0)remaining.push(effect);else expired.push(effect.type);
  }
  if(stopped)owners.delete(key);else if(remaining.length)owners.set(key,remaining);else owners.delete(key);
  return{expired,active:stopped?[]:remaining.map(cloneEffect),stopped};
 }
 function calculateDotDamage(type,maxHp,magnitude,elapsedMs,carry=0,options={}){
  const config=definition(type)?.dot;if(!config)return{damage:0,carry:Math.max(0,Number(carry)||0)};
  const hp=Math.max(1,Number(maxHp)||1),elapsed=Math.max(0,Number(elapsedMs)||0),prior=Math.max(0,Number(carry)||0);
  if(config.mode==='stepped'){
   const interval=Math.max(1,Number(config.intervalMs)||1000),total=prior+elapsed,ticks=Math.floor(total/interval);
   return{damage:ticks>0?Math.max(Number(config.minDamage)||1,Math.floor(hp*config.rate))*ticks:0,carry:total%interval};
  }
  if(config.mode==='continuous'){
   const rate=Math.min(Number(config.maxRate)||1,Math.max(0,Number(magnitude)||0)*(Number(config.ratePerMagnitude)||0))*Math.max(0,Number(options.tickDamageScale)||1);
   const total=prior+hp*rate*elapsed/1000,dealt=Math.floor(total);
   return{damage:dealt,carry:total-dealt};
  }
  return{damage:0,carry:prior};
 }
 const cloneEffect=effect=>({type:effect.type,remainingMs:effect.remainingMs,magnitude:effect.magnitude,carryMs:effect.carryMs||0,damageCarry:effect.damageCarry||0,tickDamageScale:effect.tickDamageScale||1});
 function getActive(owner){return listOf(keyOf(owner)).map(cloneEffect);}
 function magnitude(owner,type){const effect=listOf(keyOf(owner)).find(item=>item.type===type&&item.remainingMs>0);return effect?clamp(effect.magnitude,0,.8):0;}
 function remove(owner,type){const key=keyOf(owner),next=listOf(key).filter(item=>item.type!==type);if(next.length)owners.set(key,next);else owners.delete(key);}
 function clear(owner){owners.delete(keyOf(owner));}
 function clearAll(){owners.clear();}
 return Object.freeze({apply,advanceTime:(owner,ms,fn)=>advance(owner,ms,fn),calculateDotDamage,getActive,magnitude,remove,clear,clearAll,definition,supports,definitions:STATUS_DEFINITIONS});
}
root.TalesWeaverStatusEffectEngine=Object.freeze({create,definitions:STATUS_DEFINITIONS});
})(window);
