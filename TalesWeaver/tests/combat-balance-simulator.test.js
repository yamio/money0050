'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),pathLib=require('node:path');
global.window=global;global.document={getElementById:()=>null};
require('../js/data-loader.js');
require('../js/systems/progression-system.js');
require('../js/combat-rules.js');
require('../js/systems/skill-tree-system.js');
require('../js/systems/skill-effect-system.js');
require('../js/systems/class-skill-system.js');
require('../js/systems/equipment-system.js');
require('../js/systems/monster-affix-system.js');
require('../js/systems/equipment-affix-effect-system.js');
require('../js/systems/equipment-affix-target-status-system.js');
const root=pathLib.resolve(__dirname,'..'),read=name=>fs.readFileSync(pathLib.join(root,'database',name),'utf8'),csv=TalesWeaverData.parseCSV;
const rows=name=>csv(read(name));
const classes=rows('class_mastery.csv'),nodes=rows('skill_tree.csv'),talents=rows('character_talents.csv');
const mastery=rows('class_mastery_progression.csv'),talentProgression=rows('character_talent_progression.csv');
const characterRows=rows('characters.csv'),characters=[...new Map(characterRows.map(r=>[r.character_id,r])).values()];
const tree=TalesWeaverSkillTreeSystem.create({classes,nodes,talents,masteryProgression:mastery,talentProgression,characterIds:characters.map(r=>r.character_id)});
const skillEffects=rows('skill_effects.csv'),skillEffectSystem=TalesWeaverSkillEffectSystem.create({effects:skillEffects,skillTreeSystem:tree});
const classSkills=rows('class_skills.csv'),classSkillSystem=TalesWeaverClassSkillSystem.create({skills:classSkills,skillTreeSystem:tree});
const equipmentRows=rows('equipment.csv'),qualities=rows('equipment_quality.csv'),equipmentAffixes=rows('equipment_affixes.csv'),equipmentPools=rows('equipment_affix_pools.csv');
const equipmentSystem=TalesWeaverEquipmentSystem.create({qualities,affixes:equipmentAffixes,pools:equipmentPools,upgrades:rows('upgrade_rates.csv'),protection:rows('upgrade_protection.csv'),durability:rows('durability.csv')});
const monsterRows=rows('monsters.csv'),monsterById=Object.fromEntries(monsterRows.map(r=>[r.monster_id,r]));
const maps=rows('maps.csv'),monsterAffixes=rows('monster_affixes.csv'),monsterEffects=rows('monster_affix_effects.csv'),monsterRules=rows('monster_affix_rules.csv'),monsterCompatibility=rows('monster_affix_compatibility.csv');
const monsterGenerator=TalesWeaverMonsterAffixSystem.create({affixes:monsterAffixes,effects:monsterEffects,rules:monsterRules,compatibility:monsterCompatibility});
const affixEffectRows=rows('monster_affix_effects.csv'),equipmentEffectSystem=TalesWeaverEquipmentAffixEffectSystem;
const CombatRules=TalesWeaverCombatRules;
const TARGET_LEVELS=[96,110,129,144,159,174,189,200];
const GEAR_SETS=[{quality:'rare',upgrade:5},{quality:'epic',upgrade:15},{quality:'mythic',upgrade:30}];
const CLASS_STATS={swordsman:{stab:2,hack:1},guardian:{stab:1,hack:1,def:1},berserker:{stab:2,hack:1},duelist:{stab:2,hack:1},martial_artist:{stab:2,hack:1},scout:{stab:1,hack:1,dex:1},elementalist:{int:3},cleric:{int:2,mr:1}};

