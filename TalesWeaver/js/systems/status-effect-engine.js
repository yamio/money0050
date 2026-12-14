(function(root){'use strict';
const STATUS_DEFINITIONS=Object.freeze({
 poison:{label:'中毒',kind:'dot'},slow:{label:'緩速',kind:'control'},freeze:{label:'凍結',kind:'control'},
 weaken_atk:{label:'攻擊弱化',kind:'debuff'},weaken_def:{label:'防禦弱化',kind:'debuff'},silence:{label:'沉默',kind:'control'},
 bleed_dot:{label:'流血',kind:'dot'},burn_dot:{label:'灼傷',kind:'dot'},poison_dot:{label:'中毒',kind:'dot'},
 stun:{label:'暈眩',kind:'control'},bind:{label:'束縛',kind:'control'},fear:{label:'恐懼',kind:'debuff'}
});
function create(){
 const owners=new Map();
 const keyOf=value=>String(value);
 const listOf=key=>owners.get(key)||[];
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
 function apply(owner,effects,options={}){
  if(owner===undefined||owner===null||!Array.isArray(effects))return 0;
  const key=keyOf(owner),unit=options.durationUnit==='turn'?'turn':'ms',maxEffects=Math.max(1,Math.floor(Number(options.maxEffects)||8)),maxMagnitude=clamp(options.maxMagnitude===undefined ? .8 : options.maxMagnitude,0,1);
  const list=listOf(key);let accepted=0;
  for(const raw of effects){
   const type=String(raw&&raw.type||'');if(!STATUS_DEFINITIONS[type])continue;
   const durationRaw=raw&&(raw.durationMs!==undefined?raw.durationMs:raw.duration!==undefined?raw.duration:raw.remainingMs!==undefined?raw.remainingMs:raw.remaining);
   const duration=Math.max(0,Number(durationRaw)||0);if(duration<=0)continue;
   const magnitude=clamp(raw.magnitude,0,maxMagnitude),old=list.find(item=>item.type===type&&item.durationUnit===unit);
   if(old){old.remaining=Math.max(old.remaining,duration);old.magnitude=Math.max(old.magnitude,magnitude);if(unit==='ms')old.carryMs=Math.max(0,Number(old.carryMs)||0);}
   else if(list.length<maxEffects)list.push({type,durationUnit:unit,remaining:duration,magnitude,carryMs:0});
   else continue;
   accepted++;
  }
  if(list.length)owners.set(key,list);return accepted;
 }
 function advance(owner,amount,unit,onEffect){
  const key=keyOf(owner),list=listOf(key);if(!list.length)return{expired:[],active:[],stopped:false};
  const elapsed=Math.max(0,Number(amount)||0),expired=[],remaining=[];let stopped=false;
  for(const effect of list){
   if(effect.durationUnit!==unit||effect.remaining<=0){if(effect.remaining>0)remaining.push(effect);continue;}
   const step=Math.min(elapsed,effect.remaining);
   if(typeof onEffect==='function'&&step>0){const result=onEffect(effect,step);if(result===false){stopped=true;break;}}
   effect.remaining-=step;
   if(effect.remaining>0)remaining.push(effect);else expired.push(effect.type);
  }
  if(stopped)owners.delete(key);else if(remaining.length)owners.set(key,remaining);else owners.delete(key);
  return{expired,active:stopped?[]:remaining.map(cloneEffect),stopped};
 }
 const cloneEffect=effect=>effect.durationUnit==='ms'?{type:effect.type,remainingMs:effect.remaining,magnitude:effect.magnitude,carryMs:effect.carryMs||0}:{type:effect.type,remaining:effect.remaining,magnitude:effect.magnitude};
 function getActive(owner){return listOf(keyOf(owner)).map(cloneEffect);}
 function magnitude(owner,type){const effect=listOf(keyOf(owner)).find(item=>item.type===type&&item.remaining>0);return effect?clamp(effect.magnitude,0,.8):0;}
 function remove(owner,type){const key=keyOf(owner),next=listOf(key).filter(item=>item.type!==type);if(next.length)owners.set(key,next);else owners.delete(key);}
 function clear(owner){owners.delete(keyOf(owner));}
 function clearAll(){owners.clear();}
 return Object.freeze({apply,advanceTime:(owner,ms,fn)=>advance(owner,ms,'ms',fn),advanceTurn:(owner,turns=1,fn)=>advance(owner,turns,'turn',fn),getActive,magnitude,remove,clear,clearAll,definitions:STATUS_DEFINITIONS});
}
root.TalesWeaverStatusEffectEngine=Object.freeze({create,definitions:STATUS_DEFINITIONS});
})(window);
