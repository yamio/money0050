'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),pathLib=require('node:path');
global.window=global;global.document={getElementById:()=>null};
require('../js/data-loader.js');require('../js/systems/skill-tree-system.js');
require('../js/systems/skill-effect-system.js');require('../js/systems/status-effect-engine.js');require('../js/systems/character-system.js');
require('../js/systems/equipment-affix-target-status-system.js');require('../js/systems/combat-system.js');
const root=pathLib.resolve(__dirname,'..'),read=name=>fs.readFileSync(pathLib.join(root,'database',name),'utf8'),parse=TalesWeaverData.parseCSV;
const characterIds=['boris','lucian','mila','tichiel','maximin','ispin','sivelin','naya'];
const tree=TalesWeaverSkillTreeSystem.create({classes:parse(read('class_mastery.csv')),nodes:parse(read('skill_tree.csv')),talents:parse(read('character_talents.csv')),masteryProgression:parse(read('class_mastery_progression.csv')),talentProgression:parse(read('character_talent_progression.csv')),characterIds});
const effectSystem=TalesWeaverSkillEffectSystem.create({effects:parse(read('skill_effects.csv')),skillTreeSystem:tree});
const progress=tree.setActiveClass(tree.createProgress('boris'),'swordsman').progress;
const state={character:'boris',startingType:0,level:20,stats:{stab:10,hack:10,dex:10,agi:10,int:10,mr:10,def:10},playerStatusEffects:[],skillProgressByCharacter:{boris:progress},autoBattle:true,classGuardTurns:0,classGuardRate:0};
const bonuses=()=>{const result={stab:0,hack:0,dex:0,agi:0,int:0,mr:0,def:0,hp:0,mp:0,sp:0,atk:0,matk:0,mdef:0,critPct:0,evasionPct:0,accuracyPct:0,attackSpeedPct:0,damageReductionPct:0};Object.entries(effectSystem.getBonuses(state.skillProgressByCharacter.boris)).forEach(([k,v])=>result[k]=(result[k]||0)+v);return result;};
const effectiveStat=key=>(state.stats[key]||0)+(bonuses()[key]||0);
let hp=200,sp=100,mp=100,enemyHp=10000,turn=0,nextSkill=null,nextChain=null,chainTriggered=0;
const actionOrder=[];
const foe={id:'test_foe',name:'測試魔物',level:20,isBoss:false,specialAbilities:{},stats:{atk:1,def:0,agi:0,evasionPct:0,damageReductionPct:0}};
const Progression={expRequired:()=>100};
const statusEngine=TalesWeaverStatusEffectEngine.create();
const targetStatuses=TalesWeaverEquipmentAffixTargetStatusSystem.create(statusEngine);
let statusApplicationCalls=0;
const countedTargetStatuses={apply:(...args)=>{statusApplicationCalls++;return targetStatuses.apply(...args);},advanceTime:(...args)=>targetStatuses.advanceTime(...args),resolveAction:(...args)=>targetStatuses.resolveAction(...args),clear:(...args)=>targetStatuses.clear(...args),clearAll:(...args)=>targetStatuses.clearAll(...args),getActive:(...args)=>targetStatuses.getActive(...args)};
const characterSystem=TalesWeaverCharacterSystem.create({
 state,statusEffectEngine:statusEngine,characters:{boris:{bonus:1,starts:[{hp:200,sp:100,mp:100}]}},Progression,
 startFor:()=>({hp:200,sp:100,mp:100}),effectiveStat,equipmentBonuses:bonuses,
 getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 getCurrentFoe:()=>foe,getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},monsterAffixEffect:()=>null,
 monsterRuntimeFlag:()=>false,setMonsterRuntimeFlag:()=>{},foeMaxHp:()=>10000,handlePlayerDefeat:()=>{},getSuppressLog:()=>true,pushLog:()=>{}
});
const CombatRules={playerAccuracy:()=>1,hit:()=>true,playerCriticalChance:()=>0,damage:(base,multiplier,variance,critical,defense)=>Math.max(1,Math.floor(base*multiplier*variance*critical-defense)),incomingDamage:(base,defense)=>Math.max(1,Math.floor(base-defense))};
const combat=TalesWeaverCombatSystem.create({
 isOfflineBoss:()=>false,offlineBossTick:()=>{},isAutoBattle:()=>true,advanceCombatTime:()=>{},attackInterval:()=>2000,
 getAttackRemainder:()=>0,setAttackRemainder:()=>{},performAction:()=>combat.performSelectedSkill(false),
 getSuppressLog:()=>true,setSuppressLog:()=>{},log:()=>{},state,skillsById:{},getClassSkill:()=>nextSkill,getClassSkillChain:source=>source&&source.id==='test_source'?nextChain:null,
 recordClassSkillUse:skill=>{turn++;},recordClassSkillChainUse:skill=>{if(skill&&skill.type==='chain')chainTriggered++;},advanceClassSkillTurn:()=>{turn++;},getCurrentFoe:()=>foe,effectiveFoeStats:target=>target.stats,
 effectiveStat,equipmentBonuses:bonuses,CombatRules,magicAttackPower:characterSystem.magicAttackPower,attackPower:characterSystem.attackPower,
 monsterAffixEffect:()=>null,triggerMonsterThresholdEffects:()=>{},applyMonsterDefenses:(_foe,damage)=>damage,
 foeMaxHp:()=>10000,tryMonsterSplit:()=>false,currentMonsterRewardGold:()=>0,defeatEnemy:()=>0,handlePlayerDefeat:()=>{},
 getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},
 getPlayerDefeatedThisAction:()=>false,setPlayerDefeatedThisAction:()=>{},getCurrentMonsterInstance:()=>null,
 monsterRuntimeFlag:()=>false,monsterEffectValue:()=>0,setMonsterRuntimeFlag:()=>{},runEnemyRetaliate:()=>actionOrder.push('enemy-retaliation'),beforeRetaliation:()=>{actionOrder.push('potion-check');if(hp<=20)hp=80;},
 strike:(multiplier,isMagic,intScaling)=>combat.strike(multiplier,isMagic,intScaling),
 playerStatusMagnitude:()=>0,pushLog:()=>{},toast:()=>{},getLastResourceFallbackMessage:()=>'',setLastResourceFallbackMessage:()=>{},
 getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 runEnemyBonusAttacks:()=>{},setBattleStatus:()=>{},defense:characterSystem.defense,magicDefense:characterSystem.magicDefense,
 maxHp:characterSystem.maxHp,monsterFlagValue:()=>0,applyPlayerStatus:()=>{},equipmentAffixTargetStatusSystem:countedTargetStatuses,safeInt:(v,d)=>Number.isSafeInteger(Number(v))?Number(v):d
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
 state.skillProgressByCharacter.boris.characterTalentProgress.points=9;state.skillProgressByCharacter.boris.characterTalentProgress.earnedPoints=9;
 let talentProgress=state.skillProgressByCharacter.boris;
 for(const talentId of ['boris_talent_a_01','boris_talent_a_02','boris_talent_a_03']){
  for(let rank=0;rank<3;rank++){const talent=tree.investTalent(talentProgress,20,talentId);assert.equal(talent.ok,true);talentProgress=talent.progress;}
 }
 state.skillProgressByCharacter.boris=talentProgress;
 const talentDamage=actionDamage();
 assert.ok(talentDamage>classPassiveDamage,'invested character talent must increase real combat damage');
 assert.equal(turn,3,'each basic combat action must advance the class-skill turn once');
 nextSkill={id:'test_source',type:'active',name:'前置技能',resourceType:'SP',resourceCost:1,effectivePower:1.1,powerMultiplier:1.1,intScaling:0,hitCount:1,effectType:'damage',effectValue:0};
 nextChain={id:'test_chain',type:'chain',name:'連鎖技能',resourceType:'SP',resourceCost:1,effectivePower:1.5,powerMultiplier:1.5,intScaling:0,hitCount:1,effectType:'damage',effectValue:0};
 enemyHp=10000;sp=100;turn=0;chainTriggered=0;
 combat.performSelectedSkill(false);
 assert.equal(chainTriggered,1,'a successful prerequisite skill hit must trigger its chain skill in the same action');
 assert.equal(turn,1,'a chain follow-up must not advance the global skill turn twice');
 nextSkill={id:'test_status',type:'active',name:'狀態測試技能',resourceType:'SP',resourceCost:1,effectivePower:1.1,powerMultiplier:1.1,intScaling:0,hitCount:3,effectType:'apply_status',effectValue:.2,statusType:'burn_dot',statusDurationMs:4500};
 nextChain=null;enemyHp=10000;sp=100;turn=0;statusApplicationCalls=0;
 combat.performSelectedSkill(false);
 assert.equal(targetStatuses.getActive(foe).find(effect=>effect.type==='burn_dot')?.remainingMs,4500,'a successful class skill hit must apply status through the shared monster adapter');
 assert.equal(statusApplicationCalls,1,'a multi-hit class skill applies its configured status once per skill action, not once per hit');
 targetStatuses.clear(foe);
 nextSkill={id:'test_source',type:'active',name:'連鎖前置技能',resourceType:'SP',resourceCost:1,effectivePower:1.1,powerMultiplier:1.1,intScaling:0,hitCount:1,effectType:'damage',effectValue:0};
 nextChain={id:'test_chain_status',type:'chain',name:'狀態連鎖技能',resourceType:'SP',resourceCost:1,effectivePower:1.2,powerMultiplier:1.2,intScaling:0,hitCount:2,effectType:'apply_status',effectValue:.3,statusType:'stun',statusDurationMs:2500};
 enemyHp=10000;sp=100;turn=0;statusApplicationCalls=0;
 combat.performSelectedSkill(false);
 assert.equal(statusApplicationCalls,1,'a chain skill applies its status once for the chain action, not once per hit');
 assert.equal(targetStatuses.getActive(foe).find(effect=>effect.type==='stun')?.remainingMs,2500,'chain status is applied only after its successful hits');
 targetStatuses.clear(foe);
 nextSkill={id:'test_status_miss',type:'active',name:'未命中狀態技能',resourceType:'SP',resourceCost:1,effectivePower:1.1,powerMultiplier:1.1,intScaling:0,hitCount:1,effectType:'apply_status',effectValue:.2,statusType:'burn_dot',statusDurationMs:4500};
 nextChain=null;enemyHp=10000;sp=100;turn=0;statusApplicationCalls=0;
 const originalHit=CombatRules.hit;CombatRules.hit=()=>false;
 try{combat.performSelectedSkill(false);}finally{CombatRules.hit=originalHit;}
 assert.equal(statusApplicationCalls,0,'a missed class skill must not apply its status effect');

 const boss={id:'drain_boss',name:'吸血首領',level:200,isBoss:true,hp:10000,specialAbilities:{drain:[.05],heavy:[1.5,3]},stats:{atk:1000,matk:0,def:0,mdef:0}};
 state.bossTurn=0;state.bossPhase=1;state.bossBleedTurns=0;state.classGuardTurns=0;enemyHp=5000;hp=200;
 const expectedBossDamage=Math.max(1,Math.floor(1000-characterSystem.defense()));
 combat.enemyRetaliates(boss);
 assert.equal(hp,200-expectedBossDamage,'boss drain test must apply the boss attack before its lifesteal');
 assert.equal(enemyHp,5000+Math.floor(expectedBossDamage*.05),'boss drain must heal 5% of damage dealt, not 5% of maximum HP');
 const magicBoss={id:'silenced_magic_boss',name:'沉默測試首領',level:200,isBoss:true,attackType:'magic',specialAbilities:{},stats:{atk:1000,matk:1200,def:0,mdef:0}};
 state.bossTurn=0;hp=200;enemyHp=5000;
 countedTargetStatuses.apply(magicBoss,[{type:'silence',durationMs:3000,magnitude:0}]);
 combat.enemyRetaliates(magicBoss);
 assert.equal(hp,200,'silence must prevent a Boss magic attack from dealing damage');
 assert.equal(state.bossTurn,0,'a silenced magic action does not consume a Boss action counter');
 countedTargetStatuses.clear(magicBoss);
 combat.enemyRetaliates(magicBoss);
 const expectedMagicBossDamage=Math.max(1,Math.floor(1200-characterSystem.magicDefense()));
 assert.equal(hp,200-expectedMagicBossDamage,'a magic Boss uses MATK against player MDEF');
 assert.equal(state.bossTurn,1,'a successful magic Boss action advances the action counter');
 magicBoss.attackType='physical';
 hp=200;state.bossTurn=0;
 combat.enemyRetaliates(magicBoss);
 assert.equal(hp,200-expectedBossDamage,'physical Boss attacks continue to use ATK against player DEF');
 assert.equal(state.bossTurn,1,'a physical Boss action advances the action counter');
 const stunnedBoss={id:'stunned_action_counter_boss',name:'暈眩計數首領',level:200,isBoss:true,specialAbilities:{},stats:{atk:1000,matk:0,def:0,mdef:0}};
 state.bossTurn=7;hp=200;
 countedTargetStatuses.apply(stunnedBoss,[{type:'stun',durationMs:2000,magnitude:0}]);
 combat.enemyRetaliates(stunnedBoss);
 assert.equal(hp,200,'a stunned Boss cannot execute its physical action');
 assert.equal(state.bossTurn,7,'a skipped Boss action does not consume its action counter');
 countedTargetStatuses.clear(stunnedBoss);
 actionOrder.length=0;nextSkill=null;enemyHp=10000;hp=10;sp=100;
 combat.performSelectedSkill(false);
 assert.deepEqual(actionOrder,['potion-check','enemy-retaliation'],'automatic potion check must occur before enemy retaliation');
 assert.equal(hp,80,'pre-retaliation potion check must restore HP before the enemy response');

}finally{Math.random=originalRandom;}
console.log('Combat integration tests passed: real CombatSystem strike uses CharacterSystem stats with class passive and character talent bonuses.');
