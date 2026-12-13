'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),pathLib=require('node:path');
global.window=global;global.document={getElementById:()=>null};
require('../js/data-loader.js');require('../js/systems/skill-tree-system.js');
require('../js/systems/skill-effect-system.js');require('../js/systems/character-system.js');
require('../js/systems/combat-system.js');
const root=pathLib.resolve(__dirname,'..'),read=name=>fs.readFileSync(pathLib.join(root,'database',name),'utf8'),parse=TalesWeaverData.parseCSV;
const characterIds=['boris','lucian','mila','tichiel','maximin','ispin','sivelin','naya'];
const tree=TalesWeaverSkillTreeSystem.create({classes:parse(read('class_mastery.csv')),nodes:parse(read('skill_tree.csv')),talents:parse(read('character_talents.csv')),masteryProgression:parse(read('class_mastery_progression.csv')),talentProgression:parse(read('character_talent_progression.csv')),characterIds});
const effectSystem=TalesWeaverSkillEffectSystem.create({effects:parse(read('skill_effects.csv')),skillTreeSystem:tree});
const progress=tree.setActiveClass(tree.createProgress('boris'),'swordsman').progress;
const state={character:'boris',startingType:0,level:20,stats:{stab:10,hack:10,dex:10,agi:10,int:10,mr:10,def:10},playerStatusEffects:[],skillProgressByCharacter:{boris:progress},autoBattle:true,classGuardTurns:0,classGuardRate:0};
const bonuses=()=>{const result={stab:0,hack:0,dex:0,agi:0,int:0,mr:0,def:0,hp:0,mp:0,sp:0,atk:0,matk:0,mdef:0,critPct:0,evasionPct:0,accuracyPct:0,attackSpeedPct:0,damageReductionPct:0};Object.entries(effectSystem.getBonuses(state.skillProgressByCharacter.boris)).forEach(([k,v])=>result[k]=(result[k]||0)+v);return result;};
const effectiveStat=key=>(state.stats[key]||0)+(bonuses()[key]||0);
let hp=200,sp=100,mp=100,enemyHp=10000,turn=0,nextSkill=null,nextChain=null,chainTriggered=0,skillUseCalls=0;
const actionOrder=[];
const foe={id:'test_foe',name:'測試魔物',level:20,isBoss:false,specialAbilities:{},stats:{atk:1,def:0,agi:0,evasionPct:0,damageReductionPct:0}};
const Progression={expRequired:()=>100};
const characterSystem=TalesWeaverCharacterSystem.create({
 state,characters:{boris:{bonus:1,starts:[{hp:200,sp:100,mp:100}]}},Progression,
 startFor:()=>({hp:200,sp:100,mp:100}),effectiveStat,equipmentBonuses:bonuses,
 getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 getCurrentFoe:()=>foe,getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},monsterAffixEffect:()=>null,
 monsterRuntimeFlag:()=>false,setMonsterRuntimeFlag:()=>{},foeMaxHp:()=>10000,handlePlayerDefeat:()=>{},getSuppressLog:()=>true,pushLog:()=>{}
});
const CombatRules={playerAccuracy:()=>1,hit:()=>true,playerCriticalChance:()=>0,damage:(base,multiplier,variance,critical,defense)=>Math.max(1,Math.floor(base*multiplier*variance*critical-defense)),incomingDamage:()=>1};
const combat=TalesWeaverCombatSystem.create({
 isOfflineBoss:()=>false,offlineBossTick:()=>{},isAutoBattle:()=>true,advanceResources:()=>{},attackInterval:()=>2000,
 getAttackRemainder:()=>0,setAttackRemainder:()=>{},performAction:()=>combat.performSelectedSkill(false),
 getSuppressLog:()=>true,setSuppressLog:()=>{},log:()=>{},state,skillsById:{},getClassSkill:()=>nextSkill,getClassSkillChain:source=>source&&source.id==='test_source'?nextChain:null,
 recordClassSkillUse:skill=>{skillUseCalls++;turn++;},recordClassSkillChainUse:skill=>{if(skill&&skill.type==='chain')chainTriggered++;},advanceClassSkillTurn:()=>{turn++;},getCurrentFoe:()=>foe,effectiveFoeStats:target=>target.stats,
 effectiveStat,equipmentBonuses:bonuses,CombatRules,magicAttackPower:characterSystem.magicAttackPower,attackPower:characterSystem.attackPower,
 monsterAffixEffect:()=>null,triggerMonsterThresholdEffects:()=>{},applyMonsterDefenses:(_foe,damage)=>damage,
 foeMaxHp:()=>10000,tryMonsterSplit:()=>false,currentMonsterRewardGold:()=>0,defeatEnemy:()=>0,handlePlayerDefeat:()=>{},
 getEnemyHp:()=>enemyHp,setEnemyHp:v=>{enemyHp=v;},getCurrentHp:()=>hp,setCurrentHp:v=>{hp=v;},
 getPlayerDefeatedThisAction:()=>false,setPlayerDefeatedThisAction:()=>{},getCurrentMonsterInstance:()=>null,
 monsterRuntimeFlag:()=>false,monsterEffectValue:()=>0,setMonsterRuntimeFlag:()=>{},runEnemyRetaliate:()=>actionOrder.push('enemy-retaliation'),beforeRetaliation:()=>{actionOrder.push('potion-check');if(hp<=20)hp=80;},
 strike:(multiplier,isMagic,intScaling)=>combat.strike(multiplier,isMagic,intScaling),
 playerStatusMagnitude:characterSystem.playerStatusMagnitude,pushLog:()=>{},toast:()=>{},getLastResourceFallbackMessage:()=>'',setLastResourceFallbackMessage:()=>{},
 getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},
 runEnemyBonusAttacks:()=>{},setBattleStatus:()=>{},defense:characterSystem.defense,magicDefense:characterSystem.magicDefense,
 maxHp:characterSystem.maxHp,monsterFlagValue:()=>0,applyPlayerStatus:characterSystem.applyPlayerStatus,safeInt:(v,d)=>Number.isSafeInteger(Number(v))?Number(v):d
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

 // Silence must downgrade an active class skill to a basic attack without spending SP.
 state.playerStatusEffects=[];
 nextSkill={id:'silence_test_skill',type:'active',name:'沉默測試技能',resourceType:'SP',resourceCost:10,effectivePower:2,powerMultiplier:2,intScaling:0,hitCount:1,effectType:'damage',effectValue:0};
 nextChain=null;sp=100;enemyHp=10000;skillUseCalls=0;actionOrder.length=0;
 characterSystem.applyPlayerStatus('silence',5000,.5);
 const silenceDamage=actionDamage();
 assert.ok(silenceDamage>0,'silence must still allow a basic attack');
 assert.equal(skillUseCalls,0,'silence must prevent active class skill execution');
 assert.equal(sp,100,'silence fallback must not consume SP');
 assert.deepEqual(actionOrder,['potion-check','enemy-retaliation'],'silence fallback must still allow the enemy response');

 // Freeze must skip the player's attack, advance the class-skill turn, and allow enemy retaliation.
 state.playerStatusEffects=[];
 characterSystem.applyPlayerStatus('freeze',5000,.5);
 const freezeEnemyHp=enemyHp,freezeTurn=turn;
 actionOrder.length=0;skillUseCalls=0;
 combat.performSelectedSkill(false);
 assert.equal(enemyHp,freezeEnemyHp,'freeze must prevent player damage for the action');
 assert.equal(skillUseCalls,0,'freeze must prevent active class skill execution');
 assert.equal(turn,freezeTurn+1,'freeze must advance the class-skill turn once');
 assert.deepEqual(actionOrder,['potion-check','enemy-retaliation'],'freeze must not suppress the enemy response');

 // Reapplying the same player status extends duration and keeps the stronger magnitude.
 state.playerStatusEffects=[];
 characterSystem.applyPlayerStatus('freeze',1000,.2);
 characterSystem.applyPlayerStatus('freeze',3000,.4);
 const stackedFreeze=state.playerStatusEffects.find(effect=>effect.type==='freeze');
 assert.equal(stackedFreeze.remainingMs,3000,'same-type status must keep the longer remaining duration');
 assert.equal(stackedFreeze.magnitude,.4,'same-type status must keep the stronger magnitude');
 characterSystem.advancePlayerStatusEffects(3000);
 assert.equal(characterSystem.playerStatusMagnitude('freeze'),0,'expired player status must be removed');

}finally{Math.random=originalRandom;}
console.log('Combat integration tests passed: real CombatSystem strike uses CharacterSystem stats with class passive and character talent bonuses.');