function allocationFor(classId,mode){
 const magical=['elementalist','cleric'].includes(classId);
 if(mode==='offense')return magical?{int:3}:{stab:2,hack:1};
 if(mode==='balanced')return magical?{int:2,mr:1}:{stab:1,hack:1,def:1};
 if(mode==='magic_def_mr')return magical?{int:2,mr:1,def:1}:{stab:1,hack:1,def:1};
 if(mode==='magic_def_only')return magical?{int:2,def:1}:{stab:1,hack:1,def:1};
 if(mode==='survival')return magical?{int:1,mr:2}:{stab:1,hack:1,def:2};
 return CLASS_STATS[classId]||{};
}
function seeded(seed){let x=(seed>>>0)||1;return()=>{x=(x+0x6D2B79F5)|0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function num(v,f=0){const n=Number(v);return Number.isFinite(n)?n:f;}
function buildProgress(characterId,classId,branch,characterLevel=200){
 const progress=tree.createProgress(characterId,classId),data=progress.classProgress[classId];
 const selectedNodes=Object.values(tree.nodes).filter(n=>n.classId===classId&&(n.branchId==='core'||n.branchId===branch));
 const ranks={};selectedNodes.forEach(n=>ranks[n.id]=n.type==='ultimate'?1:n.maxRank);
 const spent=selectedNodes.reduce((sum,n)=>sum+ranks[n.id]*n.pointCost,0);
 data.masteryLevel=100;data.masteryExp=0;data.skillPoints=Math.max(0,99-spent);data.nodeRanks=ranks;
 const skillById=Object.fromEntries(classSkills.map(s=>[s.skill_id,s]));
 assert.ok(selectedNodes.some(n=>n.skillId&&n.type==='active'),'Build must unlock active skills for '+classId+'/'+branch);
 const chainNodes=selectedNodes.filter(n=>n.type==='chain');
 const chainSources=chainNodes.map(n=>{let parent=tree.nodes[n.prerequisiteNodeId];while(parent&&!parent.skillId&&parent.prerequisiteNodeId)parent=tree.nodes[parent.prerequisiteNodeId];return parent&&parent.skillId;}).filter(Boolean);
 const activeOrder=selectedNodes.filter(n=>n.skillId&&['active','ultimate'].includes(n.type)).map(n=>n.skillId).sort((a,b)=>num(skillById[b].priority)-num(skillById[a].priority));
 const activeSkills=[...new Set([...chainSources,...activeOrder,...chainNodes.map(n=>n.skillId).filter(Boolean)])];
 const passiveSkills=selectedNodes.filter(n=>n.type==='passive').map(n=>n.id);
 data.builds[0]={buildId:'build_1',name:'模擬配置',activeSkills,activeSkillsConfigured:true,passiveSkills};
 data.activeBuildId='build_1';
 // 角色天賦點依 character_talent_progression.csv 發放，依 Build 分支投資並遵守前置與等級條件。
 const talentProgress=progress.characterTalentProgress,earned=num(talentProgression[Math.max(1,Math.min(200,characterLevel))-1]?.cumulative_points);
 talentProgress.earnedPoints=earned;talentProgress.points=earned;
 const talentNodes=Object.values(tree.talents).filter(t=>t.characterId===characterId&&t.branchId===branch).sort((a,b)=>a.sortOrder-b.sortOrder);
 for(const talent of talentNodes){
  if(characterLevel<talent.requiredCharacterLevel)continue;
  if(talent.prerequisiteTalentId&&num(talentProgress.nodeRanks[talent.prerequisiteTalentId])<talent.prerequisiteRank)continue;
  const rank=Math.min(talent.maxRank,Math.floor(talentProgress.points/talent.pointCost));
  if(rank>0){talentProgress.nodeRanks[talent.id]=rank;talentProgress.points-=rank*talent.pointCost;}
 }
 return progress;
}
const gearCache=new Map();
const chainProbe=buildProgress('boris','swordsman','a',200);
const chainProbeNode=Object.values(tree.nodes).find(n=>n.classId==='swordsman'&&n.branchId==='a'&&n.type==='chain');
let chainTrigger=chainProbeNode&&tree.nodes[chainProbeNode.prerequisiteNodeId];
while(chainTrigger&&!chainTrigger.skillId&&chainTrigger.prerequisiteNodeId)chainTrigger=tree.nodes[chainTrigger.prerequisiteNodeId];
assert.ok(chainProbeNode&&chainTrigger&&chainTrigger.skillId,'simulator Build must resolve a chain prerequisite skill');
assert.ok(classSkillSystem.selectChain(chainProbe,chainTrigger.skillId,{},0),'simulator Build must make its chain skill selectable after the prerequisite');
function gearFor(level,gearSet,random,stats){
 const statKey=['stab','hack','int','def','agi','dex','mr'].map(k=>Math.floor(num(stats[k]))).join(',');
 const cacheKey=level+'|'+gearSet.quality+'|'+gearSet.upgrade+'|'+statKey;if(gearCache.has(cacheKey))return gearCache.get(cacheKey);
 const gearRandom=seeded(level*100000+gearSet.upgrade*100+gearSet.quality.length),totals={},equippedAffixes=[];
 const quality=qualities.find(q=>q.quality_id===gearSet.quality);
 const slots=['weapon','head','body','hands','feet','accessory'];
 for(const slot of slots){
  const candidates=equipmentRows.filter(r=>r.slot===slot&&num(r.required_level)<=level&&['stab','hack','int','def','agi','dex','mr'].every(k=>num(r['required_'+k])<=num(stats[k]))).sort((a,b)=>num(b.required_level)-num(a.required_level));
  const definition=candidates[0];if(!definition)continue;
  const slotPools={primary:equipmentPools.filter(p=>p.slot===slot&&p.pool_type==='primary'),general:equipmentPools.filter(p=>p.slot===slot&&p.pool_type==='general')};
  const eligible=pool=>pool.map(row=>equipmentAffixes.find(a=>a.affix_id===row.affix_id)).filter(a=>a&&num(a.min_level,1)<=level&&num(a.max_level,200)>=level);
  const primary=eligible(slotPools.primary),general=eligible(slotPools.general),min=Math.max(0,num(quality.affix_min)),max=Math.max(min,num(quality.affix_max));
  const count=min+Math.floor(gearRandom()*(max-min+1)),useGeneral=general.length>0&&(count>=5||(count===4&&gearRandom()<.35));
  const targetCount=Math.max(0,count-(useGeneral?1:0)),pool=primary.slice(),selected=[],groups=new Set();
  while(selected.length<targetCount&&pool.length){
   const total=pool.reduce((sum,a)=>sum+Math.max(0,num(a.weight,1)),0);
   let roll=gearRandom()*Math.max(1,total),chosen=pool[0];
   for(const a of pool){roll-=Math.max(0,num(a.weight,1));if(roll<0){chosen=a;break;}}
   selected.push(chosen.affix_id);groups.add(chosen.stack_group||chosen.stat);
   for(let i=pool.length-1;i>=0;i--)if((pool[i].stack_group||pool[i].stat)===(chosen.stack_group||chosen.stat))pool.splice(i,1);
  }
  if(useGeneral&&selected.length<count){
   const choices=general.filter(a=>!selected.includes(a.affix_id)&&!groups.has(a.stack_group||a.stat));
   if(choices.length)selected.push(choices[Math.floor(gearRandom()*choices.length)].affix_id);
  }
  const instance=equipmentSystem.createInstance(definition,{quality:gearSet.quality,upgradeLevel:gearSet.upgrade,affixes:selected,durability:100});
  const itemStats=equipmentSystem.calculateStats(definition,instance);
  Object.entries(itemStats).forEach(([k,v])=>totals[k]=(totals[k]||0)+num(v));
  selected.forEach(id=>{const affix=equipmentAffixes.find(a=>a.affix_id===id);if(affix&&affix.effect_type==='proc')equippedAffixes.push(affix);});
 }
 const result={totals,affixes:equippedAffixes};gearCache.set(cacheKey,result);return result;
}
function parseBossAbilities(raw){
 const result={};String(raw||'').split(';').forEach(part=>{const [key,...values]=part.split(':');if(!key)return;result[key]=values.map(Number);});return result;
}
function simulate({classId,character,level,branch,gearSet,target,mapLevel,seed,ignoreIncoming=false,potionStock=99,potionRestore=.6,disableSkills=false,allocationMode='class',initialHp=null,initialMp=null,initialSp=null,initialHpPotions=null,mpPotionStock=potionStock,spPotionStock=potionStock,hpGrowthModel='A',defenseGrowthModel='A',disableChains=false,disableRegeneration=false}){
 const random=seeded(seed),progress=buildProgress(character.character_id,classId,branch,level),skillBonus=skillEffectSystem.getBonuses(progress);
 const stats={stab:num(character.stab),hack:num(character.hack),int:num(character.int),dex:num(character.dex),agi:num(character.agi),mr:num(character.mr),def:num(character.def)};
 const allocation=allocationFor(classId,allocationMode),points=3*(level-1),weights=Object.entries(allocation),weightTotal=weights.reduce((sum,[,v])=>sum+v,0);let assigned=0;weights.forEach(([key,weight],index)=>{const amount=index===weights.length-1?points-assigned:Math.floor(points*weight/weightTotal);stats[key]=(stats[key]||0)+TalesWeaverProgression.effectiveAttributePoints(amount);assigned+=amount;});
 Object.entries(skillBonus).forEach(([k,v])=>{if(k in stats)stats[k]+=num(v);});
 const gear=gearFor(level,gearSet,random,stats);
 Object.entries(gear.totals).forEach(([k,v])=>{if(k in stats)stats[k]+=num(v);});
 const bonus=key=>num(gear.totals[key])+num(skillBonus[key]);
 const levelSteps=Math.max(0,level-1);
 const segmentedGrowth=10*Math.min(levelSteps,39)+11*Math.max(0,Math.min(levelSteps-39,60))+12*Math.max(0,Math.min(levelSteps-99,60))+13*Math.max(0,levelSteps-159);
 const powerGrowth=levelSteps<=39?levelSteps*10:390+1900*Math.pow(Math.max(0,Math.min(1,(levelSteps-39)/160)),1.35);
 const hpLevelGrowth=hpGrowthModel==='B'?segmentedGrowth:hpGrowthModel==='C'?powerGrowth:levelSteps*10;
 const maxHp=num(character.hp)+hpLevelGrowth+stats.def*4+bonus('hp');
 const maxSp=num(character.sp)+stats.int*20+bonus('sp'),maxMp=num(character.mp)+stats.int*10+bonus('mp');
 let playerHp=initialHp===null?maxHp:Math.max(0,Math.min(maxHp,num(initialHp))),sp=initialSp===null?maxSp:Math.max(0,Math.min(maxSp,num(initialSp))),mp=initialMp===null?maxMp:Math.max(0,Math.min(maxMp,num(initialMp))),enemyHp=num(target.hp),enemyMaxHp=enemyHp,turn=0,timeMs=0,bossTurn=0,bleedTurns=0;
  // 各資源庫存可由外層連戰模擬器傳入；一般單場測試仍沿用原有預設值。
 const hpPotionStart=initialHpPotions===null?potionStock:Math.max(0,Math.floor(initialHpPotions));
 let hpPotions=hpPotionStart,mpPotions=mpPotionStock,spPotions=spPotionStock;
 const boss=String(target.monster_type).toUpperCase()==='BOSS',abilities=boss?parseBossAbilities(target.special_abilities):{},runtimeTarget={...target,isBoss:boss};
 let enemyStats={hp:enemyHp,atk:num(target.atk),def:num(target.def),matk:num(target.matk),mdef:num(target.mdef),dex:num(target.dex),agi:num(target.agi),accuracyPct:0,critPct:0,armorPenPct:0,damagePct:0,damageReductionPct:0,evasionPct:0,attackSpeedPct:0};
 let affixIds=[],affixRows=[];
 if(!boss){const generated=monsterGenerator.generate({id:target.monster_id,level:num(target.level),hp:num(target.hp),atk:num(target.atk),def:num(target.def),matk:num(target.matk),mdef:num(target.mdef),dex:num(target.dex),agi:num(target.agi),exp:num(target.exp),goldMin:num(target.gold_min),goldMax:num(target.gold_max),monsterType:target.monster_type},{seed,mapLevel:Math.max(1,num(mapLevel,num(target.level)))});enemyStats={...enemyStats,...generated.stats};enemyHp=enemyMaxHp=enemyStats.hp;affixIds=generated.affixIds;affixRows=affixIds.map(id=>monsterAffixes.find(a=>a.affix_id===id)).filter(Boolean);}
 const effectFor=code=>affixIds.map(id=>affixEffectRows.find(e=>e.affix_id===id&&e.effect_code===code)).find(Boolean)||null;
 const effectValue=code=>num(effectFor(code)&&effectFor(code).effect_value);
 const runtime={firstStrike:false,unyielding:false,split:0,hitCount:0,periodicShield:0,lowShield:0,mirrorShield:0,summons:0,summonTurn:0,worldGuardTurn:0,phaseEternal:false,phaseCataclysm:false,regenCarry:0,attackCarry:0,apocalypseTriggered:false,summonerTriggered:false,hasteRemaining:0,dreadTurn:0};
 const cooldowns={};let playerGuardTurns=0,playerGuardRate=0,enemyStatusDamageMultiplier=1;let receivedPhysicalDamage=0,receivedMagicDamage=0,bossReceivedDamage=0,enemyAttackCalls=0,enemySuccessfulHits=0,physicalHits=0,magicHits=0;
 const targetStatuses=TalesWeaverEquipmentAffixTargetStatusSystem.create();
 const equipmentProcs=equipmentEffectSystem.create({getEquippedAffixes:()=>gear.affixes,random,getCurrentHp:()=>playerHp,setCurrentHp:v=>{playerHp=v;},maxHp:()=>maxHp,getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},maxMp:()=>maxMp,getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},maxSp:()=>maxSp,pushLog:()=>{}});
 const playerStatuses={};
 function applyPlayerStatus(type,duration,magnitude){const old=playerStatuses[type];playerStatuses[type]={remaining:Math.max(old?old.remaining:0,duration),magnitude:Math.max(old?old.magnitude:0,magnitude),carry:old?old.carry:0};}
 function status(type){const x=playerStatuses[type];return x&&x.remaining>0?x.magnitude:0;}
 function attackPower(){return Math.max(1,(6+level*2+(stats.stab+stats.hack)*2+num(character.bonus)+bonus('atk'))*(1-status('weaken_atk')));}
 function magicPower(scaling=4){return(8+level*2+stats.int*scaling+bonus('matk'))*(1-status('weaken_atk'));}
 const defenseGrowthScale=1+Math.max(0,level-1)/199*.25;
 const physicalDefenseScale=['B','D'].includes(defenseGrowthModel)?defenseGrowthScale:1;
 const magicDefenseScale=['C','D'].includes(defenseGrowthModel)?defenseGrowthScale:1;
 function defense(){return Math.max(0,Math.floor((1+Math.floor(stats.def/3))*physicalDefenseScale*(1-status('weaken_def'))));}
 function magicDefense(){return Math.max(0,Math.floor(((1+Math.floor(stats.mr/3))*magicDefenseScale+bonus('mdef'))*(1-status('weaken_def'))));}
 function interval(){const haste=Math.min(.7,(stats.agi+stats.dex*.5)*.015+Math.max(0,bonus('attackSpeedPct')));return Math.max(850,2500*(1-haste)*(1+status('slow')));}
 function finishDamage(raw){
  let damage=Math.max(0,Math.floor(raw));runtime.hitCount++;
  if(effectValue('proc_guard_low_hp')>0&&enemyHp<=enemyMaxHp*.3)damage=Math.max(1,Math.floor(damage*(1-Math.min(.8,effectValue('proc_guard_low_hp')))));
  const periodic=effectValue('proc_shield_periodic');if(periodic>0&&runtime.hitCount%4===0&&runtime.periodicShield<=0)runtime.periodicShield=Math.max(1,Math.floor(enemyMaxHp*Math.min(.8,periodic)));
  const low=effectValue('proc_shield_low_hp');if(low>0&&enemyHp<=enemyMaxHp*.3&&runtime.lowShield<=0)runtime.lowShield=Math.max(1,Math.floor(enemyMaxHp*Math.min(.8,low)));
  const mirror=effectValue('proc_mirror_clone');if(mirror>0&&enemyHp<=enemyMaxHp*.5&&runtime.mirrorShield<=0)runtime.mirrorShield=Math.max(1,Math.floor(enemyMaxHp*Math.min(.8,mirror)));
  let shieldDamage=damage;for(const key of ['lowShield','periodicShield','mirrorShield']){const absorbed=Math.min(runtime[key],shieldDamage);runtime[key]-=absorbed;shieldDamage-=absorbed;}
  const world=effectValue('proc_world_guard');if(world>0&&runtime.hitCount%5===0){const reduced=Math.floor(shieldDamage*Math.min(.85,world+.35));shieldDamage-=reduced;playerHp=Math.max(0,playerHp-Math.floor((damage-shieldDamage)*.5));}
  enemyHp=Math.max(0,enemyHp-shieldDamage);
  const reflect=effectValue('proc_reflect');if(!ignoreIncoming&&reflect>0&&shieldDamage>0)playerHp=Math.max(0,playerHp-Math.floor(shieldDamage*Math.min(.5,reflect)));
  if(enemyHp<=0&&effectValue('proc_survive_lethal')>0&&!runtime.unyielding){runtime.unyielding=true;enemyHp=Math.max(1,Math.floor(enemyMaxHp*Math.min(.5,Math.max(.01,effectValue('proc_survive_lethal')))));}
  if(enemyHp<=0&&effectValue('proc_split_on_death')>0&&runtime.split<2){runtime.split++;enemyHp=Math.max(1,Math.floor(enemyMaxHp*Math.min(.6,Math.max(.15,effectValue('proc_split_on_death')))));}
  return damage;
 }
 function playerAttack(skill){
  const isMagic=skill&&skill.resourceType==='MP',hits=skill?Math.max(1,Math.min(10,skill.hitCount)):1;
  let multiplier=skill?skill.effectivePower:1;
  if(skill&&skill.effectType==='execute'&&enemyHp<=enemyMaxHp*.3)multiplier*=1+Math.min(.75,skill.effectValue);
  const lockedTarget=runtimeTarget,base=isMagic?magicPower(skill.intScaling):attackPower();let total=0;
  for(let i=0;i<hits&&enemyHp>0;i++){
   const accuracy=Math.min(.99,CombatRules.playerAccuracy(stats.dex,level,enemyStats.agi,num(enemyStats.evasionPct))*(1+bonus('accuracyPct')));
   if(!CombatRules.hit(accuracy,random()))continue;
   const critChance=Math.min(.75,CombatRules.playerCriticalChance(stats.dex,stats.agi)+bonus('critPct')),critical=CombatRules.hit(critChance,random());
   let damage=CombatRules.damage(base,multiplier/hits,.9+random()*.2,critical?1.5:1,isMagic?enemyStats.mdef:enemyStats.def);
   if(boss&&abilities.shield&&bossTurn>0&&bossTurn%4===3)damage=Math.max(1,Math.floor(damage*(1-Math.max(0,Math.min(.8,abilities.shield[0])))));
   damage=Math.max(1,Math.floor(damage*(1-Math.max(0,Math.min(.8,num(enemyStats.damageReductionPct))))));
   const proc=equipmentProcs.trigger('on_hit',{foe:lockedTarget,damage,targetHpPct:enemyHp/Math.max(1,enemyMaxHp),isCritical:critical,log:false});
   damage+=Math.max(0,num(proc.bonusDamage));
   if(proc.statusEffects.length)targetStatuses.apply(lockedTarget,proc.statusEffects);
   total+=finishDamage(damage);
   if(!ignoreIncoming&&boss&&abilities.counter&&random()<Math.max(0,Math.min(.75,abilities.counter[0])))playerHp=Math.max(0,playerHp-Math.max(1,Math.floor(damage*(abilities.counter[1]||.15))));
  }
  if(skill&&skill.effectType==='heal_strike')playerHp=Math.min(maxHp,playerHp+Math.max(1,Math.floor(maxHp*skill.effectValue)));
  if(skill&&skill.effectType==='drain_strike'&&total>0)playerHp=Math.min(maxHp,playerHp+Math.max(1,Math.floor(total*skill.effectValue)));
  return total;
 }
 function enemyAttack(){
  enemyAttackCalls++;
  if(boss){enemySuccessfulHits++;physicalHits++;
   bossTurn++;const enrage=abilities.enrage&&enemyHp<=enemyMaxHp*abilities.enrage[0]?(abilities.enrage[1]||1.3):1;
   const heavy=abilities.heavy||[1.65,3],heavyEvery=Math.max(1,Math.floor(heavy[1]||3)),isHeavy=bossTurn%heavyEvery===0;
   if(isHeavy)bleedTurns=Math.max(bleedTurns,Math.floor((abilities.bleed||[3,.025])[0]||3));
   let incoming=Math.max(1,Math.floor(enemyStats.atk*enrage*(isHeavy?(heavy[0]||1.65):1)-defense()));incoming=Math.max(0,Math.floor(incoming*enemyStatusDamageMultiplier));
   if(bleedTurns>0){const bleed=abilities.bleed||[3,.025];incoming+=Math.max(1,Math.floor(maxHp*(bleed[1]||.025)));bleedTurns--;}
   const proc=equipmentProcs.trigger('on_damage_taken',{foe:runtimeTarget,damage:incoming,log:false});incoming=Math.max(0,Math.floor(incoming*(1-num(proc.damageReduction))));if(playerGuardTurns>0){incoming=Math.max(1,Math.floor(incoming*(1-playerGuardRate)));playerGuardTurns--;if(playerGuardTurns<=0)playerGuardRate=0;}
   bossReceivedDamage+=incoming;receivedPhysicalDamage+=incoming;
   playerHp=Math.max(0,playerHp-incoming);
   if(abilities.drain&&enemyHp>0)enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(incoming*Math.max(0,Math.min(.2,abilities.drain[0]))));
  }else{
   const accuracy=CombatRules.enemyAccuracy(enemyStats.dex,stats.agi,enemyStats.accuracyPct);
   if(CombatRules.hit(accuracy,random())){
    enemySuccessfulHits++;if(enemyStats.matk>0)magicHits++;else physicalHits++;
    const armorPen=num(enemyStats.armorPenPct),damageMultiplier=1+Math.max(0,num(enemyStats.damagePct)),critical=CombatRules.hit(CombatRules.enemyCriticalChance(enemyStats.critPct),random());
    let incoming=CombatRules.incomingDamage(enemyStats.matk>0?enemyStats.matk:enemyStats.atk,enemyStats.matk>0?magicDefense():defense(),armorPen,damageMultiplier,critical?1.5:1);incoming=Math.max(0,Math.floor(incoming*enemyStatusDamageMultiplier));
    if(effectValue('proc_first_strike')>0&&!runtime.firstStrike){incoming=Math.max(1,Math.floor(incoming*(1+Math.min(2,effectValue('proc_first_strike')))));runtime.firstStrike=true;}
    if(runtime.phaseCataclysm)incoming=Math.floor(incoming*1.5);
    if(effectValue('proc_execute_player')>0&&playerHp<=maxHp*.3)incoming=Math.floor(incoming*(1+Math.min(.75,effectValue('proc_execute_player'))));
    if(runtime.summons>0){runtime.summonTurn++;if(runtime.summonTurn%3===0)incoming+=Math.max(1,Math.floor(enemyStats.atk*.08*runtime.summons));}
    for(const [code,type,duration,magnitude] of [['proc_poison','poison',5000,.01],['proc_slow','slow',4000,.25],['proc_freeze','freeze',2000,.5],['proc_weaken_atk','weaken_atk',6000,.2],['proc_weaken_def','weaken_def',6000,.2],['proc_silence','silence',3500,.5],['proc_stagger','slow',2000,.35]]){
     const chance=effectValue(code);if(chance>0&&random()<Math.min(.75,chance))applyPlayerStatus(type,duration,magnitude);
    }
    const fire=effectValue('proc_element_fire');if(fire>0&&random()<Math.min(.75,fire))incoming+=Math.max(1,Math.floor(enemyStats.atk*.15));
    const lightning=effectValue('proc_element_lightning');if(lightning>0&&random()<Math.min(.75,lightning))incoming+=Math.max(1,Math.floor(enemyStats.atk*.25));
    const surge=effectValue('proc_element_surge');if(surge>0&&random()<Math.min(.75,surge)){const element=Math.floor(random()*3);if(element===0)incoming+=Math.max(1,Math.floor(enemyStats.atk*.2));else if(element===1)applyPlayerStatus('slow',3500,.2);else incoming+=Math.max(1,Math.floor(enemyStats.atk*.25));}
    const primal=effectValue('proc_primal_elements');if(primal>0&&random()<Math.min(.75,primal)){incoming+=Math.max(1,Math.floor(incoming*Math.min(.75,primal)));const cycle=runtime.dreadTurn++%3;if(cycle===0)applyPlayerStatus('weaken_def',4000,.15);else if(cycle===1)applyPlayerStatus('slow',3500,.2);}
    const damageProc=equipmentProcs.trigger('on_damage_taken',{foe:runtimeTarget,damage:incoming,log:false});incoming=Math.max(0,Math.floor(incoming*(1-num(damageProc.damageReduction))));if(playerGuardTurns>0){incoming=Math.max(1,Math.floor(incoming*(1-playerGuardRate)));playerGuardTurns--;if(playerGuardTurns<=0)playerGuardRate=0;}
    if(enemyStats.matk>0)receivedMagicDamage+=incoming;else receivedPhysicalDamage+=incoming;
    playerHp=Math.max(0,playerHp-incoming);
    const steal=effectValue('proc_lifesteal');if(steal>0&&incoming>0)enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(incoming*Math.min(.5,steal)));
   }
  }
  const lethal=!ignoreIncoming&&playerHp<=0?equipmentProcs.trigger('on_lethal',{foe:runtimeTarget,damage:0,log:false}):null;
  if(lethal&&lethal.revive&&playerHp<=0)playerHp=Math.max(1,Math.floor(lethal.healing||1));
 }
 function advance(ms){
  const seconds=ms/1000;sp=Math.min(maxSp,sp+(3+stats.mr*.2)*seconds);mp=Math.min(maxMp,mp+(1+stats.mr*.1)*seconds);
  for(const [type,x] of Object.entries(playerStatuses)){
   if(x.remaining<=0)continue;const elapsed=Math.min(ms,x.remaining);
   if(type==='poison'){x.carry+=elapsed;const ticks=Math.floor(x.carry/1000);x.carry%=1000;if(ticks>0)playerHp=Math.max(0,playerHp-Math.max(1,Math.floor(maxHp*.01))*ticks);}
   x.remaining-=elapsed;
  }
  Object.keys(playerStatuses).forEach(k=>{if(playerStatuses[k].remaining<=0)delete playerStatuses[k];});
  const regen=disableRegeneration?0:Math.max(runtime.phaseEternal?.02:0,effectValue('proc_regen_per_second'));if(regen>0&&enemyHp>0)enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(enemyMaxHp*regen*seconds));
  if(effectValue('proc_summon_minion')>0&&enemyHp<=enemyMaxHp*.7&&!runtime.summonerTriggered){runtime.summonerTriggered=true;runtime.summons=Math.min(3,runtime.summons+1);}
  if(effectValue('proc_apocalypse_summon')>0&&enemyHp<=enemyMaxHp*.4&&!runtime.apocalypseTriggered){runtime.apocalypseTriggered=true;runtime.summons=Math.min(3,runtime.summons+Math.max(1,Math.floor(effectValue('proc_apocalypse_summon'))));}
  if(effectValue('proc_mirror_clone')>0&&enemyHp<=enemyMaxHp*.5&&runtime.mirrorShield<=0)runtime.mirrorShield=Math.max(1,Math.floor(enemyMaxHp*Math.min(.8,effectValue('proc_mirror_clone'))));
  if(effectValue('proc_phase_cataclysm')>0&&enemyHp<=enemyMaxHp*.5)runtime.phaseCataclysm=true;
  if(effectValue('proc_phase_eternal')>0&&enemyHp<=enemyMaxHp*.5&&!runtime.phaseEternal){runtime.phaseEternal=true;enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(enemyMaxHp*.2));}
  if(effectValue('proc_haste_window')>0&&turn>0&&turn%4===0)runtime.hasteRemaining=2;
  if(runtime.hasteRemaining>0)runtime.hasteRemaining--;
  if(effectValue('proc_dread_aura')>0){runtime.dreadTurn++;if(runtime.dreadTurn%4===0){applyPlayerStatus('weaken_atk',4000,Math.min(.5,effectValue('proc_dread_aura')));applyPlayerStatus('weaken_def',4000,Math.min(.5,effectValue('proc_dread_aura')));}}
 }
 let died=false,killed=false,skillUses=0,chainUses=0,damageDone=0;
 while(turn<400&&timeMs<900000){
  const elapsed=interval();advance(elapsed);timeMs+=elapsed;
  if(status('freeze')<=0){
   const silence=status('silence')>0;
   let skill=(silence||disableSkills)?null:classSkillSystem.select(progress,cooldowns,turn);
   // Cooldowns are maintained separately for each simulated Build.
   if(skill&&((skill.resourceType==='SP'?sp:mp)<skill.resourceCost))skill=null;
   if(skill){if(skill.resourceType==='SP')sp-=skill.resourceCost;else mp-=skill.resourceCost;Object.assign(cooldowns,classSkillSystem.commit(skill,cooldowns,turn));skillUses++;if(skill.effectType==='guard_strike'){playerGuardTurns=Math.max(playerGuardTurns,1);playerGuardRate=Math.max(playerGuardRate,skill.effectValue);}}
   let damage=playerAttack(skill);damageDone+=damage;
   if(!disableChains&&skill&&damage>0&&enemyHp>0){const chain=classSkillSystem.selectChain(progress,skill.id,cooldowns,turn);if(chain&&((chain.resourceType==='SP'?sp:mp)>=chain.resourceCost)){if(chain.resourceType==='SP')sp-=chain.resourceCost;else mp-=chain.resourceCost;Object.assign(cooldowns,classSkillSystem.commit(chain,cooldowns,turn));if(chain.effectType==='guard_strike'){playerGuardTurns=Math.max(playerGuardTurns,1);playerGuardRate=Math.max(playerGuardRate,chain.effectValue);}chainUses++;damageDone+=playerAttack(chain);}}
  }
  if(enemyHp<=0){killed=true;break;}
  if(playerHp>0){
   if(playerHp/maxHp<=.5&&hpPotions>0){playerHp=Math.min(maxHp,playerHp+Math.floor(maxHp*potionRestore));hpPotions--;}
   if(mp/maxMp<=.3&&mpPotions>0){mp=Math.min(maxMp,mp+Math.floor(maxMp*potionRestore));mpPotions--;}
   if(sp/maxSp<=.3&&spPotions>0){sp=Math.min(maxSp,sp+Math.floor(maxSp*potionRestore));spPotions--;}
  }
  const statusTick=targetStatuses.tick(runtimeTarget,enemyMaxHp);enemyStatusDamageMultiplier=num(statusTick.damageMultiplier,1);
  if(statusTick.damage>0)enemyHp=Math.max(0,enemyHp-statusTick.damage);
  if(enemyHp<=0){killed=true;break;}
  if(!ignoreIncoming&&!statusTick.skipTurn)enemyAttack();enemyStatusDamageMultiplier=1;
  if(!ignoreIncoming&&playerHp<=0){died=true;break;}
  if(enemyHp<=0){killed=true;break;}
  turn++;
 }
 return{ttkMs:killed?timeMs:null,elapsedMs:timeMs,enemyHpRemaining:enemyHp,enemyMaxHp,died,killed,turns:turn,skillUses,chainUses,damageDone,receivedPhysicalDamage,receivedMagicDamage,bossReceivedDamage,enemyAttackCalls,enemySuccessfulHits,physicalHits,magicHits,playerDef:stats.def,playerMr:stats.mr,physicalDefense:defense(),magicDefense:magicDefense(),hpPotionsUsed:hpPotionStart-hpPotions,mpPotionsUsed:mpPotionStock-mpPotions,spPotionsUsed:spPotionStock-spPotions,finalHp:playerHp,maxHp,finalMp:mp,maxMp,finalSp:sp,maxSp,hpPotionsRemaining:hpPotions,affixIds:[...affixIds],gearQuality:gearSet.quality,upgrade:gearSet.upgrade,branch};
}
const results=[];
for(let ci=0;ci<classes.length;ci++){
 const cls=classes[ci],character=characters[ci%characters.length];
 for(const level of TARGET_LEVELS){
  const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
  assert.ok(map,'missing benchmark map at level '+level);
  const normalIds=map.monster_ids.split(';'),normal=normalIds.map(id=>monsterById[id]).sort((a,b)=>Math.abs(num(a.level)-level)-Math.abs(num(b.level)-level))[0];
  const boss=monsterById[map.boss_id];assert.ok(normal&&boss,'map must provide normal monster and boss at level '+level);
  for(const gearSet of GEAR_SETS)for(const branch of ['a','b'])for(const target of [normal,boss]){
   const scenario={classId:cls.class_id,character,level,branch,gearSet,target,mapLevel:num(map.min_level),seed:level*1000+ci*100+branch.charCodeAt(0)+target.monster_id.length};
   const survival=simulate(scenario),offense=simulate({...scenario,ignoreIncoming:true});
   assert.ok(survival.turns<=400&&offense.turns<=400,'simulator exceeded turn cap for '+cls.class_id+' Lv.'+level);
   assert.ok(Number.isFinite(survival.damageDone)&&Number.isFinite(offense.damageDone),'simulator must produce finite damage');
   const progress=Math.max(1,offense.enemyMaxHp-offense.enemyHpRemaining),estimatedTtkMs=offense.ttkMs===null?offense.elapsedMs*offense.enemyMaxHp/progress:offense.ttkMs;
   results.push({...offense,estimatedTtkMs,survivalDied:survival.died,survivalTurns:survival.turns,survivalHpPotionsUsed:survival.hpPotionsUsed,survivalMpPotionsUsed:survival.mpPotionsUsed,survivalSpPotionsUsed:survival.spPotionsUsed,classId:cls.class_id,level,targetId:target.monster_id,targetType:String(target.monster_type).toUpperCase()});
  }
 }
}
// 高階首領額外驗證：自由配點採平衡／生存型，避免只用職業預設輸出配點判斷首領難度。
const bossMedian=values=>{const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]||0;};
const bossBuildResults=[];
for(const cls of classes){
 const character=characters[classes.indexOf(cls)%characters.length];
 for(const level of [159,174,189,200]){
  const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
  const target=monsterById[map.boss_id];
  for(const allocationMode of ['balanced','survival'])for(const branch of ['a','b']){
   const result=simulate({classId:cls.class_id,character,level,branch,gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:20261213000+level*10+classes.indexOf(cls)*2+branch.charCodeAt(0),allocationMode});
   bossBuildResults.push({classId:cls.class_id,level,targetId:target.monster_id,allocationMode,branch,died:result.died,turns:result.turns,hpPotions:result.hpPotionsUsed,ttkMs:result.ttkMs});
  }
 }
}
console.log('BOSS BUILD PROFILE SUMMARY: '+JSON.stringify(['balanced','survival'].map(mode=>{const g=bossBuildResults.filter(r=>r.allocationMode===mode);return{mode,n:g.length,deaths:g.filter(r=>r.died).length,medianTurns:bossMedian(g.map(r=>r.turns)),medianHpPotions:bossMedian(g.map(r=>r.hpPotions))};})));
console.log('BOSS BUILD PROFILE BY LEVEL: '+JSON.stringify([159,174,189,200].flatMap(level=>['balanced','survival'].map(mode=>{const g=bossBuildResults.filter(r=>r.level===level&&r.allocationMode===mode);return{level,mode,n:g.length,deaths:g.filter(r=>r.died).length,medianTurns:bossMedian(g.map(r=>r.turns)),medianHpPotions:bossMedian(g.map(r=>r.hpPotions))};}))));
const completed=results.filter(r=>Number.isFinite(r.estimatedTtkMs)),deaths=results.filter(r=>r.survivalDied);
const TTK_TARGETS={普通:{rare:[30000,120000],epic:[20000,90000],mythic:[15000,75000]},BOSS:{rare:[180000,600000],epic:[150000,540000],mythic:[90000,480000]}};
const medianOf=values=>{const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];};
const globalMedians=new Map(),classMedians=new Map();
for(const type of ['普通','BOSS'])for(const quality of ['rare','epic','mythic']){
 const group=completed.filter(r=>r.targetType===type&&r.gearQuality===quality);
 globalMedians.set(type+'|'+quality,medianOf(group.map(r=>r.estimatedTtkMs)));
 for(const cls of classes){
  const classGroup=group.filter(r=>r.classId===cls.class_id);
  classMedians.set(cls.class_id+'|'+type+'|'+quality,medianOf(classGroup.map(r=>r.estimatedTtkMs)));
 }
}
const outliers=completed.filter(r=>{const median=classMedians.get(r.classId+'|'+r.targetType+'|'+r.gearQuality);return r.estimatedTtkMs<median*.25||r.estimatedTtkMs>median*2.5;});
const exactKills=results.filter(r=>r.ttkMs!==null).length;
console.log('Combat balance simulator: '+results.length+' scenarios; '+exactKills+' exact offense kills; '+completed.length+' TTK estimates; '+deaths.length+' survival failures; '+outliers.length+' TTK outliers.');
for(const type of ['普通','BOSS'])for(const quality of ['rare','epic','mythic']){const group=completed.filter(r=>r.targetType===type&&r.gearQuality===quality).map(r=>r.estimatedTtkMs).sort((a,b)=>a-b);if(group.length){const median=group[Math.floor(group.length/2)];console.log('TTK median '+type+' '+quality+': '+(median/1000).toFixed(1)+'s; min '+(group[0]/1000).toFixed(1)+'s; max '+(group[group.length-1]/1000).toFixed(1)+'s; n='+group.length);}}
console.log('TTK sample (seconds): '+JSON.stringify(results.slice(0,12).map(r=>({class:r.classId,level:r.level,target:r.targetType,gear:r.gearQuality+'+'+r.upgrade,branch:r.branch,ttk:Number((r.estimatedTtkMs/1000).toFixed(1)),exact:r.ttkMs!==null,died:r.survivalDied,skills:r.skillUses,chains:r.chainUses}))));
for(const type of ['普通','BOSS'])for(const quality of ['rare','epic','mythic']){const group=results.filter(r=>r.targetType===type&&r.gearQuality===quality);console.log('Survival '+type+' '+quality+': '+group.filter(r=>r.survivalDied).length+'/'+group.length+' deaths; median turns '+group.map(r=>r.survivalTurns).sort((a,b)=>a-b)[Math.floor(group.length/2)]+'; median HP potions '+group.map(r=>r.survivalHpPotionsUsed).sort((a,b)=>a-b)[Math.floor(group.length/2)]);}
console.log('Slowest TTK scenarios: '+JSON.stringify(results.slice().sort((a,b)=>b.estimatedTtkMs-a.estimatedTtkMs).slice(0,12).map(r=>({class:r.classId,level:r.level,target:r.targetId,gear:r.gearQuality+'+'+r.upgrade,branch:r.branch,ttk:Number((r.estimatedTtkMs/1000).toFixed(1)),exact:r.ttkMs!==null,died:r.survivalDied,affixes:r.affixIds}))));
console.log('BOSS DEATHS BY TARGET: '+JSON.stringify([...new Set(results.filter(r=>r.targetType==='BOSS'&&r.survivalDied).map(r=>r.targetId))].map(id=>{const g=results.filter(r=>r.targetId===id&&r.targetType==='BOSS');return{id,level:num(monsterById[id].level),deaths:g.filter(r=>r.survivalDied).length,n:g.length,deathRate:Number((g.filter(r=>r.survivalDied).length/g.length*100).toFixed(1)),medianTtkSec:Number((medianOf(g.map(r=>r.estimatedTtkMs))/1000).toFixed(1))};})));
console.log('BOSS DEATHS BY LEVEL: '+JSON.stringify([...new Set(results.filter(r=>r.targetType==='BOSS'&&r.survivalDied).map(r=>r.level))].sort((a,b)=>a-b).map(level=>{const g=results.filter(r=>r.targetType==='BOSS'&&r.level===level);return{level,deaths:g.filter(r=>r.survivalDied).length,n:g.length};})));
console.log('BOSS DEATHS BY CLASS: '+JSON.stringify(classes.map(cls=>{const g=results.filter(r=>r.targetType==='BOSS'&&r.classId===cls.class_id);return{class:cls.class_id,deaths:g.filter(r=>r.survivalDied).length,n:g.length};})));
console.log('BOSS FAILED CASES: '+JSON.stringify(results.filter(r=>r.targetType==='BOSS'&&r.survivalDied).slice(0,40).map(r=>({level:r.level,target:r.targetId,class:r.classId,gear:r.gearQuality+'+'+r.upgrade,branch:r.branch,turns:r.survivalTurns,hpPotions:r.survivalHpPotionsUsed,mpPotions:r.survivalMpPotionsUsed,spPotions:r.survivalSpPotionsUsed,ttkSec:Number((r.estimatedTtkMs/1000).toFixed(1))}))));
for(const cls of classes){const group=results.filter(r=>r.classId===cls.class_id),slow=group.filter(r=>outliers.includes(r));if(slow.length)console.log('TTK outliers '+cls.class_id+': '+slow.length+'/'+group.length+'; slowest '+(Math.max(...slow.map(r=>r.estimatedTtkMs))/1000).toFixed(1)+'s');}

