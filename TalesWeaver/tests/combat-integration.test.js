'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),pathLib=require('node:path');
global.window=global;global.document={getElementById:()=>null};
require('../js/data-loader.js');require('../js/systems/skill-tree-system.js');
require('../js/systems/skill-effect-system.js');require('../js/systems/class-skill-system.js');require('../js/systems/status-effect-engine.js');require('../js/systems/equipment-affix-target-status-system.js');require('../js/systems/character-system.js');
require('../js/systems/combat-system.js');
const root=pathLib.resolve(__dirname,'..'),read=name=>fs.readFileSync(pathLib.join(root,'database',name),'utf8'),parse=TalesWeaverData.parseCSV;
const characterIds=['boris','lucian','mila','tichiel','maximin','ispin','sivelin','naya'];
const tree=TalesWeaverSkillTreeSystem.create({classes:parse(read('class_mastery.csv')),nodes:parse(read('skill_tree.csv')),talents:parse(read('character_talents.csv')),masteryProgression:parse(read('class_mastery_progression.csv')),talentProgression:parse(read('character_talent_progression.csv')),characterIds});
const effectSystem=TalesWeaverSkillEffectSystem.create({effects:parse(read('skill_effects.csv')),skillTreeSystem:tree});
const classSkillSystem=TalesWeaverClassSkillSystem.create({skills:parse(read('class_skills.csv')),effects:parse(read('class_skill_effects.csv')),skillTreeSystem:tree});
const sharedStatusEngine=TalesWeaverStatusEffectEngine.create();
const monsterStatusSystem=TalesWeaverEquipmentAffixTargetStatusSystem.create(sharedStatusEngine);
const actualSkill=id=>{const skill=classSkillSystem.getSkill(id);assert.ok(skill,'actual class skill exists: '+id);return {...skill,rank:1,effectivePower:skill.powerMultiplier};};
const progress=tree.setActiveClass(tree.createProgress('boris'),'swordsman').progress;
const state={character:'boris',startingType:0,level:20,stats:{stab:10,hack:10,dex:10,agi:10,int:10,mr:10,def:10},playerStatusEffects:[],skillProgressByCharacter:{boris:progress},autoBattle:true,classGuardTurns:0,classGuardRate:0,classShieldHp:0,classShieldTurns:0};
const bonuses=()=>{const result={stab:0,hack:0,dex:0,agi:0,int:0,mr:0,def:0,hp:0,mp:0,sp:0,atk:0,matk:0,mdef:0,critPct:0,evasionPct:0,accuracyPct:0,attackSpeedPct:0,damageReductionPct:0};Object.entries(effectSystem.getBonuses(state.skillProgressByCharacter.boris)).forEach(([k,v])=>result[k]=(result[k]||0)+v);return result;};
const effectiveStat=key=>(state.stats[key]||0)+(bonuses()[key]||0);
let hp=200,sp=100,mp=100,enemyHp=10000,turn=0,nextSkill=null,nextChain=null,chainTriggered=0,strikeCount=0,summonsRuntime=null,currentMonsterInstance=null;
const actionOrder=[],appliedTrapEffects=[],appliedPlayerStatuses=[],removedEnemyStatuses=[],strikeModes=[];
const foe={id:'test_foe',name:'測試魔物',level:20,isBoss:false,specialAbilities:{},stats:{atk:1,def:0,agi:0,evasionPct:0,damageReductionPct:0}};
const Progression={expRequired:()=>100};
const characterSystem=TalesWeaverCharacterSystem.create({
 state,characters:{boris:{bonus:1,starts:[{hp:200,sp:100,mp:100}]}},Progression,
 startFor:()=>({hp:200,sp:100,mp:100}),effectiveStat,equipmentBonuses:bonuses,
 getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 getCurrentFoe:()=>foe,getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},monsterAffixEffect:()=>null,
 monsterRuntimeFlag:key=>key==='summons_triggered'?summonsRuntime:false,setMonsterRuntimeFlag:()=>{},foeMaxHp:()=>10000,handlePlayerDefeat:()=>{},getSuppressLog:()=>true,pushLog:()=>{}
});
const CombatRules={playerAccuracy:()=>1,enemyAccuracy:()=>1,enemyCriticalChance:()=>0,hit:()=>true,playerCriticalChance:()=>0,damage:(base,multiplier,variance,critical,defense)=>Math.max(1,Math.floor(base*multiplier*variance*critical-defense)),incomingDamage:()=>1};
const combat=TalesWeaverCombatSystem.create({
 isOfflineBoss:()=>false,offlineBossTick:()=>{},isAutoBattle:()=>true,advanceResources:()=>{},attackInterval:()=>2000,
 getAttackRemainder:()=>0,setAttackRemainder:()=>{},performAction:()=>combat.performSelectedSkill(false),
 getSuppressLog:()=>true,setSuppressLog:()=>{},log:()=>{},state,skillsById:{},skillEffectSystem:effectSystem,getClassSkill:()=>nextSkill,getClassSkillChain:source=>source&&(source.id==='test_source'||source.id==='test_trap'||source.id==='cs_sc_b_01')?nextChain:null,
 recordClassSkillUse:skill=>{turn++;},recordClassSkillChainUse:skill=>{if(skill&&skill.type==='chain')chainTriggered++;},advanceClassSkillTurn:()=>{turn++;},getCurrentFoe:()=>foe,effectiveFoeStats:target=>target.stats,
 effectiveStat,equipmentBonuses:bonuses,CombatRules,magicAttackPower:characterSystem.magicAttackPower,attackPower:characterSystem.attackPower,
 monsterAffixEffect:()=>null,triggerMonsterThresholdEffects:()=>{},applyMonsterDefenses:(_foe,damage)=>damage,
 foeMaxHp:()=>10000,tryMonsterSplit:()=>false,currentMonsterRewardGold:()=>0,defeatEnemy:()=>0,handlePlayerDefeat:()=>{},
 getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},
 getPlayerDefeatedThisAction:()=>false,setPlayerDefeatedThisAction:()=>{},getCurrentMonsterInstance:()=>currentMonsterInstance,
 monsterRuntimeFlag:key=>key==='summons_triggered'?summonsRuntime:false,monsterEffectValue:()=>0,setMonsterRuntimeFlag:()=>{},runEnemyRetaliate:()=>actionOrder.push('enemy-retaliation'),beforeRetaliation:()=>{actionOrder.push('potion-check');if(hp<=20)hp=80;},equipmentAffixTargetStatusSystem:{apply:(target,effects)=>{actionOrder.push('trap-status');appliedTrapEffects.push({target,effects});return monsterStatusSystem.apply(target,effects);},remove:(target,type)=>{removedEnemyStatuses.push({target,type});return monsterStatusSystem.remove(target,type);},clear:target=>monsterStatusSystem.clear(target),resolveAction:target=>monsterStatusSystem.resolveAction(target),advanceTime:(target,ms,maxHp)=>monsterStatusSystem.advanceTime(target,ms,maxHp),getActive:target=>monsterStatusSystem.getActive(target)},
 strike:(multiplier,isMagic,intScaling)=>{strikeCount++;strikeModes.push({isMagic,intScaling});return combat.strike(multiplier,isMagic,intScaling);},
 playerStatusMagnitude:characterSystem.playerStatusMagnitude,hasPlayerStatus:characterSystem.hasPlayerStatus,pushLog:()=>{},toast:()=>{},getLastResourceFallbackMessage:()=>'',setLastResourceFallbackMessage:()=>{},
 getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 runEnemyBonusAttacks:()=>{},setBattleStatus:()=>{},defense:characterSystem.defense,magicDefense:characterSystem.magicDefense,
 maxHp:characterSystem.maxHp,maxSp:()=>1000,maxMp:()=>1000,monsterFlagValue:()=>0,applyPlayerStatus:(type,duration,magnitude,stackLimit)=>{appliedPlayerStatuses.push({type,duration,magnitude,stackLimit});return characterSystem.applyPlayerStatus(type,duration,magnitude,stackLimit);},removePlayerStatus:characterSystem.removePlayerStatus,safeInt:(v,d)=>Number.isSafeInteger(Number(v))?Number(v):d
});
const originalRandom=Math.random;Math.random=()=>0.5;
function actionDamage(){const before=enemyHp;combat.performSelectedSkill(false);return before-enemyHp;}
try{
 const baseline=actionDamage();
 const mastery=tree.grantMasteryLevel(state.skillProgressByCharacter.boris,'swordsman',20);assert.equal(mastery.ok,true);state.skillProgressByCharacter.boris=mastery.progress;
 let invested=tree.investNode(state.skillProgressByCharacter.boris,'swordsman','sw_core_01');
 assert.equal(invested.ok,true);state.skillProgressByCharacter.boris=invested.progress;
 state.skillProgressByCharacter.boris.classProgress.swordsman.builds[0].passiveSkills.push('sw_core_01');
 const classPassiveDamage=actionDamage();
 assert.ok(classPassiveDamage>baseline,'invested class passive must increase real combat damage through CharacterSystem.attackPower');
for(let level=3;level<=5;level++){const extraMastery=tree.grantMasteryLevel(state.skillProgressByCharacter.boris,'swordsman',20);assert.equal(extraMastery.ok,true);state.skillProgressByCharacter.boris=extraMastery.progress;}
let passiveNode=tree.investNode(state.skillProgressByCharacter.boris,'swordsman','sw_core_02');
assert.equal(passiveNode.ok,true,'multi-hit passive node must be investable after its prerequisite');
state.skillProgressByCharacter.boris=passiveNode.progress;
state.skillProgressByCharacter.boris.classProgress.swordsman.builds[0].passiveSkills.push('sw_core_02');
nextSkill={id:'test_passive_combo',type:'active',name:'被動連段測試',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:3,effectType:'damage',effects:[]};
enemyHp=10000;sp=100;const passiveComboDamage=actionDamage();
state.skillProgressByCharacter.boris.classProgress.swordsman.builds[0].passiveSkills=
 state.skillProgressByCharacter.boris.classProgress.swordsman.builds[0].passiveSkills.filter(id=>id!=='sw_core_02');
enemyHp=10000;sp=100;const noPassiveComboDamage=actionDamage();
assert.ok(passiveComboDamage>noPassiveComboDamage,'multi-hit passive must increase real combat damage through the combat runtime');
state.skillProgressByCharacter.boris.classProgress.swordsman.builds[0].passiveSkills.push('sw_core_02');

 state.skillProgressByCharacter.boris.characterTalentProgress.points=9;state.skillProgressByCharacter.boris.characterTalentProgress.earnedPoints=9;
 let talentProgress=state.skillProgressByCharacter.boris;
 for(const talentId of ['boris_talent_a_01','boris_talent_a_02','boris_talent_a_03']){
  for(let rank=0;rank<3;rank++){const talent=tree.investTalent(talentProgress,20,talentId);assert.equal(talent.ok,true);talentProgress=talent.progress;}
 }
 state.skillProgressByCharacter.boris=talentProgress;
 const talentDamage=actionDamage();
 assert.ok(talentDamage>classPassiveDamage,'invested character talent must increase real combat damage');
 assert.equal(turn,5,'each completed combat action, including passive damage comparisons, must advance the class-skill turn once');
 nextSkill={id:'test_source',type:'active',name:'前置技能',resourceType:'SP',resourceCost:1,effectivePower:1.1,powerMultiplier:1.1,intScaling:0,hitCount:1,effectType:'damage',effectValue:0,effects:[]};
 nextChain={id:'test_chain',type:'chain',name:'連鎖技能',resourceType:'SP',resourceCost:1,effectivePower:1.5,powerMultiplier:1.5,intScaling:0,hitCount:1,effectType:'damage',effectValue:0,effects:[]};
 enemyHp=10000;sp=100;turn=0;chainTriggered=0;
 combat.performSelectedSkill(false);
 assert.equal(chainTriggered,1,'a successful prerequisite skill hit must trigger its chain skill in the same action');
 assert.equal(turn,1,'a chain follow-up must not advance the global skill turn twice');
 nextSkill={id:'test_trap',type:'active',name:'捕獸陷阱',resourceType:'SP',resourceCost:1,effectivePower:1.5,powerMultiplier:1.5,intScaling:0,hitCount:1,effectType:'damage',effectValue:0,effects:[{id:'trap_deploy',trigger:'on_cast',type:'deploy_trap',value:0,chance:1},{id:'trap_bind',trigger:'on_trap_trigger',type:'apply_status',target:'enemy',condition:'status:bind',value:.15,durationMs:2000,tickDamageScale:0,chance:1}]};
 nextChain={id:'test_trap_poison',type:'chain',name:'衰弱毒霧',resourceType:'SP',resourceCost:1,effectivePower:1.2,powerMultiplier:1.2,intScaling:0,hitCount:1,effectType:'damage',effectValue:0,effects:[{id:'trap_poison',trigger:'on_trap_trigger',type:'apply_status',target:'enemy',condition:'status:poison_dot',value:.01,durationMs:5000,tickDamageScale:1,chance:1}]};
 enemyHp=10000;sp=100;actionOrder.length=0;appliedTrapEffects.length=0;
 const beforeTrap=enemyHp;combat.performSelectedSkill(false);
 assert.ok(enemyHp<beforeTrap,'deployed scout trap must deal damage before the enemy response');
 assert.deepEqual(actionOrder,['potion-check','trap-status','enemy-retaliation'],'trap status must resolve after potion checks and before enemy retaliation');
 assert.ok(appliedTrapEffects[0].effects.some(effect=>effect.type==='bind'),'capture trap must apply a bind effect');
 assert.ok(appliedTrapEffects[0].effects.some(effect=>effect.type==='poison_dot'),'unlocked weakening mist chain must add poison damage to the trap');
 assert.deepEqual(monsterStatusSystem.getActive(foe).map(effect=>effect.type).sort(),['bind','poison_dot'],'combat trap effects must persist in the shared millisecond status engine');
 monsterStatusSystem.clear(foe);
 nextSkill={id:'test_burn',type:'active',name:'烈焰術',resourceType:'MP',resourceCost:1,effectivePower:1.4,powerMultiplier:1.4,intScaling:4,hitCount:1,effectType:'damage',effects:[{id:'burn',trigger:'after_damage',type:'apply_status',target:'enemy',condition:'status:burn_dot',value:.02,durationMs:4000,tickDamageScale:1,chance:1}]};
 nextChain=null;enemyHp=10000;mp=100;actionOrder.length=0;appliedTrapEffects.length=0;combat.performSelectedSkill(false);
 assert.ok(appliedTrapEffects.some(entry=>entry.effects.some(effect=>effect.type==='burn_dot')),'successful class skill hits must apply normalized after_damage status effects');
 assert.ok(monsterStatusSystem.getActive(foe).some(effect=>effect.type==='burn_dot'),'burn status must be stored by the shared status engine');
 monsterStatusSystem.clear(foe);
  nextSkill={id:'test_frost',type:'active',name:'冰霜術',resourceType:'MP',resourceCost:1,effectivePower:1.7,powerMultiplier:1.7,intScaling:4,hitCount:1,effectType:'damage',effects:[{id:'frost',trigger:'after_damage',type:'apply_status',target:'enemy',condition:'status:stun',value:.1,durationMs:2500,tickDamageScale:0,chance:1}]};
  nextChain=null;enemyHp=10000;mp=100;appliedTrapEffects.length=0;combat.performSelectedSkill(false);
  assert.ok(appliedTrapEffects.some(entry=>entry.effects.some(effect=>effect.type==='stun'&&effect.durationMs===2500)),'ice spell must apply a 2.5-second stun through the shared status adapter');
 assert.equal(monsterStatusSystem.getActive(foe)[0].remainingMs,2500,'stun must persist for the exact configured millisecond duration');
 monsterStatusSystem.clear(foe);
  nextSkill={id:'test_on_cast_enemy_status',type:'active',name:'起手暈眩',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'on_cast_stun',trigger:'on_cast',type:'apply_status',target:'enemy',condition:'status:stun',value:.1,durationMs:2500,tickDamageScale:0,chance:1}]};
  nextChain=null;enemyHp=10000;sp=100;appliedTrapEffects.length=0;combat.performSelectedSkill(false);
  assert.ok(appliedTrapEffects.some(entry=>entry.effects.some(effect=>effect.type==='stun'&&effect.durationMs===2500)),'on_cast enemy statuses must use the shared status adapter');
  nextSkill={id:'test_on_cast_self_status',type:'active',name:'自我緩速',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'on_cast_slow',trigger:'on_cast',type:'apply_status',target:'self',condition:'status:slow',value:.2,durationMs:3000,tickDamageScale:0,chance:1}]};
  nextChain=null;enemyHp=10000;sp=100;appliedPlayerStatuses.length=0;combat.performSelectedSkill(false);
  assert.deepEqual(appliedPlayerStatuses.map(effect=>effect.type),['slow'],'on_cast self statuses must route through the player status adapter');
  assert.equal(characterSystem.applyPlayerStatus('poison',5000,.1),true);
  characterSystem.applyPlayerStatus('stun',2500,0);
 nextSkill={id:'test_stunned_action',type:'active',name:'暈眩中技能',resourceType:'SP',resourceCost:10,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[]};
 nextChain=null;enemyHp=10000;sp=100;const stunnedEnemyHp=enemyHp;const stunnedStrikeCount=strikeCount;combat.performSelectedSkill(false);
 assert.equal(enemyHp,stunnedEnemyHp,'player stun must prevent the selected skill from dealing damage');
 assert.equal(sp,100,'player stun must prevent skill resource consumption');
 assert.equal(strikeCount,stunnedStrikeCount,'player stun must prevent the normal attack fallback');
 characterSystem.removePlayerStatus('stun');
 nextSkill={id:'test_cleanse',type:'active',name:'淨化術',resourceType:'MP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'cleanse_poison',trigger:'on_cast',type:'cleanse_status',target:'self',value:0,chance:1,condition:'status:poison'}]};
  nextChain=null;enemyHp=10000;mp=100;combat.performSelectedSkill(false);
  assert.equal(characterSystem.playerStatusMagnitude('poison'),0,'on_cast cleanse effects must remove the specified player status');
  assert.equal(characterSystem.playerStatusMagnitude('slow'),.2,'cleansing one status must preserve unrelated statuses');
  nextSkill={id:'test_enemy_cleanse',type:'active',name:'驅散',resourceType:'MP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'cleanse_stun',trigger:'on_cast',type:'cleanse_status',target:'enemy',value:0,chance:1,condition:'status:stun'}]};
  nextChain=null;enemyHp=10000;mp=100;removedEnemyStatuses.length=0;combat.performSelectedSkill(false);
  assert.deepEqual(removedEnemyStatuses.map(effect=>effect.type),['stun'],'enemy cleanse effects must route through the monster status adapter');





 nextSkill={id:'test_restore_sp',type:'active',name:'戰技回復',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'restore_sp',trigger:'on_cast',type:'restore_resource',target:'self',value:25,chance:1,condition:'resource:sp'}]};
 nextChain=null;enemyHp=10000;sp=50;combat.performSelectedSkill(false);
 assert.equal(sp,74,'resource restoration must restore the configured SP amount after skill cost');
 nextSkill={id:'test_restore_mp',type:'active',name:'魔力回復',resourceType:'MP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'restore_mp',trigger:'on_cast',type:'restore_resource',target:'self',value:25,chance:1,condition:'resource:mp'}]};
 nextChain=null;enemyHp=10000;mp=990;combat.performSelectedSkill(false);
 assert.equal(mp,1000,'resource restoration must respect the maximum MP cap');


 nextSkill={id:'test_charge',type:'active',name:'蓄力',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'charge',trigger:'on_cast',type:'charge_next_attack',target:'self',value:.5,chance:1}]};
 nextChain=null;enemyHp=10000;sp=100;state.classChargeMultiplier=1;
 const chargeStartHp=enemyHp;combat.performSelectedSkill(false);
 assert.equal(enemyHp,chargeStartHp,'charging must not deal damage during the preparation action');
 assert.equal(state.classChargeMultiplier,1.5,'charge effect must store its configured next-attack multiplier');
 nextSkill={id:'test_charged_strike',type:'active',name:'蓄力斬',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[]};
 nextChain=null;sp=100;state.classChargeMultiplier=1;const unchargedDamage=actionDamage();
 state.classChargeMultiplier=1.5;enemyHp=10000;sp=100;const chargedDamage=actionDamage();
 assert.ok(chargedDamage>unchargedDamage,'the next damaging skill must consume and apply the stored charge multiplier');
 assert.equal(state.classChargeMultiplier,1,'charge must be consumed exactly once');
 nextSkill={id:'test_combo',type:'active',name:'連擊',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'combo',trigger:'on_cast',type:'combo_hit_bonus',target:'self',value:2,chance:1}]};
 nextChain=null;enemyHp=10000;sp=100;strikeCount=0;combat.performSelectedSkill(false);
 assert.equal(strikeCount,3,'combo hit bonus must add the configured number of real attack hits');
 assert.equal(state.classComboBonusHits,0,'combo hit bonus must be consumed by the current skill');
 nextSkill={id:'test_single_hit',type:'active',name:'單段攻擊',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[]};
 nextChain=null;enemyHp=10000;sp=100;strikeCount=0;combat.performSelectedSkill(false);
 assert.equal(strikeCount,1,'a normal single-hit skill must retain its original hit count');

 nextSkill={id:'test_guard',type:'active',name:'防禦架勢',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'guard',trigger:'on_cast',type:'guard_reduction',target:'self',value:.25,durationTurns:1,chance:1}]};
 nextChain=null;enemyHp=10000;sp=100;state.classGuardTurns=0;state.classGuardRate=0;
 combat.performSelectedSkill(false);
 assert.equal(state.classGuardTurns,1,'guard duration must come from normalized on_cast effect');
 assert.equal(state.classGuardRate,.25,'guard reduction must come from normalized effect value');
 const guardBoss={id:'guard_boss',name:'守勢測試首領',level:200,isBoss:true,specialAbilities:{heavy:[1.5,3]},stats:{atk:1000,matk:0,def:0,mdef:0}};
 state.bossTurn=0;state.bossPhase=1;state.bossBleedTurns=0;hp=200;
 const rawGuardDamage=Math.max(1,Math.floor(1000-characterSystem.defense()));
 combat.enemyRetaliates(guardBoss);
 assert.equal(hp,200-Math.max(1,Math.floor(rawGuardDamage*.75)),'normalized guard effect must reduce the next incoming attack by 25%');
 assert.equal(state.classGuardTurns,0,'one-turn guard duration must expire after the incoming attack');
 nextSkill={id:'test_shield',type:'active',name:'魔力護盾',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'shield',trigger:'on_cast',type:'shield_absorb',target:'self',value:.15,durationTurns:2,chance:1}]};
 nextChain=null;enemyHp=10000;sp=100;hp=200;state.classShieldHp=0;state.classShieldTurns=0;
 combat.performSelectedSkill(false);
 combat.enemyRetaliates(foe);
 assert.equal(state.classShieldHp,Math.floor(characterSystem.maxHp()*.15)-1,'shield must absorb incoming damage from its maximum-HP pool');
 assert.equal(state.classShieldTurns,1,'shield duration must count enemy attacks');
 assert.equal(hp,200,'fully absorbed damage must not reduce player HP');
 state.classShieldHp=1;state.classShieldTurns=1;hp=200;
 combat.enemyRetaliates(foe);
 assert.equal(state.classShieldHp,0,'shield must disappear when depleted');
 assert.equal(state.classShieldTurns,0,'depleted shield must clear its duration');
 assert.equal(hp,200,'last shield point must absorb the final point of damage');
 combat.enemyRetaliates(foe);
 assert.equal(hp,199,'damage must reach HP after shield depletion');
 state.combatEncounterSerial=1;state.classDefenseEncounter=0;state.classGuardTurns=2;state.classGuardRate=.5;state.classShieldHp=100;state.classShieldTurns=2;hp=200;
 combat.enemyRetaliates(foe);
 assert.equal(state.classGuardTurns,0,'guard must not leak into a new combat encounter');
 assert.equal(state.classGuardRate,0,'guard reduction must reset with its encounter');
 assert.equal(state.classShieldHp,0,'shield HP must not leak into a new combat encounter');
 assert.equal(state.classShieldTurns,0,'shield duration must reset with its encounter');
 assert.equal(hp,199,'a stale shield must not absorb damage in a new encounter');
 nextSkill={id:'test_heal',type:'active',name:'治癒',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'heal',trigger:'on_cast',type:'heal_max_hp',target:'self',value:.08,chance:1}]};
 nextChain=null;enemyHp=10000;sp=100;hp=100;
 combat.performSelectedSkill(false);
 assert.equal(hp,100+Math.floor(characterSystem.maxHp()*.08),'healing must use normalized maximum-HP percentage');
 nextSkill={id:'test_lifesteal',type:'active',name:'吸血',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'lifesteal',trigger:'after_damage',type:'lifesteal',target:'self',value:.12,chance:1}]};
 nextChain=null;enemyHp=10000;sp=100;hp=100;
 combat.performSelectedSkill(false);
 assert.ok(hp>100,'lifesteal must be resolved from normalized after_damage effects');
 nextSkill={id:'test_execute',type:'active',name:'處決',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'execute',trigger:'before_damage',type:'execute_bonus',target:'enemy',value:.25,chance:1,condition:'target_hp_pct_lte:30'}]};
 nextChain=null;enemyHp=3000;sp=100;
 const hpBeforeExecute=enemyHp;combat.performSelectedSkill(false);const executeDamage=hpBeforeExecute-enemyHp;
 nextSkill={id:'test_plain',type:'active',name:'普通技能',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[]};
 enemyHp=3000;sp=100;const hpBeforePlain=enemyHp;combat.performSelectedSkill(false);const plainDamage=hpBeforePlain-enemyHp;
 assert.ok(executeDamage>plainDamage,'execute bonus must apply only when the target HP condition is met');
 
  nextSkill={id:'test_evade_stance',type:'active',name:'閃避架勢',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'evade',trigger:'on_cast',type:'evade_chance',target:'self',value:.75,durationTurns:1,chance:1}]};
  nextChain=null;enemyHp=10000;sp=100;state.classEvadeChance=0;state.classEvadeTurns=0;state.classDefenseEncounter=0;combat.performSelectedSkill(false);
  const evadeHp=hp;combat.enemyRetaliates(foe);
  assert.equal(hp,evadeHp,'successful defensive evasion must prevent incoming damage');
  assert.equal(state.classEvadeTurns,0,'one-attack evasion stance must expire after the enemy attack');
  nextSkill={id:'test_reflect_stance',type:'active',name:'反射架勢',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'reflect',trigger:'on_cast',type:'reflect_damage',target:'self',value:.5,durationTurns:1,chance:1}]};
  nextChain=null;enemyHp=10000;sp=100;hp=200;state.classReflectRate=0;state.classReflectTurns=0;combat.performSelectedSkill(false);
  const reflectTargetHp=enemyHp;combat.enemyRetaliates(foe);
  assert.ok(enemyHp<reflectTargetHp,'reflect stance must return a percentage of damage actually taken to the attacker');
  assert.equal(state.classReflectTurns,0,'one-attack reflect stance must expire after the enemy attack');
  nextSkill={id:'test_counter_stance',type:'active',name:'反擊架勢',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'counter',trigger:'on_cast',type:'counter_damage',target:'self',value:.75,durationTurns:1,chance:1}]};
  nextChain=null;enemyHp=10000;sp=100;hp=200;state.classCounterMultiplier=0;state.classCounterTurns=0;combat.performSelectedSkill(false);
  const counterTargetHp=enemyHp;combat.enemyRetaliates(foe);
  assert.ok(enemyHp<counterTargetHp,'counter stance must launch a counterattack after surviving an enemy hit');
  assert.equal(state.classCounterTurns,0,'one-attack counter stance must expire after the enemy attack');

