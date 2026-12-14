(function(g){'use strict';function create(d){
const {monstersById,monsterAffixDefinitions,monsterAffixEffectRows,monsterAffixRuleRows,monsterAffixGenerator,state,economyConfig,
getCurrentMap,getCurrentFoe,getCurrentMonsterInstance,setCurrentMonsterInstance,getEnemyHp,setEnemyHp,getCurrentHp,setCurrentHp,
maxHp,clearPlayerStatuses=()=>{},getPlayerDefeatedThisAction,setPlayerDefeatedThisAction,getSuppressLog,setBattleStatus,pushLog,onRecoveryFee}=d;
let instanceSequence=0;
function createInstance(foe,savedInstance=null){
 if(!foe||foe.isBoss||String(foe.monsterType||'').toUpperCase()==='BOSS')return null;
 const definition=monstersById[foe.id];if(!definition)throw new Error('無法建立怪物個體：找不到原始怪物 '+foe.id);
 if(savedInstance&&savedInstance.monsterId===foe.id){try{return g.TalesWeaverMonsterInstance.restore(savedInstance,monstersById,monsterAffixDefinitions);}catch(_){/* 舊版或損壞的個體資料改建新個體。 */}}
 const seed=Math.floor(Math.random()*0x7fffffff),generated=monsterAffixGenerator.generate(definition,{seed,mapLevel:Math.max(1,Number(getCurrentMap().minLevel)||Number(definition.level)||1)});
 instanceSequence++;const goldMin=Math.max(0,Number(generated.stats.goldMin)||0),goldMax=Math.max(goldMin,Number(generated.stats.goldMax)||goldMin),rewardGold=goldMin+Math.floor(Math.random()*(goldMax-goldMin+1));
 return g.TalesWeaverMonsterInstance.create(definition,generated,{instanceId:'mi-'+seed.toString(36)+'-'+instanceSequence.toString(36),seed,currentHp:generated.stats.hp,rewardGold});
}
function effectiveFoeStats(foe=getCurrentFoe()){const instance=getCurrentMonsterInstance();if(!foe||foe.isBoss||String(foe.monsterType||'').toUpperCase()==='BOSS')return foe||{};return instance&&instance.monsterId===foe.id?{...foe,...instance.stats}:foe;}
function monsterAffixEffect(foe,effectCode){const instance=getCurrentMonsterInstance();if(!foe||foe.isBoss||!instance||instance.monsterId!==foe.id)return null;for(const affixId of instance.affixIds){const effect=monsterAffixEffectRows.find(row=>row.affix_id===affixId&&row.effect_code===effectCode);if(effect)return effect;}return null;}
function monsterRuntimeFlag(type){const instance=getCurrentMonsterInstance();if(!instance)return null;return instance.runtimeEffects.find(effect=>effect&&effect.type===type)||null;}
function setMonsterRuntimeFlag(type,values={}){const instance=getCurrentMonsterInstance();if(!instance)return;const existing=monsterRuntimeFlag(type);if(existing)Object.assign(existing,values);else if(instance.runtimeEffects.length<20)instance.runtimeEffects.push({type,...values});}
function monsterEffectValue(foe,code,fallback=0){const effect=monsterAffixEffect(foe,code),value=effect?Number(effect.effect_value):fallback;return Number.isFinite(value)?Math.max(0,value):fallback;}
function monsterFlagValue(type,key,fallback=0){const flag=monsterRuntimeFlag(type),value=flag&&Number(flag[key]);return Number.isFinite(value)?value:fallback;}
function foeMaxHp(foe=getCurrentFoe()){return Math.max(1,Number(effectiveFoeStats(foe).hp)||Number(foe&&foe.hp)||1);}
function triggerMonsterThresholdEffects(foe){
 const instance=getCurrentMonsterInstance(),enemyHp=getEnemyHp();
 if(!foe||foe.isBoss||!instance||instance.monsterId!==foe.id||enemyHp<=0)return;
 const ratio=enemyHp/foeMaxHp(foe),single=monsterEffectValue(foe,'proc_summon_minion');
 if(ratio<=.7&&single>0&&!monsterRuntimeFlag('summoner_triggered')){setMonsterRuntimeFlag('summoner_triggered',{used:true});const existing=monsterRuntimeFlag('summons_triggered'),count=Math.min(3,(existing?existing.count:0)+1);setMonsterRuntimeFlag('summons_triggered',{count,turn:existing?existing.turn:0});pushLog('魔物「'+foe.name+'」召喚 1 隻支援單位！');}
 const apocalypse=monsterEffectValue(foe,'proc_apocalypse_summon');
 if(ratio<=.4&&apocalypse>0&&!monsterRuntimeFlag('apocalypse_triggered')){setMonsterRuntimeFlag('apocalypse_triggered',{used:true});const existing=monsterRuntimeFlag('summons_triggered'),count=Math.min(3,(existing?existing.count:0)+Math.max(1,Math.floor(apocalypse)));setMonsterRuntimeFlag('summons_triggered',{count,turn:existing?existing.turn:0});pushLog('魔物「'+foe.name+'」發動末日召喚，增援 '+Math.max(1,Math.floor(apocalypse))+' 隻單位！');}
 if(ratio<=.5&&!monsterRuntimeFlag('mirror_triggered')){const mirror=monsterEffectValue(foe,'proc_mirror_clone');if(mirror>0){const shield=Math.max(1,Math.floor(foeMaxHp(foe)*Math.min(.8,mirror)));setMonsterRuntimeFlag('mirror_triggered',{active:true,shield,maxShield:shield});pushLog('魔物「'+foe.name+'」召喚鏡像分身，形成額外防護！');}}
 if(ratio<=.5&&!monsterRuntimeFlag('phase_cataclysm')&&monsterEffectValue(foe,'proc_phase_cataclysm')>0){setMonsterRuntimeFlag('phase_cataclysm',{active:true});pushLog('魔物「'+foe.name+'」進入災厄階段，攻擊大幅提升！');}
 if(ratio<=.5&&!monsterRuntimeFlag('phase_eternal')&&monsterEffectValue(foe,'proc_phase_eternal')>0){setMonsterRuntimeFlag('phase_eternal',{active:true});const healed=Math.max(1,Math.floor(foeMaxHp(foe)*.2));setEnemyHp(Math.min(foeMaxHp(foe),getEnemyHp()+healed));pushLog('魔物「'+foe.name+'」進入永恆階段，恢復 '+healed+' HP 並獲得再生！');}
}
function applyMonsterDefenses(foe,rawDamage){
 const instance=getCurrentMonsterInstance();if(!foe||foe.isBoss||!instance||instance.monsterId!==foe.id)return rawDamage;
 const count=monsterFlagValue('player_hit_counter','value',0)+1;setMonsterRuntimeFlag('player_hit_counter',{value:count});
 const periodic=monsterEffectValue(foe,'proc_shield_periodic');
 if(periodic>0&&count%4===0&&!monsterRuntimeFlag('periodic_shield')?.shield){const shield=Math.max(1,Math.floor(foeMaxHp(foe)*Math.min(.8,periodic)));setMonsterRuntimeFlag('periodic_shield',{shield});pushLog('魔物「'+foe.name+'」啟動週期護盾（'+shield+'）。');}
 const lowShield=monsterEffectValue(foe,'proc_shield_low_hp');
 if(lowShield>0&&getEnemyHp()<=foeMaxHp(foe)*.3&&!monsterRuntimeFlag('low_hp_shield_used')){const shield=Math.max(1,Math.floor(foeMaxHp(foe)*Math.min(.8,lowShield)));setMonsterRuntimeFlag('low_hp_shield',{shield});setMonsterRuntimeFlag('low_hp_shield_used',{used:true});pushLog('魔物「'+foe.name+'」觸發低血量護盾（'+shield+'）。');}
 const worldGuard=monsterEffectValue(foe,'proc_world_guard');let damage=Math.max(0,Math.floor(rawDamage));
 if(worldGuard>0&&count%5===0){const reduced=Math.floor(damage*Math.min(.85,worldGuard+.35)),reflected=Math.max(0,Math.floor((damage-reduced)*.5));damage=reduced;if(reflected>0){setCurrentHp(getCurrentHp()-reflected);pushLog('魔物「'+foe.name+'」展開世界守護，減免傷害並反擊 '+reflected+' 點。');}}
 for(const type of ['low_hp_shield','periodic_shield','mirror_triggered']){const flag=monsterRuntimeFlag(type),available=flag?Math.max(0,Number(flag.shield)||0):0;if(available<=0||damage<=0)continue;const absorbed=Math.min(available,damage);flag.shield=available-absorbed;damage-=absorbed;if(absorbed>0)pushLog('魔物防護吸收 '+absorbed+' 點傷害。');}
 const mirror=monsterRuntimeFlag('mirror_triggered');if(mirror&&mirror.shield<=0)mirror.active=false;return damage;
}
function tryMonsterSplit(foe){
 const instance=getCurrentMonsterInstance(),enemyHp=getEnemyHp();if(!foe||foe.isBoss||!instance||instance.monsterId!==foe.id||enemyHp>0)return false;
 const split=monsterEffectValue(foe,'proc_split_on_death'),used=monsterFlagValue('split_phase','count',0);if(split<=0||used>=2)return false;
 const cloneHp=Math.max(1,Math.floor(foeMaxHp(foe)*Math.min(.6,Math.max(.15,split))));setMonsterRuntimeFlag('split_phase',{count:used+1,active:true});setEnemyHp(cloneHp);pushLog('魔物「'+foe.name+'」分裂成較弱個體（'+(used+1)+'/2），還剩 '+cloneHp+' HP！');return true;
}
function handlePlayerDefeat(){
 if(getCurrentHp()>0)return false;setPlayerDefeatedThisAction(true);clearPlayerStatuses();state.playerStatusEffects=[];
 const recoveryFee=Math.min(state.gold,Math.max(Math.ceil(state.level*.5),Math.floor(state.gold*economyConfig.recovery_fee_rate)));state.gold-=recoveryFee;setCurrentHp(maxHp());
 if(recoveryFee>0){onRecoveryFee();pushLog('戰敗後支付 '+recoveryFee+' G 作為恢復費用。');}
 const foe=getCurrentFoe();if(foe.isBoss)state.bossPhase=getEnemyHp()<=foeMaxHp(foe)*.5?2:1;else{setEnemyHp(foeMaxHp(foe));state.bossPhase=1;}
 state.bossTurn=0;state.bossBleedTurns=0;pushLog(foe.isBoss?'你暫時撤退並恢復 HP；首領已受傷勢仍保留。':'你在戰鬥中暫時退開，整理好狀態後再次迎戰。');
 if(!getSuppressLog())setBattleStatus('稍作休息後，你重新回到戰場。');return true;
}
function displayData(){const foe=getCurrentFoe(),instance=getCurrentMonsterInstance();if(foe.isBoss)return{rankName:'區域首領',affixNames:[],rankId:'boss'};const rank=instance&&monsterAffixRuleRows.find(row=>row.rank_id===instance.rankId),rankId=instance?instance.rankId:'normal',rankName=rank?String(rank.name||rank.rank_id):'普通怪物',affixNames=instance?instance.affixIds.map(id=>{const affix=monsterAffixDefinitions[id];return affix?String(affix.name||id):id;}):[];return{rankName,affixNames,rankId};}
function dropMultiplier(foe=getCurrentFoe()){const instance=getCurrentMonsterInstance();if(!foe||foe.isBoss||!instance||instance.monsterId!==foe.id)return 1;return Math.max(1,Math.min(3,Number(instance.stats.dropMultiplier)||1));}
function rewardGold(foe=getCurrentFoe()){const instance=getCurrentMonsterInstance();if(!foe||foe.isBoss||!instance||instance.monsterId!==foe.id)return Math.max(0,Number(foe&&foe.gold)||0);return Math.max(0,Number(instance.rewardGold)||0);}
return Object.freeze({createInstance,effectiveFoeStats,monsterAffixEffect,monsterRuntimeFlag,setMonsterRuntimeFlag,monsterEffectValue,monsterFlagValue,triggerMonsterThresholdEffects,applyMonsterDefenses,tryMonsterSplit,handlePlayerDefeat,foeMaxHp,displayData,dropMultiplier,rewardGold});
}g.TalesWeaverMonsterRuntimeSystem=Object.freeze({create});})(window);
