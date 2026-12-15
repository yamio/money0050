(function(g){'use strict';function create(d){
const {isOfflineBoss,offlineBossTick,isAutoBattle,advanceCombatTime=d.advanceResources||(()=>{}),attackInterval,getAttackRemainder,setAttackRemainder,performAction,getSuppressLog,setSuppressLog,log,
state,skillsById,skillEffectSystem=null,getClassSkill,getClassSkillChain,recordClassSkillUse,recordClassSkillChainUse,advanceClassSkillTurn,getCurrentFoe,effectiveFoeStats,effectiveStat,equipmentBonuses,CombatRules,magicAttackPower,attackPower,monsterAffixEffect,triggerMonsterThresholdEffects,applyMonsterDefenses,foeMaxHp,tryMonsterSplit,currentMonsterRewardGold,defeatEnemy,handlePlayerDefeat,getEnemyHp,setEnemyHp: setEnemyHpRaw,getCurrentHp,setCurrentHp: setCurrentHpRaw,getPlayerDefeatedThisAction,setPlayerDefeatedThisAction,getCurrentMonsterInstance,monsterRuntimeFlag,monsterEffectValue,setMonsterRuntimeFlag,runEnemyRetaliate,strike,playerStatusMagnitude,hasPlayerStatus=type=>playerStatusMagnitude(type)>0,pushLog,toast,triggerEquipmentAffixes=()=>({}),getLastResourceFallbackMessage,setLastResourceFallbackMessage,getCurrentSp,setCurrentSp,getCurrentMp,setCurrentMp,maxSp,maxMp,runEnemyBonusAttacks,setBattleStatus,defense,magicDefense,maxHp,monsterFlagValue,applyPlayerStatus,removePlayerStatus,safeInt,equipmentAffixTargetStatusSystem,recordCombatMetric=()=>{},recordCombatTime=()=>{},beforeRetaliation=()=>{}}=d;
function setEnemyHp(value){const before=Math.max(0,Number(getEnemyHp())||0),next=Number(value)||0;setEnemyHpRaw(value);if(next<before)recordCombatMetric('damageDealt',Math.min(before,before-Math.max(0,next)));}
function setCurrentHp(value){const before=Math.max(0,Number(getCurrentHp())||0),next=Number(value)||0;setCurrentHpRaw(value);if(next<before)recordCombatMetric('damageTaken',Math.min(before,before-Math.max(0,next)));else if(next>before)recordCombatMetric('healing',Math.min(Math.max(0,maxHp()-before),next-before));}
let enemyActionStunned=false;
 let scoutTrap=null;
 let actionEnemyBattleStatus=null;
 let actionPlayerBattleStatus=null;
function resolveMonsterStatusDamage(target,damage,sourceLabel='持續傷害'){
 if(!target||damage<=0||getEnemyHp()<=0)return false;
 setEnemyHp(Math.max(0,getEnemyHp()-damage));
 if(!getSuppressLog())pushLog(target.name+' 受到'+sourceLabel+' '+damage+' 點。');
 if(getEnemyHp()<=0){
  if(equipmentAffixTargetStatusSystem)equipmentAffixTargetStatusSystem.clear(target);
  const gold=currentMonsterRewardGold(target),exp=defeatEnemy(target);
  pushLog('擊敗 '+target.name+'，獲得 '+exp+' EXP、'+gold+' G。');
  return true;
 }
 return false;
}
function advanceMonsterStatusEffects(ms){
 if(!equipmentAffixTargetStatusSystem||!Number.isFinite(ms)||ms<=0)return;
 const target=getCurrentFoe();if(!target||getEnemyHp()<=0)return;
 const result=equipmentAffixTargetStatusSystem.advanceTime(target,ms,foeMaxHp(target));
 resolveMonsterStatusDamage(target,result.damage);
}
function enemyRetaliatesAction(target) {
        // 控制與削弱效果在魔物行動時查詢；持續時間由共用戰鬥時鐘推進。
        let affixStatusDamageMultiplier=1;
        if(equipmentAffixTargetStatusSystem){const status=equipmentAffixTargetStatusSystem.resolveAction(target);affixStatusDamageMultiplier=status.damageMultiplier;if(status.skipTurn){enemyActionStunned=true;if(!getSuppressLog())pushLog(target.name+' 受到暈眩，無法行動。');return;}}
        let incoming;
        let critical = false;
        if (target.isBoss) {
          state.bossTurn = safeInt(state.bossTurn, 0, 0, 1000000) + 1;
          const abilities = target.specialAbilities || {};
          const enrageMultiplier = state.bossPhase >= 2 && abilities.enrage ? (abilities.enrage[1] || 1.3) : 1;
          const heavy = abilities.heavy || [1.65, 3];
          const heavyInterval = Math.max(1, Math.floor(heavy[1] || 3));
          const useHeavy = state.bossTurn % heavyInterval === 0;
          const heavyMultiplier = useHeavy ? (heavy[0] || 1.65) : 1;
          incoming = Math.max(1, Math.floor((Number(effectiveFoeStats(target).atk) || 0) * enrageMultiplier * heavyMultiplier - defense()));
          if (useHeavy) {
            if (abilities.bleed) {
              state.bossBleedTurns = Math.max(state.bossBleedTurns, Math.floor(abilities.bleed[0] || 3));
            } else {
              state.bossBleedTurns = 0;
            }
            if (!getSuppressLog()) toast('首領施放重擊！');
            pushLog('首領「' + target.name + '」施放重擊。');
          }
          if (abilities.bleed && state.bossBleedTurns > 0) {
            const bleed = Math.max(1, Math.floor(maxHp() * (abilities.bleed[1] || .025)));
            setCurrentHp(getCurrentHp() - bleed);
            state.bossBleedTurns -= 1;
            if (!getSuppressLog()) setBattleStatus('受到首領流血效果，額外損失 ' + bleed + ' HP。');
          }
        } else {
          const targetStats = effectiveFoeStats(target);
          const timewarp = monsterEffectValue(target, 'proc_haste_window');
          if (timewarp > 0) {
            const turn = monsterFlagValue('timewarp_turn', 'value', 0) + 1;
            setMonsterRuntimeFlag('timewarp_turn', { value: turn });
            if (turn % 4 === 0) {
              setMonsterRuntimeFlag('haste_window', { active: true, remaining: 2 });
              if (!getSuppressLog()) pushLog('魔物「' + target.name + '」進入時序扭曲，高速行動！');
            }
          }
          const enemyHit = CombatRules.enemyAccuracy(Number(targetStats.dex) || 0, effectiveStat('agi'),
            Number(targetStats.accuracyPct) || 0) * (1 - Math.min(.75, equipmentBonuses().evasionPct));
          if (!CombatRules.hit(enemyHit)) {
            processPassiveEffects('on_dodge',null,target);
            actionEnemyBattleStatus = target.name + ' 的攻擊被你閃避。';
            if (!getSuppressLog()) setBattleStatus(actionEnemyBattleStatus);
            return;
          }
          const armorPen = Number(targetStats.armorPenPct) || 0;
          const damageMultiplier = 1 + Math.max(0, Number(targetStats.damagePct) || 0);
          critical = CombatRules.hit(CombatRules.enemyCriticalChance(Number(targetStats.critPct) || 0));
          const criticalMultiplier = critical ? 1.5 : 1;
          const phaseMultiplier = monsterRuntimeFlag('phase_cataclysm') ? 1.5 : 1;
          const splitMultiplier = monsterRuntimeFlag('split_phase') ? .75 : 1;
          incoming = Number.isFinite(targetStats.matk) && targetStats.matk > 0
            ? CombatRules.incomingDamage(targetStats.matk * phaseMultiplier * splitMultiplier, magicDefense(), armorPen, damageMultiplier, criticalMultiplier)
            : CombatRules.incomingDamage(targetStats.atk * phaseMultiplier * splitMultiplier, defense(), armorPen, damageMultiplier, criticalMultiplier);
          const executioner = monsterEffectValue(target, 'proc_execute_player');
          if (executioner > 0 && getCurrentHp() <= maxHp() * .3) incoming = Math.floor(incoming * (1 + Math.min(.75, executioner)));
          if (critical && !getSuppressLog()) pushLog('魔物「' + target.name + '」發動暴擊！');
          const firstStrike = monsterAffixEffect(target, 'proc_first_strike');
          if (firstStrike && !monsterRuntimeFlag('first_strike_used')) {
            incoming = Math.max(1, Math.floor(incoming * (1 + Math.min(2, Math.max(0, Number(firstStrike.effect_value) || 0)))));
            setMonsterRuntimeFlag('first_strike_used', { used: true });
            if (!getSuppressLog()) pushLog('魔物「' + target.name + '」發動先制重擊！');
          }
        }
          const stanceEncounter=Number(state.combatEncounterSerial)||0;
          if(state.classDefenseEncounter!==stanceEncounter){state.classGuardTurns=0;state.classGuardRate=0;state.classShieldHp=0;state.classShieldTurns=0;state.classEvadeChance=0;state.classEvadeTurns=0;state.classCounterMultiplier=0;state.classCounterTurns=0;state.classReflectRate=0;state.classReflectTurns=0;state.classDefenseEncounter=stanceEncounter;}
          const evadeChance=state.classEvadeTurns>0?Math.max(0,Math.min(.75,Number(state.classEvadeChance)||0)):0;
          const counterMultiplier=state.classCounterTurns>0?Math.max(0,Math.min(3,Number(state.classCounterMultiplier)||0)):0;
          const reflectRate=state.classReflectTurns>0?Math.max(0,Math.min(.75,Number(state.classReflectRate)||0)):0;
          if(state.classEvadeTurns>0&&--state.classEvadeTurns<=0)state.classEvadeChance=0;
          if(state.classCounterTurns>0&&--state.classCounterTurns<=0)state.classCounterMultiplier=0;
          if(state.classReflectTurns>0&&--state.classReflectTurns<=0)state.classReflectRate=0;
          if(evadeChance>0&&(evadeChance>=1||Math.random()<evadeChance)){
            processPassiveEffects('on_dodge',null,target);
            actionEnemyBattleStatus=target.name+' 的攻擊被你的戰鬥姿態閃避。';
            if(!getSuppressLog())setBattleStatus(actionEnemyBattleStatus);
            return;
          }
        incoming=Math.floor(incoming*affixStatusDamageMultiplier);
        const passiveReduction=passiveDamageReduction(target,{incomingDamage:incoming});
        incoming = Math.max(1, Math.floor(incoming * (1 - Math.min(.75, equipmentBonuses().damageReductionPct+passiveReduction))));
        if (state.classGuardTurns > 0) { incoming = Math.max(1, Math.floor(incoming * (1 - Math.max(0, Math.min(.8, Number(state.classGuardRate) || 0))))); state.classGuardTurns -= 1; if (state.classGuardTurns <= 0) state.classGuardRate = 0; }
        const fire = monsterAffixEffect(target, 'proc_element_fire');
        if (fire && Math.random() < Math.max(0, Math.min(.75, Number(fire.effect_value) || 0))) {
          const bonus = Math.max(1, Math.floor(incoming * .15));
          incoming += bonus;
          if (!getSuppressLog()) pushLog('魔物火焰追加 ' + bonus + ' 點傷害。');
        }
        if (!target.isBoss && getCurrentMonsterInstance() && getCurrentMonsterInstance().monsterId === target.id) {
          const lightning = monsterEffectValue(target, 'proc_element_lightning');
          const storm = monsterEffectValue(target, 'proc_element_surge');
          const primal = monsterEffectValue(target, 'proc_primal_elements');
          if (lightning > 0 && Math.random() < Math.min(.75, lightning)) {
            const bonus = Math.max(1, Math.floor(incoming * .25)); incoming += bonus;
            if (!getSuppressLog()) pushLog('雷擊追加 ' + bonus + ' 點傷害。');
          }
          if (storm > 0 && Math.random() < Math.min(.75, storm)) {
            const element = Math.floor(Math.random() * 3);
            if (element === 0) { const bonus = Math.max(1, Math.floor(incoming * .2)); incoming += bonus; pushLog('元素風暴：火焰爆發，追加 ' + bonus + ' 點傷害。'); }
            else if (element === 1) { applyPlayerStatus('slow', 3500, .2); pushLog('元素風暴：寒冰減緩你的行動。'); }
            else { const bonus = Math.max(1, Math.floor(incoming * .25)); incoming += bonus; pushLog('元素風暴：雷電追加 ' + bonus + ' 點傷害。'); }
          }
          if (primal > 0 && Math.random() < Math.min(.75, primal)) {
            const cycle = monsterFlagValue('primal_cycle', 'value', 0) % 3;
            setMonsterRuntimeFlag('primal_cycle', { value: cycle + 1 });
            const bonus = Math.max(1, Math.floor(incoming * Math.min(.75, primal)));
            incoming += bonus;
            if (cycle === 0) applyPlayerStatus('weaken_def', 4000, .15);
            else if (cycle === 1) applyPlayerStatus('slow', 3500, .2);
            pushLog('原初元素釋放 ' + ['烈焰','寒霜','雷霆'][cycle] + '力量，追加 ' + bonus + ' 點傷害。');
          }
          const silence = monsterEffectValue(target, 'proc_silence');
          if (silence > 0 && Math.random() < Math.min(.75, silence)) applyPlayerStatus('silence', 3500, .5);

          const dread = monsterEffectValue(target, 'proc_dread_aura');
          if (dread > 0) {
            const turn = monsterFlagValue('dread_turn', 'value', 0) + 1;
            setMonsterRuntimeFlag('dread_turn', { value: turn });
            if (turn % 4 === 0) {
              applyPlayerStatus('weaken_atk', 4000, Math.min(.5, dread));
              applyPlayerStatus('weaken_def', 4000, Math.min(.5, dread));
              pushLog('恐懼領域壓制你的攻擊與防禦。');
            }
          }
          const summons = monsterRuntimeFlag('summons_triggered');
          if (summons && summons.count > 0) {
            summons.turn = (Number(summons.turn) || 0) + 1;
            if (summons.turn % 3 === 0) {
              const minionDamage = Math.max(1, Math.floor((Number(targetStats.atk) || 1) * .08 * summons.count));
              incoming += minionDamage;
              pushLog('召喚單位協同攻擊，追加 ' + minionDamage + ' 點傷害。');
            }
          }
        }
        const affixDefense=triggerEquipmentAffixes('on_damage_taken',{foe:target,damage:incoming});incoming=Math.max(0,Math.floor(incoming*(1-(Number(affixDefense.damageReduction)||0))));
        if(state.classShieldHp>0&&state.classShieldTurns>0){
          const absorbed=Math.min(incoming,Math.max(0,Number(state.classShieldHp)||0));
          state.classShieldHp=Math.max(0,Number(state.classShieldHp)-absorbed);
          incoming-=absorbed;
          if(!getSuppressLog()&&absorbed>0)pushLog('護盾吸收 '+absorbed+' 點傷害。');
          state.classShieldTurns=Math.max(0,(Number(state.classShieldTurns)||0)-1);
          if(state.classShieldHp<=0||state.classShieldTurns<=0){state.classShieldHp=0;state.classShieldTurns=0;}
        }
        setCurrentHp(getCurrentHp() - incoming);
        if(getCurrentHp()>0)processPassiveEffects('on_damage_taken',null,target,{damage:incoming});
        if(getCurrentHp()>0&&getEnemyHp()<=0)return;
        if(getCurrentHp()>0&&reflectRate>0&&incoming>0&&getEnemyHp()>0){
          const reflected=Math.max(1,Math.floor(incoming*reflectRate));
          if(!getSuppressLog())pushLog('你的戰鬥姿態反射 '+reflected+' 點傷害。');
          if(resolveMonsterStatusDamage(target,reflected,'反射傷害'))return;
        }
        if(getCurrentHp()>0&&counterMultiplier>0&&getEnemyHp()>0&&getCurrentFoe()===target){
          if(!getSuppressLog())pushLog('你的戰鬥姿態發動反擊。');
          const counterResult=strikeAction(counterMultiplier,false,0,{skipBossCounter:true});
          if(counterResult&&!counterResult.missed&&Number(counterResult.damage)>0)processPassiveEffects('on_counter',null,target,{counterDamage:counterResult.damage});
          if(counterResult&&counterResult.defeated)return;
        }
        // 記錄本次行動的魔物承傷狀態；自動戰鬥批次結束時再恢復顯示。
        const isMagicAttack = !target.isBoss && Number(effectiveFoeStats(target).matk) > 0;
        actionEnemyBattleStatus = (target.isBoss ? '首領「' + target.name + '」' : '魔物「' + target.name + '」') +
          (critical ? ' 發動暴擊，' : ' ') + '對你造成 ' + incoming + ' 點' + (isMagicAttack ? '魔法' : '物理') + '傷害。';
        if (!getSuppressLog()) setBattleStatus(actionEnemyBattleStatus);
        if (!target.isBoss && getCurrentHp() > 0) {
          const poison = monsterAffixEffect(target, 'proc_poison');
          if (poison && Math.random() < Math.max(0, Math.min(.75, Number(poison.effect_value) || 0))) applyPlayerStatus('poison', 5000, .01);
          const slow = monsterAffixEffect(target, 'proc_slow');
          if (slow && Math.random() < Math.max(0, Math.min(.75, Number(slow.effect_value) || 0))) applyPlayerStatus('slow', 4000, .25);
          const freeze = monsterAffixEffect(target, 'proc_freeze');
          if (freeze && Math.random() < Math.max(0, Math.min(.75, Number(freeze.effect_value) || 0))) applyPlayerStatus('freeze', 2000, .5);
          const weakenAtk = monsterAffixEffect(target, 'proc_weaken_atk');
          if (weakenAtk && Math.random() < Math.max(0, Math.min(.75, Number(weakenAtk.effect_value) || 0))) applyPlayerStatus('weaken_atk', 6000, .2);
          const weakenDef = monsterAffixEffect(target, 'proc_weaken_def');
          if (weakenDef && Math.random() < Math.max(0, Math.min(.75, Number(weakenDef.effect_value) || 0))) applyPlayerStatus('weaken_def', 6000, .2);
          const stagger = monsterAffixEffect(target, 'proc_stagger');
          if (stagger && Math.random() < Math.max(0, Math.min(.75, Number(stagger.effect_value) || 0))) applyPlayerStatus('slow', 2000, .35);
        }
        if (!target.isBoss) {
          const lifesteal = monsterAffixEffect(target, 'proc_lifesteal');
          if (lifesteal && incoming > 0 && getEnemyHp() > 0) {
            const healed = Math.floor(incoming * Math.min(.5, Math.max(0, Number(lifesteal.effect_value) || 0)));
            if (healed > 0) {
              setEnemyHp(Math.min(foeMaxHp(target), getEnemyHp() + healed));
              if (!getSuppressLog()) pushLog('魔物「' + target.name + '」吸取生命，恢復 ' + healed + ' HP。');
            }
          }
        }
        if (target.isBoss && target.specialAbilities && target.specialAbilities.drain) {
          const drainRate = Math.max(0, Math.min(.2, target.specialAbilities.drain[0]));
          const healed = Math.floor(incoming * drainRate);
          if (healed > 0 && getEnemyHp() > 0) {
            setEnemyHp(Math.min(target.hp, getEnemyHp() + healed));
            if (!getSuppressLog()) pushLog('首領吸收能量，恢復 ' + healed + ' HP。');
          }
        }
        const lethalAffix=triggerEquipmentAffixes('on_lethal',{foe:target,damage:incoming});
        if(lethalAffix.revive&&getCurrentHp()<=0){setCurrentHp(Math.max(1,Math.floor(lethalAffix.healing||1)));if(!getSuppressLog())pushLog('裝備詞綴觸發復生，恢復 '+getCurrentHp()+' HP。');}else handlePlayerDefeat();
      }
function strikeAction(multiplier,isMagic,intScaling=4,options={}){const skill=options.skill||state.passiveSkillContext||null;const foe=getCurrentFoe();const foeStats=effectiveFoeStats(foe);let accuracy=Math.min(.99,CombatRules.playerAccuracy(effectiveStat('dex'),state.level,Number(foeStats.agi)||0,Number(foeStats.evasionPct)||0)*(1+equipmentBonuses().accuracyPct));const mirrorState=monsterRuntimeFlag('mirror_triggered');if(mirrorState&&mirrorState.active&&mirrorState.shield>0)accuracy*=.6;if(!CombatRules.hit(accuracy)){actionPlayerBattleStatus='你未能命中 '+foe.name+'。';if(!getSuppressLog())setBattleStatus(actionPlayerBattleStatus);return{defeated:false,target:foe,missed:true,damage:0};}const basePower=isMagic?magicAttackPower(intScaling):attackPower();const targetDefense=isMagic?(Number(foeStats.mdef)||0):(Number(foeStats.def)||0);const critChance=Math.min(.75,CombatRules.playerCriticalChance(effectiveStat('dex'),effectiveStat('agi'))+equipmentBonuses().critPct);const critical=CombatRules.hit(critChance);let damage=CombatRules.damage(basePower,multiplier,.9+Math.random()*.2,critical?1.5:1,targetDefense);const shield=foe.specialAbilities&&foe.specialAbilities.shield;if(foe.isBoss&&shield&&state.bossTurn>0&&state.bossTurn%4===3){damage=Math.max(1,Math.floor(damage*(1-Math.max(0,Math.min(.8,shield[0])))));if(!getSuppressLog())setBattleStatus('首領護盾減免傷害，你造成 '+damage+' 點傷害。');}if(!options.skipBossCounter&&foe.isBoss&&foe.specialAbilities&&foe.specialAbilities.counter&&Math.random()<foe.specialAbilities.counter[0]){const reflected=Math.max(1,Math.floor(damage*(foe.specialAbilities.counter[1]||.15)));setCurrentHp(getCurrentHp()-reflected);if(!getSuppressLog())pushLog('首領反擊，造成 '+reflected+' 點反射傷害。');}damage=Math.max(1,Math.floor(damage*(1-Math.max(0,Math.min(.8,Number(foeStats.damageReductionPct)||0)))));const affixProc=triggerEquipmentAffixes('on_hit',{foe,damage,targetHpPct:getEnemyHp()/Math.max(1,foeMaxHp(foe)),isCritical:critical,actionIntervalMs:attackInterval()});damage+=Math.max(0,Number(affixProc.bonusDamage)||0);if(equipmentAffixTargetStatusSystem&&affixProc.statusEffects&&affixProc.statusEffects.length){equipmentAffixTargetStatusSystem.apply(foe,affixProc.statusEffects);if(!getSuppressLog())pushLog('裝備詞綴對 '+foe.name+' 施加狀態：'+affixProc.statusEffects.map(x=>({bleed_dot:'流血',burn_dot:'灼傷',poison_dot:'中毒',stun:'暈眩',bind:'束縛',silence:'沉默',fear:'恐懼'}[x.type]||x.type)).join('、')+'。');}const guard=monsterAffixEffect(foe,'proc_guard_low_hp');if(guard&&getEnemyHp()<=foeMaxHp(foe)*.3)damage=Math.max(1,Math.floor(damage*(1-Math.min(.8,Math.max(0,Number(guard.effect_value)||0)))));triggerMonsterThresholdEffects(foe);damage=applyMonsterDefenses(foe,damage);setEnemyHp(getEnemyHp()-damage);if(skill&&!options.passiveCounter&&damage>0){processPassiveEffects('on_skill_hit',skill,foe,{damage,critical});if(critical)processPassiveEffects('on_critical',skill,foe,{damage});}if(getCurrentHp()<=0)handlePlayerDefeat();triggerMonsterThresholdEffects(foe);const unyielding=monsterAffixEffect(foe,'proc_survive_lethal');if(getEnemyHp()<=0&&unyielding&&!monsterRuntimeFlag('unyielding_used')){setEnemyHp(Math.max(1,Math.floor(foeMaxHp(foe)*Math.min(.5,Math.max(.01,Number(unyielding.effect_value)||.15)))));setMonsterRuntimeFlag('unyielding_used',{used:true});pushLog('魔物「'+foe.name+'」觸發不屈效果，保留 '+getEnemyHp()+' HP！');}if(foe.isBoss&&state.bossPhase===1&&getEnemyHp()<=foeMaxHp(foe)*((foe.specialAbilities.enrage&&foe.specialAbilities.enrage[0])||.5)){state.bossPhase=2;pushLog('首領「'+foe.name+'」進入狂暴階段！攻擊力提升。');if(!getSuppressLog())toast('首領進入第二階段！');}actionPlayerBattleStatus=(critical?'暴擊！':'')+'你對 '+foe.name+' 造成 '+damage+' 點'+(isMagic?'魔法':'物理')+'傷害。';if(!getSuppressLog())setBattleStatus(actionPlayerBattleStatus);if(getEnemyHp()<=0&&tryMonsterSplit(foe))return{defeated:false,target:foe,damage,split:true};if(getEnemyHp()<=0){if(!options.passiveCounter)processPassiveEffects('on_kill',skill,foe,{damage});if(equipmentAffixTargetStatusSystem)equipmentAffixTargetStatusSystem.clear(foe);const rewardGold=currentMonsterRewardGold(foe);const expAward=defeatEnemy(foe);pushLog((foe.isBoss?'擊敗首領 ':'擊退 ')+foe.name+'，獲得 '+expAward+' EXP、'+rewardGold+' G。');if(!getSuppressLog())setBattleStatus((foe.isBoss?'首領 ':'')+foe.name+' 已被擊敗！');return{defeated:true,target:foe,expAward};}const reflect=monsterAffixEffect(foe,'proc_reflect');if(reflect&&damage>0){const reflected=Math.max(0,Math.floor(damage*Math.min(.5,Math.max(0,Number(reflect.effect_value)||0))));if(reflected>0){setCurrentHp(getCurrentHp()-reflected);if(!getSuppressLog())pushLog('魔物「'+foe.name+'」的荊棘甲反射 '+reflected+' 點傷害。');handlePlayerDefeat();}}return{defeated:false,target:foe,damage,critical};}
function simulate(ms,options={}){if(!Number.isFinite(ms)||ms<=0)return 0;if(options.offline===true&&isOfflineBoss()){offlineBossTick(ms);setAttackRemainder(0);return 0;}if(!isAutoBattle()){advanceCombatTime(ms);return 0;}let remaining=ms;const untilNext=Math.max(0,attackInterval()-getAttackRemainder());if(remaining<untilNext){advanceCombatTime(remaining);setAttackRemainder(getAttackRemainder()+remaining);return 0;}advanceCombatTime(untilNext);remaining-=untilNext;let completed=0,actionDuration=untilNext;const wasSuppressing=getSuppressLog();let finalEnemyBattleStatus=null,finalPlayerBattleStatus=null;try{while(true){setSuppressLog(wasSuppressing||completed>=3);actionEnemyBattleStatus=null;actionPlayerBattleStatus=null;recordCombatTime(actionDuration);performAction();finalEnemyBattleStatus=actionEnemyBattleStatus;finalPlayerBattleStatus=actionPlayerBattleStatus;completed++;const next=attackInterval();if(remaining<next)break;advanceCombatTime(next);remaining-=next;actionDuration=next;}}finally{setSuppressLog(wasSuppressing);}if(finalEnemyBattleStatus)setBattleStatus(finalEnemyBattleStatus);else if(finalPlayerBattleStatus)setBattleStatus(finalPlayerBattleStatus);advanceCombatTime(remaining);setAttackRemainder(remaining);if(completed>3)log('冒險持續進行中……這段時間執行了 '+completed+' 次戰鬥行動。');return completed;}
function enemyBonusAttacks(target){if(enemyActionStunned||!target||target.isBoss||getPlayerDefeatedThisAction()||!getCurrentMonsterInstance()||getCurrentMonsterInstance().monsterId!==target.id)return;const hasteWindow=monsterRuntimeFlag('haste_window');const hasteBonus=hasteWindow&&Number(hasteWindow.remaining)>0?Math.min(.75,monsterEffectValue(target,'proc_haste_window')):0;const speedBonus=Math.max(0,Math.min(2,(Number(effectiveFoeStats(target).attackSpeedPct)||0)+hasteBonus));if(speedBonus<=0||getCurrentHp()<=0||getEnemyHp()<=0)return;const savedCarry=monsterRuntimeFlag('attack_speed_carry');let carry=Math.max(0,Math.min(2.99,Number(savedCarry&&savedCarry.value)||0))+speedBonus;let extraAttacks=0;while(carry>=1&&extraAttacks<2&&getCurrentHp()>0&&getEnemyHp()>0&&getCurrentFoe()===target){carry-=1;runEnemyRetaliate(target);extraAttacks++;if(enemyActionStunned)break;}setMonsterRuntimeFlag('attack_speed_carry',{value:carry});if(hasteWindow&&Number(hasteWindow.remaining)>0){hasteWindow.remaining--;if(hasteWindow.remaining<=0)hasteWindow.active=false;}}
function skillEffects(skill,trigger){
 return Array.isArray(skill&&skill.effects)?skill.effects.filter(effect=>!trigger||effect.trigger===trigger):[];
}
function effectValue(effect,skill){
 const rank=Math.max(1,Number(skill&&skill.rank)||1);
 return Math.max(0,Number(effect.value)||0)+Math.max(0,Number(effect.perRankValue)||0)*(rank-1);
}
function effectChance(effect){const chance=Number(effect.chance);return Number.isFinite(chance)?Math.max(0,Math.min(1,chance)):1;}
function effectRoll(effect){const chance=effectChance(effect);return chance>=1||(chance>0&&Math.random()<chance);}
function passiveContext(skill,target,extra={}){
 const progress=state.skillProgressByCharacter&&state.skillProgressByCharacter[state.character];
 const activeStatuses=target&&equipmentAffixTargetStatusSystem&&typeof equipmentAffixTargetStatusSystem.getActive==='function'
  ?equipmentAffixTargetStatusSystem.getActive(target).map(effect=>effect.type):[];
 const targetMax=target?Math.max(1,Number(foeMaxHp(target))||1):1;
 return{skill,target,playerHpPct:Math.max(0,Math.min(100,getCurrentHp()/Math.max(1,maxHp())*100)),
  targetHpPct:Math.max(0,Math.min(100,getEnemyHp()/targetMax*100)),targetStatuses:activeStatuses,
  targetIsBoss:Boolean(target&&target.isBoss),skillHitCount:Math.max(1,(Number(skill&&skill.hitCount)||1)+(Number(state.classComboBonusHits)||0)),
  guardActive:Number(state.classGuardTurns)>0,shieldActive:Number(state.classShieldHp)>0,...extra};
}
function resolvePassiveEffects(trigger,skill,target,extra={}){
 const progress=state.skillProgressByCharacter&&state.skillProgressByCharacter[state.character];
 if(!skillEffectSystem||typeof skillEffectSystem.resolvePassives!=='function'||!progress)return[];
 return skillEffectSystem.resolvePassives(progress,trigger,passiveContext(skill,target,extra));
}
function passiveDamageBonus(skill,target){
 return Math.min(.75,resolvePassiveEffects('before_skill_damage',skill,target).filter(effect=>effect.type==='damage_bonus').reduce((sum,effect)=>sum+effect.value,0));
}
function passiveDamageReduction(target,extra={}){
 return Math.min(.75,resolvePassiveEffects('before_damage_taken',null,target,extra).filter(effect=>effect.type==='damage_reduction').reduce((sum,effect)=>sum+effect.value,0));
}
function passiveHealingBonus(skill,target){
 return Math.min(.5,resolvePassiveEffects('before_heal',skill,target).filter(effect=>effect.type==='heal_bonus').reduce((sum,effect)=>sum+effect.value,0));
}
function processPassiveEffects(trigger,skill,target,extra={}){
 const effects=resolvePassiveEffects(trigger,skill,target,extra);
 for(const effect of effects){
  if(effect.type==='resource_restore'){
   const amount=Math.max(0,Math.floor(effect.value));
   if(effect.target==='hp')setCurrentHp(Math.min(maxHp(),getCurrentHp()+amount));
   else if(effect.target==='sp'&&typeof setCurrentSp==='function'&&typeof maxSp==='function')setCurrentSp(Math.min(maxSp(),getCurrentSp()+amount));
   else if(effect.target==='mp'&&typeof setCurrentMp==='function'&&typeof maxMp==='function')setCurrentMp(Math.min(maxMp(),getCurrentMp()+amount));
  }else if(effect.type==='heal'){
   const healed=Math.max(1,Math.floor(maxHp()*effect.value));
   setCurrentHp(Math.min(maxHp(),getCurrentHp()+healed));
  }else if(effect.type==='apply_status'){
   if(target&&equipmentAffixTargetStatusSystem){
    const applied=equipmentAffixTargetStatusSystem.apply(target,[{type:effect.statusType,durationMs:effect.durationMs,magnitude:effect.value,stackLimit:1,tickDamageScale:1}]);
    if(applied)processPassiveEffects('on_status_applied',skill,target,{statuses:[effect.statusType]});
   }
  }else if(effect.type==='next_skill_bonus'){
   state.passiveNextSkillBonus=Math.min(.5,Math.max(0,Number(state.passiveNextSkillBonus)||0)+effect.value);
  }else if(effect.type==='counter_damage'){
   if(getCurrentHp()>0&&getEnemyHp()>0&&target&&getCurrentFoe()===target){
    const result=strikeAction(effect.value,false,0,{skipBossCounter:true,passiveCounter:true});
    if(result&&!result.missed&&Number(result.damage)>0)processPassiveEffects('on_counter',skill,target,{counterDamage:result.damage});
   }
  }else if(effect.type==='shield_absorb'){
   const shield=Math.max(0,Math.floor(maxHp()*effect.value));
   if(shield>0){
    state.classDefenseEncounter=Number(state.combatEncounterSerial)||0;
    state.classShieldHp=Math.max(0,Number(state.classShieldHp)||0)+shield;
    state.classShieldTurns=Math.max(Number(state.classShieldTurns)||0,effect.durationTurns);
   }
  }
 }
 return effects;
}
function applyStatusEffects(effects,target,skill){
 const applied=[],enemyStatuses=[];
 for(const effect of Array.isArray(effects)?effects:[]){
  if(!effect||effect.type!=='apply_status'||!effectRoll(effect))continue;
  const match=String(effect.condition||'').match(/^status:([a-z_]+)$/);if(!match)continue;
  const status={type:match[1],durationMs:Math.max(0,Number(effect.durationMs)||0),magnitude:effectValue(effect,skill),tickDamageScale:Number.isFinite(Number(effect.tickDamageScale))?Math.max(0,Number(effect.tickDamageScale)):1,stackLimit:Math.max(1,Math.min(20,Number(effect.stackLimit)||1))};
  if(effect.target==='enemy'&&target&&equipmentAffixTargetStatusSystem)enemyStatuses.push(status);
  else if(effect.target==='self'&&typeof applyPlayerStatus==='function'&&applyPlayerStatus(status.type,status.durationMs,status.magnitude,status.stackLimit)){applied.push(status.type);}
 }
 if(enemyStatuses.length&&equipmentAffixTargetStatusSystem.apply(target,enemyStatuses))applied.push(...enemyStatuses.map(effect=>effect.type));
 if(applied.length&&target)processPassiveEffects('on_status_applied',skill,target,{statuses:applied});
 if(applied.length&&!getSuppressLog())pushLog('施加狀態效果：'+applied.join('、')+'。');
 return applied;
}
function hasSkillEffect(skill,type,trigger){
 return skillEffects(skill,trigger).some(effect=>effect.type===type);
}
function effectConditionMatches(effect,target){
 const condition=String(effect.condition||'');
 if(!condition)return true;
 if(effect.type==='restore_resource'&&(condition==='resource:sp'||condition==='resource:mp'))return true;
 const hpCondition=condition.match(/^target_hp_pct_lte:(\d+(?:\.\d+)?)$/);
 if(hpCondition)return Boolean(target&&getEnemyHp()<=foeMaxHp(target)*Number(hpCondition[1])/100);
 return false;
}
function deployScoutTrap(skill,target){
 if(!target||!target.id)return false;
 scoutTrap={targetId:String(target.id),name:String(skill.name||'捕獸陷阱'),
  multiplier:Math.max(.1,Number(skill.effectivePower)||Number(skill.powerMultiplier)||1),
  effects:skillEffects(skill,'on_trap_trigger').slice()};
 if(!getSuppressLog())pushLog('你部署「'+scoutTrap.name+'」，等待魔物觸發。');
 return true;
}
function addScoutTrapEffects(skill,target){
 if(!scoutTrap||!target||scoutTrap.targetId!==String(target.id))return false;
 const additions=skillEffects(skill,'on_trap_trigger').filter(effect=>effect.type==='apply_status');
 if(!additions.length)return false;
 scoutTrap.effects.push(...additions);
 if(!getSuppressLog())pushLog('「'+String(skill.name||'陷阱效果')+'」附著於陷阱。');
 return true;
}
function triggerScoutTrap(target){
 if(!scoutTrap)return false;
 if(!target||scoutTrap.targetId!==String(target.id)){scoutTrap=null;return false;}
 const trap=scoutTrap;scoutTrap=null;
 if(getEnemyHp()<=0)return false;
 if(!getSuppressLog())pushLog('魔物觸發「'+trap.name+'」！');
 const result=strike(trap.multiplier,false,0);
 if(result&&!result.missed&&getEnemyHp()>0){processPassiveEffects('on_trap_trigger',null,target,{trap});applyStatusEffects(trap.effects,target,trap);}
 return true;
}
function performEnemyResponse(target){if(getPlayerDefeatedThisAction()||!target||getCurrentFoe()!==target||getEnemyHp()<=0)return;beforeRetaliation(target);triggerScoutTrap(target);if(!getPlayerDefeatedThisAction()&&getCurrentFoe()===target&&getEnemyHp()>0){runEnemyRetaliate(target);runEnemyBonusAttacks(target);}}
function applySkillPreHitEffect(skill,showHealingLog){
 applyStatusEffects(skillEffects(skill,'on_cast'),getCurrentFoe(),skill);
 for(const effect of skillEffects(skill,'on_cast')){
  if(effect.type==='apply_status')continue;
  if(effect.type==='cleanse_status'){
   if(!effectRoll(effect))continue;
   const match=String(effect.condition||'').match(/^status:([a-z_]+)$/);if(!match)continue;
   const removed=effect.target==='self'&&typeof removePlayerStatus==='function'
    ?removePlayerStatus(match[1])
    :effect.target==='enemy'&&equipmentAffixTargetStatusSystem
     ?equipmentAffixTargetStatusSystem.remove(getCurrentFoe(),match[1]):false;
   if(removed&&!getSuppressLog())pushLog('「'+skill.name+'」解除狀態：'+match[1]+'。');
   continue;
  }
  if(!effectConditionMatches(effect,getCurrentFoe())||!effectRoll(effect))continue;
  const value=effectValue(effect,skill);
  if(effect.type==='guard_reduction'){
   state.classDefenseEncounter=Number(state.combatEncounterSerial)||0;
   state.classGuardTurns=Math.max(Number(state.classGuardTurns)||0,Math.max(1,Number(effect.durationTurns)||1));
   state.classGuardRate=Math.max(Number(state.classGuardRate)||0,Math.min(.8,value));
  }else if(effect.type==='heal_max_hp'){
   const healed=Math.max(1,Math.floor(maxHp()*value*(1+passiveHealingBonus(skill,getCurrentFoe()))));
   const beforeHeal=getCurrentHp();setCurrentHp(Math.min(maxHp(),getCurrentHp()+healed));
   const actualHeal=Math.max(0,getCurrentHp()-beforeHeal);if(actualHeal>0)processPassiveEffects('on_heal',skill,getCurrentFoe(),{healed:actualHeal});
   if(showHealingLog&&!getSuppressLog())pushLog('施放「'+skill.name+'」，恢復 '+healed+' HP。');
  }else if(effect.type==='charge_next_attack'){
   state.classChargeMultiplier=Math.max(Number(state.classChargeMultiplier)||1,1+Math.max(0,Math.min(3,value)));
   if(!getSuppressLog())pushLog('施放「'+skill.name+'」，蓄力完成；下一次職業技能傷害提高 '+Math.round((state.classChargeMultiplier-1)*100)+'%。');
  }else if(effect.type==='combo_hit_bonus'){
   state.classComboBonusHits=Math.max(Number(state.classComboBonusHits)||0,Math.max(0,Math.min(9,Math.floor(value))));
  }else if(effect.type==='restore_resource'){
   const resource=String(effect.condition||'').toLowerCase();
   if(resource==='resource:sp'&&typeof maxSp==='function'){
    const before=getCurrentSp();setCurrentSp(Math.min(maxSp(),before+Math.max(0,Math.floor(value))));
    const actual=Math.max(0,getCurrentSp()-before);if(actual>0&&!getSuppressLog())pushLog('施放「'+skill.name+'」，恢復 '+actual+' SP。');
   }else if(resource==='resource:mp'&&typeof maxMp==='function'){
    const before=getCurrentMp();setCurrentMp(Math.min(maxMp(),before+Math.max(0,Math.floor(value))));
    const actual=Math.max(0,getCurrentMp()-before);if(actual>0&&!getSuppressLog())pushLog('施放「'+skill.name+'」，恢復 '+actual+' MP。');
   }
  }else if(effect.type==='evade_chance'){
   state.classEvadeTurns=Math.max(Number(state.classEvadeTurns)||0,Math.max(1,Number(effect.durationTurns)||1));
   state.classEvadeChance=Math.max(Number(state.classEvadeChance)||0,Math.min(.75,value));
   state.classDefenseEncounter=Number(state.combatEncounterSerial)||0;
   if(!getSuppressLog())pushLog('施放「'+skill.name+'」，獲得 '+Math.round(state.classEvadeChance*100)+'% 閃避姿態。');
  }else if(effect.type==='counter_damage'){
   state.classCounterTurns=Math.max(Number(state.classCounterTurns)||0,Math.max(1,Number(effect.durationTurns)||1));
   state.classCounterMultiplier=Math.max(Number(state.classCounterMultiplier)||0,Math.min(3,value));
   state.classDefenseEncounter=Number(state.combatEncounterSerial)||0;
   if(!getSuppressLog())pushLog('施放「'+skill.name+'」，準備反擊。');
  }else if(effect.type==='reflect_damage'){
   state.classReflectTurns=Math.max(Number(state.classReflectTurns)||0,Math.max(1,Number(effect.durationTurns)||1));
   state.classReflectRate=Math.max(Number(state.classReflectRate)||0,Math.min(.75,value));
   state.classDefenseEncounter=Number(state.combatEncounterSerial)||0;
   if(!getSuppressLog())pushLog('施放「'+skill.name+'」，準備反射所受傷害。');
  }else if(effect.type==='shield_absorb'){
   const shieldHp=Math.max(0,Math.floor(maxHp()*Math.max(0,value)));
   state.classDefenseEncounter=Number(state.combatEncounterSerial)||0;
   state.classShieldHp=Math.max(Number(state.classShieldHp)||0,shieldHp);
   state.classShieldTurns=Math.max(Number(state.classShieldTurns)||0,Math.max(1,Number(effect.durationTurns)||1));
   processPassiveEffects('on_shield_gain',skill,getCurrentFoe(),{shieldHp});
   if(!getSuppressLog())pushLog('施放「'+skill.name+'」，獲得 '+shieldHp+' 點護盾，持續 '+state.classShieldTurns+' 次敵方攻擊。');
  }
 }
}
function resolveSkillMultiplier(skill,target){
 let multiplier=Number(skill.effectivePower)||Number(skill.powerMultiplier)||1;
 multiplier*=1+passiveDamageBonus(skill,target);
 const nextSkillBonus=Math.max(0,Math.min(.5,Number(state.passiveNextSkillBonus)||0));
 if(nextSkillBonus>0){multiplier*=1+nextSkillBonus;state.passiveNextSkillBonus=0;}
 const charged=Number(state.classChargeMultiplier)||1;
 if(charged>1){multiplier*=charged;state.classChargeMultiplier=1;}
 for(const effect of skillEffects(skill,'before_damage')){
  if(effect.type==='execute_bonus'&&effectConditionMatches(effect,target)&&effectRoll(effect))
   multiplier*=1+Math.min(.75,effectValue(effect,skill));
 }
 return multiplier;
}
function executeSkillHits(skill,multiplier,isMagic,lockedTarget){
 const bonusHits=Math.max(0,Math.min(9,Number(state.classComboBonusHits)||0));state.classComboBonusHits=0;
 const hitCount=Math.max(1,Math.min(10,(Number(skill.hitCount)||1)+bonusHits));
 let totalDamage=0;
 for(let i=0;i<hitCount;i++){
  if(getCurrentFoe()!==lockedTarget||getEnemyHp()<=0)break;
  const before=getEnemyHp();
  const previousSkillContext=state.passiveSkillContext;state.passiveSkillContext={...skill,hitCount};
  const result=strike(multiplier/hitCount,isMagic,skill.intScaling);
  state.passiveSkillContext=previousSkillContext;
  totalDamage+=Number(result&&result.damage)||Math.max(0,before-getEnemyHp());
 }
 return{hitCount,totalDamage};
}
function applySkillDrain(skill,totalDamage,showHealingLog){
 if(totalDamage<=0)return 0;
 let totalHealed=0;
 for(const effect of skillEffects(skill,'after_damage')){
  if(effect.type!=='lifesteal'||!effectRoll(effect))continue;
  const healed=Math.max(1,Math.floor(totalDamage*effectValue(effect,skill)*(1+passiveHealingBonus(skill,getCurrentFoe()))));
  const before=getCurrentHp();setCurrentHp(Math.min(maxHp(),before+healed));const actual=Math.max(0,getCurrentHp()-before);totalHealed+=actual;if(actual>0)processPassiveEffects('on_heal',skill,getCurrentFoe(),{healed:actual});
 }
 if(showHealingLog&&totalHealed>0&&!getSuppressLog())pushLog('技能效果恢復 '+totalHealed+' HP。');
 return totalHealed;
}
function performSelectedSkill(showFeedback){
 enemyActionStunned=false;
 setPlayerDefeatedThisAction(false);
 let retaliationTarget=getCurrentFoe();
 const basic=()=>{retaliationTarget=getCurrentFoe();const progress=state.skillProgressByCharacter&&state.skillProgressByCharacter[state.character],classId=progress&&progress.activeClassId,isMagicBasic=classId==='elementalist'||classId==='cleric';strike(1,isMagicBasic,isMagicBasic?4:0);advanceClassSkillTurn();};
 const fallback=resource=>{const message=resource+' 不足，已改用普通攻擊。';if(showFeedback)toast(message);else if(getLastResourceFallbackMessage()!==message)setBattleStatus(message);setLastResourceFallbackMessage(message);basic();};
 if(hasPlayerStatus('silence')){if(!getSuppressLog())pushLog('你受到沉默影響，無法施放職業技能，改以普通攻擊應戰。');basic();performEnemyResponse(retaliationTarget);if(skillEffectSystem&&skillEffectSystem.advanceTurn)skillEffectSystem.advanceTurn();return;}
 if(hasPlayerStatus('freeze')||hasPlayerStatus('stun')){if(!getSuppressLog())pushLog(hasPlayerStatus('stun')?'你受到暈眩影響，無法完成本次行動。':'你受到凍結影響，無法完成本次行動。');advanceClassSkillTurn();performEnemyResponse(retaliationTarget);if(skillEffectSystem&&skillEffectSystem.advanceTurn)skillEffectSystem.advanceTurn();return;}
 const skill=typeof getClassSkill==='function'?getClassSkill():null;
 if(!skill){basic();performEnemyResponse(retaliationTarget);return;}
 const resource=skill.resourceType==='MP'?getCurrentMp():getCurrentSp();
 if(resource<skill.resourceCost){fallback(skill.resourceType);}
 else{
  if(skill.resourceType==='MP')setCurrentMp(resource-skill.resourceCost);else setCurrentSp(resource-skill.resourceCost);
  setLastResourceFallbackMessage('');
  if(typeof recordClassSkillUse==='function')recordClassSkillUse(skill);else advanceClassSkillTurn();
  retaliationTarget=getCurrentFoe();
  applySkillPreHitEffect(skill,true);
  const isMagic=skill.resourceType==='MP',lockedTarget=getCurrentFoe();
  const primaryResult=hasSkillEffect(skill,'charge_next_attack','on_cast')
   ?{hitCount:0,totalDamage:0}
   :hasSkillEffect(skill,'deploy_trap','on_cast')
    ?(deployScoutTrap(skill,lockedTarget),{hitCount:0,totalDamage:0})
    :executeSkillHits(skill,resolveSkillMultiplier(skill,lockedTarget),isMagic,lockedTarget);
  const hitCount=primaryResult.hitCount,totalDamage=primaryResult.totalDamage;
  applySkillDrain(skill,totalDamage,true);
  if(totalDamage>0)applyStatusEffects(skillEffects(skill,'after_damage'),lockedTarget,skill);
  if((totalDamage>0||hasSkillEffect(skill,'deploy_trap','on_cast'))&&getCurrentFoe()===lockedTarget&&getEnemyHp()>0&&typeof getClassSkillChain==='function'){
   const chainSkill=getClassSkillChain(skill);
   if(chainSkill){
    const chainResource=chainSkill.resourceType==='MP'?getCurrentMp():getCurrentSp();
    if(chainResource>=chainSkill.resourceCost){
     if(chainSkill.resourceType==='MP')setCurrentMp(chainResource-chainSkill.resourceCost);else setCurrentSp(chainResource-chainSkill.resourceCost);
     if(typeof recordClassSkillChainUse==='function')recordClassSkillChainUse(chainSkill);else if(typeof recordClassSkillUse==='function')recordClassSkillUse(chainSkill);
     let chainHits=0,chainDamage=0;
     if(hasSkillEffect(chainSkill,'apply_status','on_trap_trigger')){
      if(addScoutTrapEffects(chainSkill,lockedTarget))chainHits=1;
     }else{
      applySkillPreHitEffect(chainSkill,false);
      const chainMagic=chainSkill.resourceType==='MP';
      const chainResult=executeSkillHits(chainSkill,resolveSkillMultiplier(chainSkill,lockedTarget),chainMagic,lockedTarget);
      chainHits=chainResult.hitCount;chainDamage=chainResult.totalDamage;
      applySkillDrain(chainSkill,chainDamage,false);
      if(chainDamage>0)applyStatusEffects(skillEffects(chainSkill,'after_damage'),lockedTarget,chainSkill);
     }
     if(!getSuppressLog())pushLog('連鎖觸發「'+chainSkill.name+'」'+(chainHits>1?'，追加 '+chainHits+' 段攻擊':'')+'。');
    }
   }
  }
  if(!getSuppressLog())pushLog('施放「'+skill.name+'」'+(hitCount>1?'，連續攻擊 '+hitCount+' 段':'')+'。');
  if(showFeedback)toast('施放職業技能：'+skill.name);
 }
 performEnemyResponse(retaliationTarget);
 if(skillEffectSystem&&skillEffectSystem.advanceTurn)skillEffectSystem.advanceTurn();
}
return Object.freeze({simulate,strike:strikeAction,enemyRetaliates:enemyRetaliatesAction,enemyBonusAttacks,performSelectedSkill,advanceMonsterStatusEffects});}g.TalesWeaverCombatSystem=Object.freeze({create});})(window);
