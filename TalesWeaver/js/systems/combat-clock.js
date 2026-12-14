(function(root){'use strict';
function create(){
 const subscribers=new Map();
 let nextOrder=0,nowMs=0,tickCount=0,paused=false,advancing=false;
 function register(id,priority,handler){
  const key=String(id||'').trim();
  if(!key)throw new TypeError('CombatClock subscriber id is required');
  if(typeof handler!=='function')throw new TypeError('CombatClock subscriber handler must be a function');
  if(subscribers.has(key))throw new Error('Duplicate CombatClock subscriber: '+key);
  const entry={id:key,priority:Number.isFinite(Number(priority))?Number(priority):0,order:nextOrder++,handler};
  subscribers.set(key,entry);
  return()=>subscribers.delete(key);
 }
 function unregister(id){return subscribers.delete(String(id));}
 function tick(deltaMs,context){
  const elapsed=Number(deltaMs);
  if(!Number.isFinite(elapsed)||elapsed<=0)return Object.freeze({advancedMs:0,nowMs,tickCount,paused});
  if(paused)return Object.freeze({advancedMs:0,nowMs,tickCount,paused});
  if(advancing)throw new Error('CombatClock does not allow re-entrant ticks');
  advancing=true;
  nowMs+=elapsed;
  tickCount++;
  const currentNow=nowMs,currentTick=tickCount;
  const ordered=[...subscribers.values()].sort((a,b)=>a.priority-b.priority||a.order-b.order);
  try{
   for(const subscriber of ordered)subscriber.handler(elapsed,currentNow,currentTick,context);
  }finally{advancing=false;}
  return Object.freeze({advancedMs:elapsed,nowMs,tickCount,paused});
 }
 function pause(){paused=true;}
 function resume(){paused=false;}
 function reset(value=0){
  if(advancing)throw new Error('CombatClock cannot reset during a tick');
  nowMs=Math.max(0,Number(value)||0);tickCount=0;
 }
 function snapshot(){return Object.freeze({nowMs,tickCount,paused,subscriberCount:subscribers.size});}
 return Object.freeze({register,unregister,tick,advance:tick,pause,resume,reset,now:()=>nowMs,getTickCount:()=>tickCount,isPaused:()=>paused,snapshot});
}
root.TalesWeaverCombatClock=Object.freeze({create});
})(window);