const boss={id:'drain_boss',name:'吸血首領',level:200,isBoss:true,hp:10000,specialAbilities:{drain:[.05],heavy:[1.5,3]},stats:{atk:1000,matk:0,def:0,mdef:0}};
 state.bossTurn=0;state.bossPhase=1;state.bossBleedTurns=0;state.classGuardTurns=0;enemyHp=5000;hp=200;
 const expectedBossDamage=Math.max(1,Math.floor(1000-characterSystem.defense()));
 combat.enemyRetaliates(boss);
 assert.equal(hp,200-expectedBossDamage,'boss drain test must apply the boss attack before its lifesteal');
 assert.equal(enemyHp,5000+Math.floor(expectedBossDamage*.05),'boss drain must heal 5% of damage dealt, not 5% of maximum HP');
 actionOrder.length=0;nextSkill=null;enemyHp=10000;hp=10;sp=100;
 combat.performSelectedSkill(false);
 assert.deepEqual(actionOrder,['potion-check','enemy-retaliation'],'automatic potion check must occur before enemy retaliation');
 assert.equal(hp,80,'pre-retaliation potion check must restore HP before the enemy response');


 const originalIncomingDamage=CombatRules.incomingDamage,originalEnemyAccuracy=CombatRules.enemyAccuracy,originalHit=CombatRules.hit;
 function activatePassives(classId,entries){
  let p=tree.setActiveClass(tree.createProgress('boris'),classId).progress;
  const data=p.classProgress[classId];
  data.nodeRanks=Object.fromEntries(entries.map(([id,rank])=>[id,rank]));
  data.builds[0].passiveSkills=entries.map(([id])=>id);
  state.skillProgressByCharacter.boris=p;
  state.classDefenseEncounter=state.combatEncounterSerial;
  state.classGuardTurns=0;state.classGuardRate=0;state.classShieldHp=0;state.classShieldTurns=0;
  state.classEvadeChance=0;state.classEvadeTurns=0;state.classCounterMultiplier=0;state.classCounterTurns=0;
  state.classReflectRate=0;state.classReflectTurns=0;state.passiveNextSkillBonus=0;
  effectSystem.resetEncounter();
 }
 try{
  CombatRules.hit=accuracy=>Math.random()<accuracy;
  CombatRules.enemyAccuracy=()=>1;
  CombatRules.incomingDamage=()=>100;
  activatePassives('guardian',[['gd_core_02',1],['gd_core_04',1]]);
  hp=200;sp=50;enemyHp=10000;Math.random=()=>0.5;
  combat.enemyRetaliates(foe);
  assert.equal(hp,101,'Guardian core mitigation must reduce a 100-point incoming hit to 99');
  assert.equal(sp,51,'Guardian core passive must restore 1 SP after taking damage');

  activatePassives('guardian',[['gd_b_05',5],['gd_b_06',1]]);
  hp=200;sp=50;enemyHp=10000;Math.random=()=>0;
  combat.enemyRetaliates(foe);
  assert.ok(enemyHp<10000,'Guardian B counter passive must deal real counterattack damage');
  assert.equal(state.passiveNextSkillBonus,.02,'Guardian B counter follow-up must empower the next class skill by 2%');
  nextSkill={id:'test_guardian_followup',type:'active',name:'反擊後追擊',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[]};
  enemyHp=10000;sp=100;const empoweredFollowup=actionDamage();
  state.passiveNextSkillBonus=0;enemyHp=10000;sp=100;const plainFollowup=actionDamage();
  assert.ok(empoweredFollowup>plainFollowup,'stored next-skill passive bonus must be consumed by and increase the next real class skill');

  activatePassives('duelist',[['du_core_04',1]]);
  hp=200;sp=50;enemyHp=10000;CombatRules.enemyAccuracy=()=>0;Math.random=()=>0.5;
  combat.enemyRetaliates(foe);
  assert.equal(state.passiveNextSkillBonus,.02,'Duelist core passive must store a 2% next-skill bonus after evasion');

  activatePassives('swordsman',[['sw_b_06',5]]);
  CombatRules.enemyAccuracy=()=>1;nextSkill={id:'test_passive_bleed',type:'active',name:'被動流血測試',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[]};
  nextChain=null;enemyHp=10000;sp=100;appliedTrapEffects.length=0;Math.random=()=>0;
  combat.performSelectedSkill(false);
  assert.ok(appliedTrapEffects.some(entry=>entry.effects.some(effect=>effect.type==='bleed_dot')),'Sword B passive must apply its configured bleed status through the shared status adapter');

  activatePassives('berserker',[['bz_core_04',5]]);
  nextSkill={id:'test_passive_kill_heal',type:'active',name:'擊殺回血測試',resourceType:'SP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[]};
  nextChain=null;enemyHp=1;sp=100;hp=100;Math.random=()=>0.5;
  combat.performSelectedSkill(false);
  assert.ok(hp>100,'Berserker core passive must heal 5% maximum HP on kill');

  activatePassives('cleric',[['cl_a_05',5],['cl_a_06',5]]);
  nextSkill={id:'test_passive_heal_shield',type:'active',name:'被動治療護盾測試',resourceType:'MP',resourceCost:1,effectivePower:1,powerMultiplier:1,intScaling:0,hitCount:1,effectType:'damage',effects:[{id:'passive_heal',trigger:'on_cast',type:'heal_max_hp',target:'self',value:.08,chance:1}]};
  nextChain=null;enemyHp=10000;mp=100;hp=100;state.classShieldHp=0;state.classShieldTurns=0;Math.random=()=>0.5;
  combat.performSelectedSkill(false);
  assert.ok(hp>100+Math.floor(characterSystem.maxHp()*.08),'Cleric A passive must increase actual healing by 10%');
  assert.equal(state.classShieldHp,Math.floor(characterSystem.maxHp()*.05),'Cleric A passive must grant a 5%-maximum-HP shield after healing');
 }finally{
  CombatRules.incomingDamage=originalIncomingDamage;CombatRules.enemyAccuracy=originalEnemyAccuracy;CombatRules.hit=originalHit;
 }

 // Phase 7: feed the real normalized class_skills.csv + class_skill_effects.csv
 // definitions into CombatSystem rather than hand-authored effect fixtures.
 nextSkill=actualSkill('cs_sc_b_01');
 nextChain=actualSkill('cs_sc_b_03');
 enemyHp=10000;sp=100;actionOrder.length=0;appliedTrapEffects.length=0;Math.random=()=>0.5;
 combat.performSelectedSkill(false);
 assert.ok(enemyHp<10000,'real Scout B trap data must deploy and trigger through CombatSystem');
 const trapStatuses=appliedTrapEffects.flatMap(entry=>entry.effects);
 assert.ok(trapStatuses.some(effect=>effect.type==='bind'&&effect.durationMs===2000),'real Scout B trap must bind for 2 seconds');
 assert.ok(trapStatuses.some(effect=>effect.type==='poison_dot'&&effect.durationMs===5000&&effect.tickDamageScale===1),'real Scout B chain must attach the configured 5-second poison status');
 assert.deepEqual(actionOrder,['potion-check','trap-status','enemy-retaliation'],'real Scout B trap statuses must resolve before enemy retaliation');
 assert.deepEqual(monsterStatusSystem.getActive(foe).map(effect=>effect.type).sort(),['bind','poison_dot'],'real Scout B trap and chain statuses must enter the shared status engine');
 monsterStatusSystem.clear(foe);

 nextSkill=actualSkill('cs_el_b_01');nextChain=null;
 enemyHp=10000;mp=100;appliedTrapEffects.length=0;Math.random=()=>0.1;
 combat.performSelectedSkill(false);
 const realIceStatus=appliedTrapEffects.flatMap(entry=>entry.effects).find(effect=>effect.type==='stun');
 assert.ok(realIceStatus,'real Elementalist B ice skill must proc stun through the shared status adapter');
 assert.equal(monsterStatusSystem.getActive(foe)[0].type,'stun','real ice status must persist in the shared status engine');
 monsterStatusSystem.clear(foe);
 assert.equal(realIceStatus.durationMs,2500,'real Elementalist B stun duration must be 2.5 seconds');

 nextSkill=actualSkill('cs_el_a_01');nextChain=null;
 enemyHp=10000;mp=100;appliedTrapEffects.length=0;Math.random=()=>0.5;
 combat.performSelectedSkill(false);
 const realBurnStatus=appliedTrapEffects.flatMap(entry=>entry.effects).find(effect=>effect.type==='burn_dot');
 assert.ok(realBurnStatus,'real Elementalist A fire skill must apply burn through the shared status adapter');
 assert.equal(monsterStatusSystem.getActive(foe)[0].type,'burn_dot','real burn status must persist in the shared status engine');
 monsterStatusSystem.clear(foe);
 assert.equal(realBurnStatus.durationMs,4000,'real Elementalist A burn duration must be 4 seconds');
 assert.equal(realBurnStatus.tickDamageScale,1,'real Elementalist A burn must retain its configured tick scale');

 nextSkill=actualSkill('cs_gd_a_01');nextChain=null;
 enemyHp=10000;sp=100;state.classShieldHp=0;state.classShieldTurns=0;Math.random=()=>0.5;
 combat.performSelectedSkill(false);
 assert.equal(state.classShieldHp,Math.floor(characterSystem.maxHp()*.12),'real Guardian A shield skill must grant 12% of the actual maximum HP');
 assert.equal(state.classShieldTurns,2,'real Guardian A shield must absorb up to two enemy attacks');

 nextSkill=actualSkill('cs_gd_b_01');nextChain=null;
 enemyHp=10000;sp=100;hp=200;state.classCounterMultiplier=0;state.classCounterTurns=0;Math.random=()=>0.5;
 combat.performSelectedSkill(false);
 assert.equal(state.classCounterMultiplier,.75,'real Guardian B skill must arm its 0.75x counter');
 const guardianCounterHp=enemyHp;
 combat.enemyRetaliates(foe);
 assert.ok(enemyHp<guardianCounterHp,'real Guardian B counter must deal damage after surviving an enemy attack');
 
 // Summoned-minion retaliation reads the same effective foe stats in the shared post-hit path.
 hp=200;enemyHp=10000;summonsRuntime={count:1,turn:2};currentMonsterInstance={monsterId:foe.id};
 state.classShieldHp=0;state.classShieldTurns=0;state.classGuardTurns=0;state.classCounterTurns=0;state.classReflectTurns=0;
 const beforeSummonRetaliationHp=hp;
 combat.enemyRetaliates(foe);
 assert.equal(beforeSummonRetaliationHp-hp,2,'summoned minion retaliation must add 8% of effective ATK (minimum 1) without a ReferenceError');
 summonsRuntime=null;currentMonsterInstance=null;

 nextSkill=null;nextChain=null;
 for(const classId of ['elementalist','cleric']){
  state.character='tichiel';
  state.skillProgressByCharacter.tichiel=tree.setActiveClass(tree.createProgress('tichiel'),classId).progress;
  enemyHp=10000;mp=73;const beforeModes=strikeModes.length;
  combat.performSelectedSkill(false);
  assert.equal(strikeModes.length,beforeModes+1,classId+' basic attack must perform exactly one strike');
  assert.deepEqual(strikeModes.at(-1),{isMagic:true,intScaling:4},classId+' basic attack must use the magic formula with INT coefficient 4');
  assert.equal(mp,73,classId+' magic basic attack must not consume MP');
 }
 state.character='boris';
 state.skillProgressByCharacter.boris=tree.setActiveClass(tree.createProgress('boris'),'swordsman').progress;
 enemyHp=10000;const beforePhysical=strikeModes.length;combat.performSelectedSkill(false);
 assert.equal(strikeModes.length,beforePhysical+1,'physical class basic attack must perform one strike');
 assert.deepEqual(strikeModes.at(-1),{isMagic:false,intScaling:0},'physical class basic attack must remain physical');
 }finally{Math.random=originalRandom;}
console.log('Combat integration tests passed: real CombatSystem strike uses CharacterSystem stats with class passive and character talent bonuses.');
