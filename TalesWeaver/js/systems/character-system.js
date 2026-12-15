(function(g){'use strict';function create(d){
const {state,characters,Progression,startFor,effectiveStat,equipmentBonuses,
getCurrentHp,setCurrentHp,getCurrentSp,setCurrentSp,getCurrentMp,setCurrentMp,getCurrentFoe,getEnemyHp,setEnemyHp,
monsterAffixEffect,monsterRuntimeFlag,setMonsterRuntimeFlag,foeMaxHp,handlePlayerDefeat,getSuppressLog,pushLog}=d;
const statusEngine=d.statusEffectEngine||g.TalesWeaverStatusEffectEngine.create();
if(Array.isArray(state.playerStatusEffects)&&state.playerStatusEffects.length&&!statusEngine.getActive('player').length)statusEngine.apply('player',state.playerStatusEffects,{maxEffects:6,maxMagnitude:.8});
function syncPlayerStatuses(){state.playerStatusEffects=statusEngine.getActive('player');}
function maxHp(){const steps=Math.max(0,state.level-1);const hpGrowth=10*Math.min(steps,39)+11*Math.max(0,Math.min(steps-39,60))+12*Math.max(0,Math.min(steps-99,60))+13*Math.max(0,steps-159);return startFor(state.character,state.startingType).hp+hpGrowth+effectiveStat('def')*4+effectiveStat('mr')*2+equipmentBonuses().hp;}
function maxSp(){return startFor(state.character,state.startingType).sp+effectiveStat('int')*20+equipmentBonuses().sp;}
function maxMp(){return startFor(state.character,state.startingType).mp+effectiveStat('int')*10+equipmentBonuses().mp;}
function attackPower(){return Math.max(1,(6+state.level*2+(effectiveStat('stab')+effectiveStat('hack'))*2+characters[state.character].bonus+equipmentBonuses().atk)*(1-playerStatusMagnitude('weaken_atk')));}
function magicAttackPower(intScaling=4){return(8+state.level*2+effectiveStat('int')*intScaling+equipmentBonuses().matk)*(1-playerStatusMagnitude('weaken_atk'));}
function defense(){const growthScale=1+Math.max(0,state.level-1)/199*.25;return Math.max(0,Math.floor((1+Math.floor(effectiveStat('def')/3))*growthScale*(1-playerStatusMagnitude('weaken_def'))));}
function magicDefense(){return Math.max(0,Math.floor((1+Math.floor(effectiveStat('mr')/3)+equipmentBonuses().mdef)*(1-playerStatusMagnitude('weaken_def'))));}
const PLAYER_STATUS_TYPES=new Set(['poison','slow','freeze','stun','weaken_atk','weaken_def','silence','bleed_dot','burn_dot','poison_dot']);
const PLAYER_DOT_TYPES=new Set(['bleed_dot','burn_dot','poison_dot']);
function applyPlayerStatus(type,durationMs,magnitude=0,stackLimit=1){
 if(!PLAYER_STATUS_TYPES.has(type))return false;
 const accepted=statusEngine.apply('player',[{type,durationMs,magnitude,stackLimit}],{maxEffects:8,maxMagnitude:.8});
 if(!accepted)return false;
 syncPlayerStatuses();
 pushLog('你受到狀態效果：'+(statusEngine.definitions[type]?.label||type)+'。');
 return true;
}
function removePlayerStatus(type){
 const existed=statusEngine.getActive('player').some(effect=>effect.type===type);
 if(!existed)return false;
 statusEngine.remove('player',type);syncPlayerStatuses();
 if(!getSuppressLog())pushLog('狀態效果已解除：'+(statusEngine.definitions[type]?.label||type)+'。');
 return true;
}
function playerStatusMagnitude(type){return statusEngine.magnitude('player',type);}
function hasPlayerStatus(type){return statusEngine.getActive('player').some(effect=>effect.type===type&&effect.remainingMs>0);}
function advancePlayerStatusEffects(ms){
 if(!Number.isFinite(ms)||ms<=0)return;
 const result=statusEngine.advanceTime('player',ms,(effect,elapsed)=>{
  if(effect.type==='poison'){
   const total=(Number(effect.carryMs)||0)+elapsed,ticks=Math.floor(total/1000);effect.carryMs=total%1000;
   const damage=Math.max(1,Math.floor(maxHp()*.01))*ticks;
   if(damage>0&&getCurrentHp()>0){
    setCurrentHp(Math.max(0,getCurrentHp()-damage));
    if(!getSuppressLog())pushLog('中毒持續造成 '+damage+' 點傷害。');
    if(getCurrentHp()<=0){handlePlayerDefeat();return false;}
   }
   return;
  }
  if(!PLAYER_DOT_TYPES.has(effect.type))return;
  const damagePerSecond=Math.max(1,maxHp())*Math.min(.04,Math.max(0,Number(effect.magnitude)||0)*.25)*(Number.isFinite(Number(effect.tickDamageScale))?Math.max(0,Number(effect.tickDamageScale)):1);
  const accumulated=(Number(effect.damageCarry)||0)+damagePerSecond*elapsed/1000;
  const damage=Math.floor(accumulated);effect.damageCarry=accumulated-damage;
  if(damage>0&&getCurrentHp()>0){
   setCurrentHp(Math.max(0,getCurrentHp()-damage));
   if(!getSuppressLog())pushLog((statusEngine.definitions[effect.type]?.label||effect.type)+'持續造成 '+damage+' 點傷害。');
   if(getCurrentHp()<=0){handlePlayerDefeat();return false;}
  }
 });
 syncPlayerStatuses();
 if(!getSuppressLog())result.expired.forEach(type=>pushLog('狀態效果已解除：'+(statusEngine.definitions[type]?.label||type)+'。'));
}
function advanceResources(ms){
 if(!Number.isFinite(ms)||ms<=0)return;advancePlayerStatusEffects(ms);const seconds=ms/1000;
 setCurrentSp(Math.min(maxSp(),getCurrentSp()+(3+effectiveStat('mr')*.2)*seconds));
 setCurrentMp(Math.min(maxMp(),getCurrentMp()+(1+effectiveStat('mr')*.1)*seconds));
 const foe=getCurrentFoe(),regen=state.autoBattle?monsterAffixEffect(foe,'proc_regen_per_second'):null,eternalRegen=state.autoBattle&&monsterRuntimeFlag('phase_eternal')?.02:0;
 if((regen||eternalRegen>0)&&getEnemyHp()>0){const rate=Math.max(eternalRegen,Math.min(.05,Number(regen&&regen.effect_value)||0)),runtime=monsterRuntimeFlag('regen'),carry=runtime&&Number.isFinite(runtime.carry)?runtime.carry:0,total=carry+foeMaxHp()*rate*seconds,restored=Math.floor(total);setMonsterRuntimeFlag('regen',{carry:total-restored});if(restored>0)setEnemyHp(Math.min(foeMaxHp(),getEnemyHp()+restored));}
}
function expNeeded(){return Progression.expRequired(state.level);}
function attackInterval(){const haste=Math.min(.7,(effectiveStat('agi')+effectiveStat('dex')*.5)*.015+Math.max(0,equipmentBonuses().attackSpeedPct)),slow=playerStatusMagnitude('slow');return Math.max(850,2500*(1-haste)*(1+slow));}
return Object.freeze({maxHp,maxSp,maxMp,attackPower,magicAttackPower,defense,magicDefense,applyPlayerStatus,removePlayerStatus,playerStatusMagnitude,hasPlayerStatus,advancePlayerStatusEffects,advanceResources,expNeeded,attackInterval});
}g.TalesWeaverCharacterSystem=Object.freeze({create});})(window);
