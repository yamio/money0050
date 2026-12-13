(function(g){'use strict';function create(d){
const {state,characters,Progression,startFor,effectiveStat,equipmentBonuses,
getCurrentHp,setCurrentHp,getCurrentSp,setCurrentSp,getCurrentMp,setCurrentMp,getCurrentFoe,getEnemyHp,setEnemyHp,
monsterAffixEffect,monsterRuntimeFlag,setMonsterRuntimeFlag,foeMaxHp,handlePlayerDefeat,getSuppressLog,pushLog}=d;
function maxHp(){const steps=Math.max(0,state.level-1);const hpGrowth=10*Math.min(steps,39)+11*Math.max(0,Math.min(steps-39,60))+12*Math.max(0,Math.min(steps-99,60))+13*Math.max(0,steps-159);return startFor(state.character,state.startingType).hp+hpGrowth+effectiveStat('def')*4+equipmentBonuses().hp;}
function maxSp(){return startFor(state.character,state.startingType).sp+effectiveStat('int')*20+equipmentBonuses().sp;}
function maxMp(){return startFor(state.character,state.startingType).mp+effectiveStat('int')*10+equipmentBonuses().mp;}
function attackPower(){return Math.max(1,(6+state.level*2+(effectiveStat('stab')+effectiveStat('hack'))*2+characters[state.character].bonus+equipmentBonuses().atk)*(1-playerStatusMagnitude('weaken_atk')));}
function magicAttackPower(intScaling=4){return(8+state.level*2+effectiveStat('int')*intScaling+equipmentBonuses().matk)*(1-playerStatusMagnitude('weaken_atk'));}
function defense(){const growthScale=1+Math.max(0,state.level-1)/199*.25;return Math.max(0,Math.floor((1+Math.floor(effectiveStat('def')/3))*growthScale*(1-playerStatusMagnitude('weaken_def'))));}
function magicDefense(){return Math.max(0,Math.floor((1+Math.floor(effectiveStat('mr')/3)+equipmentBonuses().mdef)*(1-playerStatusMagnitude('weaken_def'))));}
function applyPlayerStatus(type,durationMs,magnitude=0){
 const allowed=['poison','slow','freeze','weaken_atk','weaken_def','silence'];if(!allowed.includes(type))return;
 if(!Array.isArray(state.playerStatusEffects))state.playerStatusEffects=[];
 const existing=state.playerStatusEffects.find(effect=>effect&&effect.type===type);
 if(existing){existing.remainingMs=Math.max(existing.remainingMs,durationMs);existing.magnitude=Math.max(existing.magnitude,magnitude);}
 else if(state.playerStatusEffects.length<6)state.playerStatusEffects.push({type,remainingMs:durationMs,magnitude,carryMs:0});
 pushLog('你受到狀態效果：'+({poison:'中毒',slow:'緩速',freeze:'凍結',weaken_atk:'攻擊弱化',weaken_def:'防禦弱化',silence:'沉默（無法施放技能）'}[type])+'。');
}
function playerStatusMagnitude(type){const effect=(state.playerStatusEffects||[]).find(entry=>entry&&entry.type===type&&entry.remainingMs>0);return effect?Math.max(0,Math.min(.8,Number(effect.magnitude)||0)):0;}
function advancePlayerStatusEffects(ms){
 if(!Array.isArray(state.playerStatusEffects)||!state.playerStatusEffects.length)return;const remaining=[];
 for(const effect of state.playerStatusEffects){if(!effect||!Number.isFinite(effect.remainingMs)||effect.remainingMs<=0)continue;const elapsed=Math.min(ms,effect.remainingMs);
  if(effect.type==='poison'){const total=Math.max(0,Number(effect.carryMs)||0)+elapsed,ticks=Math.floor(total/1000);effect.carryMs=total%1000;if(ticks>0&&getCurrentHp()>0){const damage=Math.max(1,Math.floor(maxHp()*.01))*ticks;setCurrentHp(Math.max(0,getCurrentHp()-damage));if(!getSuppressLog())pushLog('中毒持續造成 '+damage+' 點傷害。');if(getCurrentHp()<=0){handlePlayerDefeat();state.playerStatusEffects=[];return;}}}
  effect.remainingMs-=elapsed;if(effect.remainingMs>0)remaining.push(effect);else if(!getSuppressLog())pushLog('狀態效果已解除：'+effect.type+'。');
 }
 state.playerStatusEffects=remaining;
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
return Object.freeze({maxHp,maxSp,maxMp,attackPower,magicAttackPower,defense,magicDefense,applyPlayerStatus,playerStatusMagnitude,advancePlayerStatusEffects,advanceResources,expNeeded,attackInterval});
}g.TalesWeaverCharacterSystem=Object.freeze({create});})(window);