// 一般地圖純普攻基準：排除首領，技能與連鎖技能完全停用，每張地圖抽樣 100 次。
const regionalResults=[];
for(let mi=0;mi<maps.length;mi++){
 const map=maps[mi],ids=String(map.monster_ids||'').split(';').filter(Boolean),pool=ids.map(id=>monsterById[id]).filter(Boolean);
 assert.ok(pool.length>0,'regional map has no normal-monster pool: '+map.map_id);
 const low=Math.max(1,num(map.min_level,1)),high=Math.max(low,num(map.max_level,low)),level=Math.floor((low+high)/2);
 for(let trial=0;trial<100;trial++){
  const target=pool[trial%pool.length],ci=(mi*100+trial)%classes.length,cls=classes[ci],character=characters[ci%characters.length],branch=trial%2?'a':'b';
  const allocationMode=['offense','balanced','survival'][trial%3];
  const scenario={classId:cls.class_id,character,level,branch,gearSet:{quality:'epic',upgrade:15},target,mapLevel:low,seed:2026121300+mi*10000+trial,disableSkills:false,allocationMode};
  const survival=simulate(scenario),offense=simulate({...scenario,ignoreIncoming:true});
  const progress=Math.max(1,offense.enemyMaxHp-offense.enemyHpRemaining);
  const estimatedTtkMs=offense.ttkMs===null?offense.elapsedMs*offense.enemyMaxHp/progress:offense.ttkMs;
  regionalResults.push({mapId:map.map_id,mapName:map.name||map.map_id,targetId:target.monster_id,classId:cls.class_id,allocationMode,level,trial,ttkMs:estimatedTtkMs,exact:offense.ttkMs!==null,died:survival.died,turns:survival.turns,hpPotions:survival.hpPotionsUsed,skillUses:survival.skillUses,chainUses:survival.chainUses});
 }
}
const pct=(values,p)=>{const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*p))]||0;};
console.log('REGIONAL ACTIVE-SKILL 100x summary: '+JSON.stringify(maps.map(map=>{
 const g=regionalResults.filter(r=>r.mapId===map.map_id),exact=g.filter(r=>r.exact),ttk=exact.map(r=>r.ttkMs),deaths=g.filter(r=>r.died).length;
 return{map:map.map_id,name:map.name||map.map_id,n:g.length,exactKills:exact.length,deaths,deathRate:Number((deaths/g.length*100).toFixed(1)),medianSec:ttk.length?Number((pct(ttk,.5)/1000).toFixed(1)):null,p90Sec:ttk.length?Number((pct(ttk,.9)/1000).toFixed(1)):null,maxExactSec:ttk.length?Number((Math.max(...ttk)/1000).toFixed(1)):null,notKilled:g.filter(r=>!r.exact).length};
})));
console.log('REGIONAL ACTIVE-SKILL total: '+JSON.stringify({encounters:regionalResults.length,deaths:regionalResults.filter(r=>r.died).length,ttkOver15m:regionalResults.filter(r=>r.ttkMs>900000).length,notKilledWithinCap:regionalResults.filter(r=>!r.exact).length,meanSkillUses:Number((regionalResults.reduce((s,r)=>s+r.skillUses,0)/regionalResults.length).toFixed(2)),meanChainUses:Number((regionalResults.reduce((s,r)=>s+r.chainUses,0)/regionalResults.length).toFixed(2))}));
console.log('REGIONAL ACTIVE-SKILL BY BUILD: '+JSON.stringify(['offense','balanced','survival'].map(mode=>{const g=regionalResults.filter(r=>r.allocationMode===mode);return{mode,n:g.length,deaths:g.filter(r=>r.died).length,notKilled:g.filter(r=>!r.exact).length,medianTtkSec:Number((pct(g.map(r=>r.ttkMs),.5)/1000).toFixed(1)),p90TtkSec:Number((pct(g.map(r=>r.ttkMs),.9)/1000).toFixed(1)),meanHpPotions:Number((g.reduce((s,r)=>s+r.hpPotions,0)/g.length).toFixed(1))};})));
console.log('REGIONAL NORMAL-ATTACK slowest: '+JSON.stringify(regionalResults.slice().sort((a,b)=>b.ttkMs-a.ttkMs).slice(0,15).map(r=>({map:r.mapId,target:r.targetId,class:r.classId,build:r.allocationMode,level:r.level,ttkSec:Number((r.ttkMs/1000).toFixed(1)),exact:r.exact,died:r.died}))));



