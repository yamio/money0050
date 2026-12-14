// Data-driven runtime for equipment affix procs.
(function(root){
 'use strict';
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,Number(v)||0));
 function create(config){
  const getAffixes=typeof config.getEquippedAffixes==='function'?config.getEquippedAffixes:()=>[];
  const random=typeof config.random==='function'?config.random:Math.random;
  const getHp=config.getCurrentHp||(()=>0),setHp=config.setCurrentHp||(()=>{});
  const getMaxHp=config.maxHp||(()=>1),getMp=config.getCurrentMp||(()=>0),setMp=config.setCurrentMp||(()=>{});
  const getMaxMp=config.maxMp||(()=>1),getSp=config.getCurrentSp||(()=>0),setSp=config.setCurrentSp||(()=>{});
  const getMaxSp=config.maxSp||(()=>1),log=typeof config.pushLog==='function'?config.pushLog:()=>{};
  function isActiveAffix(affix){return !!(affix&&affix.effect_type==='proc'&&affix.effect_code);}
  function trigger(event,context={}){
   const result={bonusDamage:0,damageReduction:0,healing:0,mpRestore:0,spRestore:0,goldMultiplier:0,dropMultiplier:0,revive:false,statusEffects:[],procs:[]};
   for(const affix of getAffixes()||[]){
    if(!isActiveAffix(affix)||affix.trigger!==event)continue;
    const chance=clamp(affix.proc_chance,0,.75);
    if(chance<=0||random()>=chance)continue;
    const value=clamp(affix.effect_value,0,.5),code=String(affix.effect_code);
    switch(code){
     case 'lifesteal': result.healing+=Math.floor(Math.max(0,Number(context.damage)||0)*value);break;
     case 'mana_leech': result.mpRestore+=Math.max(1,Math.floor((Number(context.damage)||0)*value*.5));break;
     case 'bonus_damage': result.bonusDamage+=Math.floor(Math.max(0,Number(context.damage)||0)*value);break;
     case 'execute_damage': if(Number(context.targetHpPct)<=.3)result.bonusDamage+=Math.floor(Math.max(0,Number(context.damage)||0)*value*1.75);break;
     case 'boss_damage': if(context.foe&&context.foe.isBoss)result.bonusDamage+=Math.floor(Math.max(0,Number(context.damage)||0)*value*1.5);break;
     case 'damage_reduction': result.damageReduction=Math.min(.5,result.damageReduction+value);break;
     case 'kill_heal': result.healing+=Math.max(1,Math.floor(getMaxHp()*value));break;
     case 'gold_bonus': result.goldMultiplier=Math.min(.5,result.goldMultiplier+value);break;
     case 'drop_bonus': result.dropMultiplier=Math.min(.5,result.dropMultiplier+value);break;
     case 'revive': result.revive=true;result.healing=Math.max(result.healing,Math.floor(getMaxHp()*Math.max(.1,value)));break;
     case 'bleed_dot': case 'burn_dot': case 'poison_dot': case 'stun': case 'bind': case 'silence': case 'fear': {const actionCount=code==='stun'?1:(['bind','silence','fear'].includes(code)?2:3),actionIntervalMs=Math.max(850,Number(context.actionIntervalMs)||2500);result.statusEffects.push({type:code,magnitude:value,durationMs:actionCount*actionIntervalMs,tickDamageScale:1000/actionIntervalMs});break;}
    }
    result.procs.push(affix.name||affix.affix_id);
   }
   if(result.healing>0&&event!=='on_lethal')setHp(Math.min(getMaxHp(),getHp()+result.healing));
   if(result.mpRestore>0)setMp(Math.min(getMaxMp(),getMp()+result.mpRestore));
   if(result.spRestore>0)setSp(Math.min(getMaxSp(),getSp()+result.spRestore));
   if(result.procs.length&&context.log!==false)log('裝備詞綴觸發：'+result.procs.join('、')+'。');
   return result;
  }
  function getActiveCount(){let count=0;for(const affix of getAffixes()||[])if(isActiveAffix(affix))count++;return count;}
  return Object.freeze({trigger,getActiveCount});
 }
 root.TalesWeaverEquipmentAffixEffectSystem=Object.freeze({create});
})(window);