// 連續作戰耐久測試：每 20 等一個級距（Lv.20～200），每個職業、每個級距各 100 次戰鬥嘗試。
 // 每組測試獨立配置 50 瓶紅色藥水；HP/MP/SP 與剩餘藥水在該組 100 次嘗試間延續。
 // 裝備維持 Epic +15、平衡配點；依角色等級選擇對應地圖與魔物。
 // 死亡依遊戲規則回滿 HP、保留藥水與 MP/SP，並重試同一隻重置 HP 的魔物。
 const enduranceLevels=Array.from({length:10},(_,i)=>(i+1)*20);
 const redPotion=rows('items.csv').find(item=>item.item_id==='health_potion');
 assert.ok(redPotion,'continuous test requires the configured red health potion');
 assert.equal(num(redPotion.restore_percent),35,'red health potion must restore 35% of maximum HP');
 const redPotionRestore=num(redPotion.restore_percent)/100;
 const continuousResults=[];
 for(let ci=0;ci<classes.length;ci++){
  const cls=classes[ci],character=characters[ci%characters.length];
  for(const level of enduranceLevels){
   const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level)
    .sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
   assert.ok(map,'continuous endurance test requires a map for Lv.'+level);
   const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
   const boss=monsterById[map.boss_id];
   assert.ok(normalPool.length&&boss,'continuous endurance test requires normal monsters and a boss at Lv.'+level);
   let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,maxStreak=0,currentStreak=0,stalled=false,completedAttempts=0,totalTurns=0;
   for(let attempt=0;attempt<100;attempt++){
    const target=(kills>0&&kills%100===99)?boss:normalPool[(kills+ci+level)%normalPool.length];
    const result=simulate({
     classId:cls.class_id,character,level,branch:kills%2?'a':'b',
     gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),
     seed:202612130000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,
     initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,
     mpPotionStock:0,spPotionStock:0,allocationMode:'balanced'
    });
    completedAttempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;
    hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
    if(result.died){
     deaths++;currentStreak=0;hp=result.maxHp; // 死亡後回滿 HP，紅色藥水不補充；同一隻魔物下次重新挑戰。
    }else if(result.killed){
     kills++;currentStreak++;maxStreak=Math.max(maxStreak,currentStreak);hp=result.finalHp;
    }else{
     stalled=true;hp=result.finalHp;break; // 超過單場模擬上限而未擊殺，停止該組測試。
    }
   }
   continuousResults.push({classId:cls.class_id,level,mapId:map.map_id,attempts:completedAttempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,completedAttempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,hpPotionsRemaining:hpPotions,maxConsecutiveKills:maxStreak,finalHp:Math.round(hp||0),finalMp:Math.round(mp||0),finalSp:Math.round(sp||0),averageTurns:Number((totalTurns/Math.max(1,completedAttempts)).toFixed(2)),stalled});
  }
 }
 console.log('CONTINUOUS LEVEL-BY-LEVEL TEST (Lv.20-200 step 20; 100 attempts per class/level; 50 red potions per group; 35% max HP; HP <= 50%): '+JSON.stringify(continuousResults));
 console.log('CONTINUOUS TEST TOTALS: '+JSON.stringify({classes:classes.length,levels:enduranceLevels,groups:continuousResults.length,attempts:continuousResults.reduce((s,r)=>s+r.attempts,0),kills:continuousResults.reduce((s,r)=>s+r.kills,0),deaths:continuousResults.reduce((s,r)=>s+r.deaths,0),hpPotionsUsed:continuousResults.reduce((s,r)=>s+r.hpPotionsUsed,0),stalledGroups:continuousResults.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
 // HP growth curve comparison: A=current linear; B=segmented acceleration; C=smooth power acceleration.
 // B/C are anchored to the same level-growth values at Lv.40 (390) and Lv.200 (2290).
 const hpCurveResults=[];
 for(const hpGrowthModel of ['A','B','C']){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const level of enduranceLevels){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch:kills%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612140000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
     if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    hpCurveResults.push({model:hpGrowthModel,classId:cls.class_id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,hpPotionsRemaining:hpPotions,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),stalled});
   }
  }
 }
 for(const model of ['A','B','C']){
  const group=hpCurveResults.filter(r=>r.model===model);
  const attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0),kills=group.reduce((sum,r)=>sum+r.kills,0);
  console.log('HP GROWTH MODEL SUMMARY: '+JSON.stringify({model,groups:group.length,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
  console.log('HP GROWTH MODEL BY LEVEL '+model+': '+JSON.stringify(enduranceLevels.map(level=>{const g=group.filter(r=>r.level===level);const a=g.reduce((sum,r)=>sum+r.attempts,0),d=g.reduce((sum,r)=>sum+r.deaths,0);return{level,attempts:a,deaths:d,deathRatePct:Number((d/Math.max(1,a)*100).toFixed(2)),hpPotionsUsed:g.reduce((sum,r)=>sum+r.hpPotionsUsed,0)};})));
 }
 console.log('HP GROWTH CURVE VALUES: '+JSON.stringify([20,40,60,80,100,120,140,160,180,200].map(level=>{const n=level-1;const b=10*Math.min(n,39)+11*Math.max(0,Math.min(n-39,60))+12*Math.max(0,Math.min(n-99,60))+13*Math.max(0,n-159);const c=n<=39?n*10:390+1900*Math.pow(Math.max(0,Math.min(1,(n-39)/160)),1.35);return{level,A:n*10,B:Math.round(b),C:Math.round(c)};})));
 // DEF/MDEF scaling comparison: A=current; B=physical DEF +0-25% by Lv.200;
 // C=MDEF +0-25%; D=both. Equipment MDEF remains a flat bonus.
 // Same seed, target order, branch, gear, HP curve and consumables across models.
 const defenseGrowthResults=[];
 for(const defenseGrowthModel of ['A','B','C','D']){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const level of enduranceLevels){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0,physicalDamage=0,magicDamage=0,bossDamage=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612150000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:'A',defenseGrowthModel});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
     physicalDamage+=result.receivedPhysicalDamage;magicDamage+=result.receivedMagicDamage;bossDamage+=result.bossReceivedDamage;
     if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    defenseGrowthResults.push({model:defenseGrowthModel,classId:cls.class_id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,physicalDamage,magicDamage,bossDamage,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),stalled});
   }
  }
 }
 for(const model of ['A','B','C','D']){
  const group=defenseGrowthResults.filter(r=>r.model===model),attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0);
  console.log('DEFENSE GROWTH MODEL SUMMARY: '+JSON.stringify({model,groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),physicalDamage:group.reduce((sum,r)=>sum+r.physicalDamage,0),magicDamage:group.reduce((sum,r)=>sum+r.magicDamage,0),bossDamage:group.reduce((sum,r)=>sum+r.bossDamage,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
  console.log('DEFENSE GROWTH BY LEVEL '+model+': '+JSON.stringify(enduranceLevels.map(level=>{const g=group.filter(r=>r.level===level),a=g.reduce((sum,r)=>sum+r.attempts,0),d=g.reduce((sum,r)=>sum+r.deaths,0);return{level,attempts:a,deaths:d,deathRatePct:Number((d/Math.max(1,a)*100).toFixed(2)),hpPotionsUsed:g.reduce((sum,r)=>sum+r.hpPotionsUsed,0)};})));
 }
 console.log('DEFENSE GROWTH SCALE: '+JSON.stringify([20,40,60,80,100,120,140,160,180,200].map(level=>({level,physicalAndMagicMultiplier:Number((1+(level-1)/199*.25).toFixed(3))}))));

 // Combined HP + physical DEF growth comparison.
 // AA=current baseline; BA=DEF growth only; AB=HP growth only; BB=both.
 // HP model B is the segmented curve; DEF model B scales physical DEF to +25% at Lv.200.
 const combinedGrowthConfigs=[
  {id:'AA',hpGrowthModel:'A',defenseGrowthModel:'A'},
  {id:'BA',hpGrowthModel:'A',defenseGrowthModel:'B'},
  {id:'AB',hpGrowthModel:'B',defenseGrowthModel:'A'},
  {id:'BB',hpGrowthModel:'B',defenseGrowthModel:'B'}
 ];
 const combinedGrowthResults=[];
 for(const config of combinedGrowthConfigs){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const level of enduranceLevels){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0,physicalDamage=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612160000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:config.hpGrowthModel,defenseGrowthModel:config.defenseGrowthModel});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
     physicalDamage+=result.receivedPhysicalDamage;
     if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    combinedGrowthResults.push({model:config.id,classId:cls.class_id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,physicalDamage,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),stalled});
   }
  }
 }
 for(const config of combinedGrowthConfigs){
  const group=combinedGrowthResults.filter(r=>r.model===config.id),attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0);
  console.log('COMBINED HP DEF GROWTH SUMMARY: '+JSON.stringify({model:config.id,hpGrowthModel:config.hpGrowthModel,defenseGrowthModel:config.defenseGrowthModel,groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),physicalDamage:group.reduce((sum,r)=>sum+r.physicalDamage,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
  console.log('COMBINED HP DEF GROWTH BY LEVEL '+config.id+': '+JSON.stringify(enduranceLevels.map(level=>{const g=group.filter(r=>r.level===level),a=g.reduce((sum,r)=>sum+r.attempts,0),d=g.reduce((sum,r)=>sum+r.deaths,0);return{level,attempts:a,deaths:d,deathRatePct:Number((d/Math.max(1,a)*100).toFixed(2)),hpPotionsUsed:g.reduce((sum,r)=>sum+r.hpPotionsUsed,0)};})));
 }



 // High-level endurance diagnosis: compare potion supply under the merged HP/DEF (BB) curves.
 // Identical seeds, targets, gear and allocation across 0 / 50 / 999 potion inventories.
 const highLevelDiagnostic=[];
 for(const potionProfile of [{id:'none',stock:0},{id:'limited',stock:50},{id:'abundant',stock:999}]){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const level of [160,180,200]){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=potionProfile.stock,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0,totalPhysical=0,totalMagic=0,maxStreak=0,currentStreak=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612170000+ci*1000000+level*1000+attempt,potionStock:potionProfile.stock,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:'B',defenseGrowthModel:'B'});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;totalPhysical+=result.receivedPhysicalDamage;totalMagic+=result.receivedMagicDamage;
     if(result.died){deaths++;currentStreak=0;hp=result.maxHp;}else if(result.killed){kills++;currentStreak++;maxStreak=Math.max(maxStreak,currentStreak);hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    highLevelDiagnostic.push({profile:potionProfile.id,classId:cls.class_id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,hpPotionsRemaining:hpPotions,maxConsecutiveKills:maxStreak,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),physicalDamage:totalPhysical,magicDamage:totalMagic,stalled});
   }
  }
 }
 for(const profile of ['none','limited','abundant']){
  const group=highLevelDiagnostic.filter(r=>r.profile===profile);
  const attempts=group.reduce((s,r)=>s+r.attempts,0),deaths=group.reduce((s,r)=>s+r.deaths,0);
  console.log('HIGH LEVEL ENDURANCE DIAGNOSTIC '+profile+': '+JSON.stringify({groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((s,r)=>s+r.hpPotionsUsed,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
  console.log('HIGH LEVEL ENDURANCE BY CLASS '+profile+': '+JSON.stringify(group));
 }

 // Isolate the marginal effect of high-level MDEF growth on top of the merged HP+physical DEF curves.
 // B = current merged HP+physical DEF; D = same plus level-scaled MDEF.
 const highLevelMdefResults=[];
 for(const defenseGrowthModel of ['B','D']){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const level of [160,180,200]){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0,physicalDamage=0,magicDamage=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612180000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:'B',defenseGrowthModel});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;physicalDamage+=result.receivedPhysicalDamage;magicDamage+=result.receivedMagicDamage;
     if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    highLevelMdefResults.push({model:defenseGrowthModel,classId:cls.class_id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,physicalDamage,magicDamage,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),stalled});
   }
  }
 }
 for(const model of ['B','D']){
  const group=highLevelMdefResults.filter(r=>r.model===model),attempts=group.reduce((s,r)=>s+r.attempts,0),deaths=group.reduce((s,r)=>s+r.deaths,0);
  console.log('HIGH LEVEL MDEF GROWTH SUMMARY '+model+': '+JSON.stringify({groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((s,r)=>s+r.hpPotionsUsed,0),physicalDamage:group.reduce((s,r)=>s+r.physicalDamage,0),magicDamage:group.reduce((s,r)=>s+r.magicDamage,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
  console.log('HIGH LEVEL MDEF BY CLASS '+model+': '+JSON.stringify(group));
 }

// Turn-by-turn pressure diagnosis for Lv.160-200 on the merged HP+DEF baseline.
// 8 classes x 3 levels x 100 sequential encounters; same potion stock, gear, seeds and balanced allocation.
const turnPressureResults=[];
for(let ci=0;ci<classes.length;ci++){
 const cls=classes[ci],character=characters[ci%characters.length];
 for(const level of [160,180,200]){
  const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
  const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
  let hp=null,mp=null,sp=null,hpPotions=50,attempts=0,kills=0,deaths=0,stalled=false;
  let turns=0,outgoing=0,physical=0,magic=0,enemyCalls=0,enemyHits=0,skills=0,chains=0,potions=0;
  for(let attempt=0;attempt<100;attempt++){
   const target=normalPool[(attempt+ci+level)%normalPool.length];
   const result=simulate({classId:cls.class_id,character,level,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612190000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:'B',defenseGrowthModel:'B'});
   attempts++;turns+=result.turns;outgoing+=result.damageDone;physical+=result.receivedPhysicalDamage;magic+=result.receivedMagicDamage;
   enemyCalls+=result.enemyAttackCalls;enemyHits+=result.enemySuccessfulHits;skills+=result.skillUses;chains+=result.chainUses;potions+=result.hpPotionsUsed;
   hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
   if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
  }
  turnPressureResults.push({classId:cls.class_id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),stalled,avgTurnsPerEncounter:Number((turns/Math.max(1,attempts)).toFixed(2)),avgPlayerDamagePerTurn:Number((outgoing/Math.max(1,turns)).toFixed(2)),avgEnemyAttackAttemptsPerTurn:Number((enemyCalls/Math.max(1,turns)).toFixed(3)),avgEnemyHitsPerTurn:Number((enemyHits/Math.max(1,turns)).toFixed(3)),avgIncomingPhysicalPerTurn:Number((physical/Math.max(1,turns)).toFixed(2)),avgIncomingMagicPerTurn:Number((magic/Math.max(1,turns)).toFixed(2)),avgSkillUsesPerEncounter:Number((skills/Math.max(1,attempts)).toFixed(2)),avgChainUsesPerEncounter:Number((chains/Math.max(1,attempts)).toFixed(2)),hpPotionsUsed:potions});
 }
}
console.log('TURN PRESSURE DIAGNOSTIC SUMMARY: '+JSON.stringify({groups:turnPressureResults.length,attempts:turnPressureResults.reduce((s,r)=>s+r.attempts,0),deaths:turnPressureResults.reduce((s,r)=>s+r.deaths,0),stalledGroups:turnPressureResults.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
console.log('TURN PRESSURE DIAGNOSTIC BY CLASS: '+JSON.stringify(turnPressureResults));

// Elementalist chain-skill isolation: identical sequential encounters, seeds and resources;
// only automatic chain-skill execution differs between the control and isolated arms.
const elementalistChainIsolation=[];
const elementalist=classes.find(c=>c.class_id==='elementalist');
assert.ok(elementalist,'elementalist class must exist for chain isolation');
const elementalistCharacter=characters[classes.indexOf(elementalist)%characters.length];
for(const level of [160,180,200]){
 const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
 const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
 for(const arm of [{id:'chain_on',disableChains:false},{id:'chain_off',disableChains:true}]){
  let hp=null,mp=null,sp=null,hpPotions=50,attempts=0,kills=0,deaths=0,stalled=false;
  let turns=0,outgoing=0,physical=0,magic=0,enemyCalls=0,enemyHits=0,skills=0,chains=0,potions=0;
  for(let attempt=0;attempt<100;attempt++){
   const target=normalPool[(attempt+classes.indexOf(elementalist)+level)%normalPool.length];
   const result=simulate({classId:'elementalist',character:elementalistCharacter,level,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612200000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:'B',defenseGrowthModel:'B',disableChains:arm.disableChains});
   attempts++;turns+=result.turns;outgoing+=result.damageDone;physical+=result.receivedPhysicalDamage;magic+=result.receivedMagicDamage;enemyCalls+=result.enemyAttackCalls;enemyHits+=result.enemySuccessfulHits;skills+=result.skillUses;chains+=result.chainUses;potions+=result.hpPotionsUsed;
   hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
   if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
  }
  elementalistChainIsolation.push({arm:arm.id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),stalled,avgTurnsPerEncounter:Number((turns/Math.max(1,attempts)).toFixed(2)),avgPlayerDamagePerTurn:Number((outgoing/Math.max(1,turns)).toFixed(2)),avgEnemyAttackAttemptsPerTurn:Number((enemyCalls/Math.max(1,turns)).toFixed(3)),avgEnemyHitsPerTurn:Number((enemyHits/Math.max(1,turns)).toFixed(3)),avgIncomingPhysicalPerTurn:Number((physical/Math.max(1,turns)).toFixed(2)),avgIncomingMagicPerTurn:Number((magic/Math.max(1,turns)).toFixed(2)),avgSkillUsesPerEncounter:Number((skills/Math.max(1,attempts)).toFixed(2)),avgChainUsesPerEncounter:Number((chains/Math.max(1,attempts)).toFixed(2)),hpPotionsUsed:potions});
 }
}
console.log('ELEMENTALIST CHAIN ISOLATION: '+JSON.stringify(elementalistChainIsolation));
 
 // Elementalist defensive-allocation comparison: baseline vs two DEF allocations.
 const elementalistDefenseAllocation=[];
 for(const level of [160,180,200]){
  const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
  const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
  for(const arm of [{id:'baseline_INT2_MR1',allocationMode:'balanced'},{id:'方案A_INT2_MR1_DEF1',allocationMode:'magic_def_mr'},{id:'方案B_INT2_DEF1',allocationMode:'magic_def_only'}]){
   let hp=null,mp=null,sp=null,hpPotions=50,attempts=0,kills=0,deaths=0,stalled=false;let stalledDetail=null;
   let turns=0,outgoing=0,physical=0,magic=0,enemyHits=0,physicalHitCount=0,magicHitCount=0,potions=0,defSum=0,mrSum=0,physicalDefenseSum=0,magicDefenseSum=0;
   for(let attempt=0;attempt<100;attempt++){
    const target=normalPool[(attempt+classes.indexOf(elementalist)+level)%normalPool.length];
    const result=simulate({classId:'elementalist',character:elementalistCharacter,level,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612200000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:arm.allocationMode,hpGrowthModel:'B',defenseGrowthModel:'B'});
    attempts++;turns+=result.turns;outgoing+=result.damageDone;physical+=result.receivedPhysicalDamage;magic+=result.receivedMagicDamage;enemyHits+=result.enemySuccessfulHits;physicalHitCount+=result.physicalHits;magicHitCount+=result.magicHits;potions+=result.hpPotionsUsed;defSum+=result.playerDef;mrSum+=result.playerMr;physicalDefenseSum+=result.physicalDefense;magicDefenseSum+=result.magicDefense;
    hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
    if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;stalledDetail={attempt,targetId:target.monster_id,targetName:target.name,affixIds:result.affixIds,turns:result.turns,elapsedMs:result.elapsedMs,enemyHpRemaining:result.enemyHpRemaining,enemyMaxHp:result.enemyMaxHp,damageDone:result.damageDone,finalHp:result.finalHp,maxHp:result.maxHp,hpPotionsRemaining:result.hpPotionsRemaining,playerDef:result.playerDef,playerMr:result.playerMr,physicalDefense:result.physicalDefense,magicDefense:result.magicDefense};break;}
   }
   elementalistDefenseAllocation.push({arm:arm.id,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),stalled,stalledDetail,avgTurnsPerEncounter:Number((turns/Math.max(1,attempts)).toFixed(2)),avgPlayerDamagePerTurn:Number((outgoing/Math.max(1,turns)).toFixed(2)),avgEnemyHitsPerTurn:Number((enemyHits/Math.max(1,turns)).toFixed(3)),avgIncomingPhysicalPerTurn:Number((physical/Math.max(1,turns)).toFixed(2)),avgIncomingMagicPerTurn:Number((magic/Math.max(1,turns)).toFixed(2)),avgPhysicalDamagePerHit:Number((physical/Math.max(1,physicalHitCount)).toFixed(2)),avgMagicDamagePerHit:Number((magic/Math.max(1,magicHitCount)).toFixed(2)),avgPlayerDef:Number((defSum/Math.max(1,attempts)).toFixed(2)),avgPlayerMr:Number((mrSum/Math.max(1,attempts)).toFixed(2)),avgPhysicalDefense:Number((physicalDefenseSum/Math.max(1,attempts)).toFixed(2)),avgMagicDefense:Number((magicDefenseSum/Math.max(1,attempts)).toFixed(2)),hpPotionsUsed:potions});
  }
 }
 console.log('ELEMENTALIST DEFENSE ALLOCATION: '+JSON.stringify(elementalistDefenseAllocation));
 
 // Isolate the life-regeneration affix on the exact Lv.160 whale encounter sequence.
 // The only change is suppressing per-second monster regeneration; all other affixes remain active.
 const elementalistRegenIsolation=[];
 for(const arm of [{id:'方案A_INT2_MR1_DEF1',allocationMode:'magic_def_mr'},{id:'方案B_INT2_DEF1',allocationMode:'magic_def_only'}]){
  for(const regenOff of [false,true]){
   let hp=null,mp=null,sp=null,hpPotions=50,attempts=0,kills=0,deaths=0,stalled=false;
   let turns=0,outgoing=0,regenDisabled=regenOff;
   for(let attempt=0;attempt<100;attempt++){
    const target=normalPool[(attempt+classes.indexOf(elementalist)+160)%normalPool.length];
    const result=simulate({classId:'elementalist',character:elementalistCharacter,level:160,branch:attempt%2?'a':'b',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612200000+160*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:arm.allocationMode,hpGrowthModel:'B',defenseGrowthModel:'B',disableRegeneration:regenOff});
    attempts++;turns+=result.turns;outgoing+=result.damageDone;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
    if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
   }
   elementalistRegenIsolation.push({arm:arm.id,regeneration:regenOff?'disabled':'enabled',attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),stalled,avgTurnsPerEncounter:Number((turns/Math.max(1,attempts)).toFixed(2)),avgPlayerDamagePerTurn:Number((outgoing/Math.max(1,turns)).toFixed(2))});
  }
 }
 console.log('ELEMENTALIST REGENERATION ISOLATION: '+JSON.stringify(elementalistRegenIsolation));




 assert.equal(continuousResults.length,classes.length*enduranceLevels.length,'continuous test must cover all eight classes at all ten levels');
 assert.ok(continuousResults.every(r=>r.attempts<=100&&r.hpPotionsUsed<=50&&r.hpPotionsRemaining>=0),'each class/level group must conserve its 50-potion inventory');
 assert.ok(continuousResults.every(r=>r.deaths+r.kills<=r.attempts),'continuous test fight accounting must be internally consistent');

 assert.equal(results.length,classes.length*TARGET_LEVELS.length*GEAR_SETS.length*2*2,'all eight classes, sample levels, gear tiers, branches and target types must be simulated');
assert.ok(completed.length===results.length,'all benchmark encounters must produce a finite TTK estimate');
assert.ok(exactKills>=Math.floor(results.length*.9),'at least 90% of encounters must be defeated within the simulation turn cap');
assert.ok(deaths.length<=Math.floor(results.length*.1),'prepared characters with stocked auto-potions must have no more than 10% survival failures');
assert.ok(outliers.length<=Math.floor(results.length*.1),'no more than 10% of encounters may fall outside the target TTK bands');
for(const type of ['普通','BOSS'])for(const quality of ['rare','epic','mythic']){
 const group=completed.filter(r=>r.targetType===type&&r.gearQuality===quality).map(r=>r.estimatedTtkMs);
 const median=medianOf(group),range=TTK_TARGETS[type][quality];
 assert.ok(median>=range[0]&&median<=range[1],type+' '+quality+' median TTK must be within '+range[0]+'–'+range[1]+'ms; actual '+Math.round(median)+'ms');
 for(const cls of classes){
  const classMedian=classMedians.get(cls.class_id+'|'+type+'|'+quality);
  assert.ok(classMedian>=median*.35&&classMedian<=median*2.5,cls.class_id+' '+type+' '+quality+' median must remain within the class balance band');
 }
}
assert.ok(results.some(r=>r.chainUses>0),'at least one simulated Build must exercise its unlocked chain skill');
