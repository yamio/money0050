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
require('../js/systems/status-effect-engine.js');
require('../js/systems/equipment-affix-target-status-system.js');
const root=pathLib.resolve(__dirname,'..'),read=name=>fs.readFileSync(pathLib.join(root,'database',name),'utf8'),csv=TalesWeaverData.parseCSV;
const rows=name=>csv(read(name));
const classes=rows('class_mastery.csv'),nodes=rows('skill_tree.csv'),talents=rows('character_talents.csv');
const mastery=rows('class_mastery_progression.csv'),talentProgression=rows('character_talent_progression.csv');
const characterRows=rows('characters.csv'),characters=[...new Map(characterRows.map(r=>[r.character_id,r])).values()];
const tree=TalesWeaverSkillTreeSystem.create({classes,nodes,talents,masteryProgression:mastery,talentProgression,characterIds:characters.map(r=>r.character_id)});
const skillEffects=rows('skill_effects.csv'),skillEffectSystem=TalesWeaverSkillEffectSystem.create({effects:skillEffects,skillTreeSystem:tree});
const classSkills=rows('class_skills.csv'),classSkillEffects=rows('class_skill_effects.csv'),classSkillSystem=TalesWeaverClassSkillSystem.create({skills:classSkills,effects:classSkillEffects,skillTreeSystem:tree});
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
 const cacheKey=level+'|'+JSON.stringify(gearSet)+'|'+statKey;if(gearCache.has(cacheKey))return gearCache.get(cacheKey);
 const gearSeed=Array.from(JSON.stringify(gearSet)).reduce((sum,ch)=>Math.imul(sum^ch.charCodeAt(0),16777619),2166136261)>>>0;
 const gearRandom=seeded(level*100000+gearSeed),totals={},equippedAffixes=[];
 const slots=['weapon','head','body','hands','feet','accessory'];
 for(const slot of slots){
  if(Array.isArray(gearSet.equippedSlots)&&!gearSet.equippedSlots.includes(slot))continue;
  const slotQuality=gearSet.qualityBySlot?.[slot]||gearSet.quality;
  const slotUpgrade=gearSet.upgradeBySlot?.[slot]??gearSet.upgrade;
  const quality=qualities.find(q=>q.quality_id===slotQuality);if(!quality)continue;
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
  const instance=equipmentSystem.createInstance(definition,{quality:slotQuality,upgradeLevel:slotUpgrade,affixes:selected,durability:100});
  const itemStats=equipmentSystem.calculateStats(definition,instance);
  Object.entries(itemStats).forEach(([k,v])=>totals[k]=(totals[k]||0)+num(v));
  selected.forEach(id=>{const affix=equipmentAffixes.find(a=>a.affix_id===id);if(affix&&affix.effect_type==='proc')equippedAffixes.push(affix);});
 }
 const result={totals,affixes:equippedAffixes};gearCache.set(cacheKey,result);return result;
}
function parseBossAbilities(raw){
 const result={};String(raw||'').split(';').forEach(part=>{const [key,...values]=part.split(':');if(!key)return;result[key]=values.map(Number);});return result;
}
function simulate({classId,character,level,branch,gearSet,target,mapLevel,seed,ignoreIncoming=false,potionStock=99,potionRestore=.6,disableSkills=false,allocationMode='class',initialHp=null,initialMp=null,initialSp=null,initialHpPotions=null,mpPotionStock=potionStock,spPotionStock=potionStock,hpGrowthModel='B',defenseGrowthModel='B',hpStatBonusMultiplier=1,attributePointsPerLevel=TalesWeaverProgression.ATTRIBUTE_POINTS_PER_LEVEL,trace=null,monsterAffixIdsOverride=null,targetHpOverride=null}){
 const random=seeded(seed),progress=buildProgress(character.character_id,classId,branch,level),skillBonus=skillEffectSystem.getBonuses(progress);
 const stats={stab:num(character.stab),hack:num(character.hack),int:num(character.int),dex:num(character.dex),agi:num(character.agi),mr:num(character.mr),def:num(character.def)};
 const allocation=allocationFor(classId,allocationMode),points=attributePointsPerLevel*(level-1),weights=Object.entries(allocation),weightTotal=weights.reduce((sum,[,v])=>sum+v,0);let assigned=0;weights.forEach(([key,weight],index)=>{const amount=index===weights.length-1?points-assigned:Math.floor(points*weight/weightTotal);stats[key]=(stats[key]||0)+TalesWeaverProgression.effectiveAttributePoints(amount);assigned+=amount;});
 Object.entries(skillBonus).forEach(([k,v])=>{if(k in stats)stats[k]+=num(v);});
 const gear=gearFor(level,gearSet,random,stats);
 Object.entries(gear.totals).forEach(([k,v])=>{if(k in stats)stats[k]+=num(v);});
 const bonus=key=>num(gear.totals[key])+num(skillBonus[key]);
 const levelSteps=Math.max(0,level-1);
 const segmentedGrowth=10*Math.min(levelSteps,39)+11*Math.max(0,Math.min(levelSteps-39,60))+12*Math.max(0,Math.min(levelSteps-99,60))+13*Math.max(0,levelSteps-159);
 const powerGrowth=levelSteps<=39?levelSteps*10:390+1900*Math.pow(Math.max(0,Math.min(1,(levelSteps-39)/160)),1.35);
 const hpLevelGrowth=hpGrowthModel==='B'?segmentedGrowth:hpGrowthModel==='C'?powerGrowth:levelSteps*10;
 const maxHp=num(character.hp)+hpLevelGrowth+stats.def*4*hpStatBonusMultiplier+stats.mr*2*hpStatBonusMultiplier+bonus('hp');
 const maxSp=num(character.sp)+stats.int*20+bonus('sp'),maxMp=num(character.mp)+stats.int*10+bonus('mp');
 let playerHp=initialHp===null?maxHp:Math.max(0,Math.min(maxHp,num(initialHp))),sp=initialSp===null?maxSp:Math.max(0,Math.min(maxSp,num(initialSp))),mp=initialMp===null?maxMp:Math.max(0,Math.min(maxMp,num(initialMp))),enemyHp=num(target.hp),enemyMaxHp=enemyHp,turn=0,timeMs=0,bossTurn=0,bleedTurns=0;
  // 各資源庫存可由外層連戰模擬器傳入；一般單場測試仍沿用原有預設值。
 const hpPotionStart=initialHpPotions===null?potionStock:Math.max(0,Math.floor(initialHpPotions));
 let hpPotions=hpPotionStart,mpPotions=mpPotionStock,spPotions=spPotionStock;
 const boss=String(target.monster_type).toUpperCase()==='BOSS',abilities=boss?parseBossAbilities(target.special_abilities):{},runtimeTarget={...target,isBoss:boss};
 let enemyStats={hp:enemyHp,atk:num(target.atk),def:num(target.def),matk:num(target.matk),mdef:num(target.mdef),dex:num(target.dex),agi:num(target.agi),accuracyPct:0,critPct:0,armorPenPct:0,damagePct:0,damageReductionPct:0,evasionPct:0,attackSpeedPct:0};
 let affixIds=[],affixRows=[];
 if(!boss){const generated=monsterGenerator.generate({id:target.monster_id,level:num(target.level),hp:num(target.hp),atk:num(target.atk),def:num(target.def),matk:num(target.matk),mdef:num(target.mdef),dex:num(target.dex),agi:num(target.agi),exp:num(target.exp),goldMin:num(target.gold_min),goldMax:num(target.gold_max),monsterType:target.monster_type},{seed,mapLevel:Math.max(1,num(mapLevel,num(target.level)))});enemyStats={...enemyStats,...generated.stats};if(targetHpOverride!==null)enemyStats.hp=Math.max(1,num(targetHpOverride));enemyHp=enemyMaxHp=enemyStats.hp;affixIds=Array.isArray(monsterAffixIdsOverride)?monsterAffixIdsOverride:generated.affixIds;affixRows=affixIds.map(id=>monsterAffixes.find(a=>a.affix_id===id)).filter(Boolean);}
 const effectFor=code=>affixIds.map(id=>affixEffectRows.find(e=>e.affix_id===id&&e.effect_code===code)).find(Boolean)||null;
 const effectValue=code=>num(effectFor(code)&&effectFor(code).effect_value);
 const runtime={firstStrike:false,unyielding:false,split:0,hitCount:0,periodicShield:0,lowShield:0,mirrorShield:0,summons:0,summonTurn:0,worldGuardTurn:0,phaseEternal:false,phaseCataclysm:false,regenCarry:0,attackCarry:0,apocalypseTriggered:false,summonerTriggered:false,hasteRemaining:0,dreadTurn:0};
 const cooldowns={};let playerGuardTurns=0,playerGuardRate=0,enemyStatusDamageMultiplier=1;let receivedPhysicalDamage=0,receivedMagicDamage=0,bossReceivedDamage=0,counterDamageThisTurn=0,reflectedDamage=0,reflectedDamageThisTurn=0;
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
  const reflect=effectValue('proc_reflect');if(!ignoreIncoming&&reflect>0&&shieldDamage>0&&enemyHp>0){const beforeReflect=playerHp;playerHp=Math.max(0,playerHp-Math.floor(shieldDamage*Math.min(.5,reflect)));reflectedDamageThisTurn+=beforeReflect-playerHp;reflectedDamage+=beforeReflect-playerHp;}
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
   const proc=equipmentProcs.trigger('on_hit',{foe:lockedTarget,damage,targetHpPct:enemyHp/Math.max(1,enemyMaxHp),isCritical:critical,actionIntervalMs:interval(),log:false});
   damage+=Math.max(0,num(proc.bonusDamage));
   if(proc.statusEffects.length)targetStatuses.apply(lockedTarget,proc.statusEffects,interval());
   total+=finishDamage(damage);
   if(!ignoreIncoming&&boss&&abilities.counter&&random()<Math.max(0,Math.min(.75,abilities.counter[0]))){const beforeCounter=playerHp;playerHp=Math.max(0,playerHp-Math.max(1,Math.floor(damage*(abilities.counter[1]||.15))));counterDamageThisTurn+=beforeCounter-playerHp;counterDamage+=beforeCounter-playerHp;}
  }
  if(skill&&skill.effectType==='heal_strike')playerHp=Math.min(maxHp,playerHp+Math.max(1,Math.floor(maxHp*skill.effectValue)));
  if(skill&&skill.effectType==='drain_strike'&&total>0)playerHp=Math.min(maxHp,playerHp+Math.max(1,Math.floor(total*skill.effectValue)));
  return total;
 }
 function enemyAttack(){
  if(boss){
   bossTurn++;const enrage=abilities.enrage&&enemyHp<=enemyMaxHp*abilities.enrage[0]?(abilities.enrage[1]||1.3):1;
   const heavy=abilities.heavy||[1.65,3],heavyEvery=Math.max(1,Math.floor(heavy[1]||3)),isHeavy=bossTurn%heavyEvery===0;
   if(isHeavy&&abilities.bleed)bleedTurns=Math.max(bleedTurns,Math.floor(abilities.bleed[0]||3));
   let incoming=Math.max(1,Math.floor(enemyStats.atk*enrage*(isHeavy?(heavy[0]||1.65):1)-defense()));incoming=Math.max(0,Math.floor(incoming*enemyStatusDamageMultiplier));
   if(abilities.bleed&&bleedTurns>0){incoming+=Math.max(1,Math.floor(maxHp*(abilities.bleed[1]||.025)));bleedTurns--;}
   const proc=equipmentProcs.trigger('on_damage_taken',{foe:runtimeTarget,damage:incoming,log:false});incoming=Math.max(0,Math.floor(incoming*(1-num(proc.damageReduction))));if(playerGuardTurns>0){incoming=Math.max(1,Math.floor(incoming*(1-playerGuardRate)));playerGuardTurns--;if(playerGuardTurns<=0)playerGuardRate=0;}
   bossReceivedDamage+=incoming;receivedPhysicalDamage+=incoming;
   playerHp=Math.max(0,playerHp-incoming);
   if(abilities.drain&&enemyHp>0)enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(incoming*Math.max(0,Math.min(.2,abilities.drain[0]))));
  }else{
   const accuracy=CombatRules.enemyAccuracy(enemyStats.dex,stats.agi,enemyStats.accuracyPct);
   if(CombatRules.hit(accuracy,random())){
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
  const statusAdvance=targetStatuses.advanceTime(runtimeTarget,ms,enemyMaxHp);if(statusAdvance.damage>0)enemyHp=Math.max(0,enemyHp-statusAdvance.damage);
  const seconds=ms/1000;sp=Math.min(maxSp,sp+(3+stats.mr*.2)*seconds);mp=Math.min(maxMp,mp+(1+stats.mr*.1)*seconds);
  for(const [type,x] of Object.entries(playerStatuses)){
   if(x.remaining<=0)continue;const elapsed=Math.min(ms,x.remaining);
   if(type==='poison'){x.carry+=elapsed;const ticks=Math.floor(x.carry/1000);x.carry%=1000;if(ticks>0)playerHp=Math.max(0,playerHp-Math.max(1,Math.floor(maxHp*.01))*ticks);}
   x.remaining-=elapsed;
  }
  Object.keys(playerStatuses).forEach(k=>{if(playerStatuses[k].remaining<=0)delete playerStatuses[k];});
  const regen=Math.max(runtime.phaseEternal?.02:0,effectValue('proc_regen_per_second'));if(regen>0&&enemyHp>0)enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(enemyMaxHp*regen*seconds));
  if(effectValue('proc_summon_minion')>0&&enemyHp<=enemyMaxHp*.7&&!runtime.summonerTriggered){runtime.summonerTriggered=true;runtime.summons=Math.min(3,runtime.summons+1);}
  if(effectValue('proc_apocalypse_summon')>0&&enemyHp<=enemyMaxHp*.4&&!runtime.apocalypseTriggered){runtime.apocalypseTriggered=true;runtime.summons=Math.min(3,runtime.summons+Math.max(1,Math.floor(effectValue('proc_apocalypse_summon'))));}
  if(effectValue('proc_mirror_clone')>0&&enemyHp<=enemyMaxHp*.5&&runtime.mirrorShield<=0)runtime.mirrorShield=Math.max(1,Math.floor(enemyMaxHp*Math.min(.8,effectValue('proc_mirror_clone'))));
  if(effectValue('proc_phase_cataclysm')>0&&enemyHp<=enemyMaxHp*.5)runtime.phaseCataclysm=true;
  if(effectValue('proc_phase_eternal')>0&&enemyHp<=enemyMaxHp*.5&&!runtime.phaseEternal){runtime.phaseEternal=true;enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(enemyMaxHp*.2));}
  if(effectValue('proc_haste_window')>0&&turn>0&&turn%4===0)runtime.hasteRemaining=2;
  if(runtime.hasteRemaining>0)runtime.hasteRemaining--;
  if(effectValue('proc_dread_aura')>0){runtime.dreadTurn++;if(runtime.dreadTurn%4===0){applyPlayerStatus('weaken_atk',4000,Math.min(.5,effectValue('proc_dread_aura')));applyPlayerStatus('weaken_def',4000,Math.min(.5,effectValue('proc_dread_aura')));}}
 }
 let died=false,killed=false,skillUses=0,chainUses=0,damageDone=0,counterDamage=0;
 while(turn<400&&timeMs<900000){
  const hpAtTurnStart=playerHp,hpPotionsAtTurnStart=hpPotions;counterDamageThisTurn=0;reflectedDamageThisTurn=0;
  const elapsed=interval();advance(elapsed);timeMs+=elapsed;
  const hpAfterAdvance=playerHp;
  if(enemyHp<=0){killed=true;break;}
  let usedSkillId=null,usedChainId=null;
  if(status('freeze')<=0){
   const silence=status('silence')>0;
   let skill=(silence||disableSkills)?null:classSkillSystem.select(progress,cooldowns,turn);
   if(skill)usedSkillId=skill.id;
   // Cooldowns are maintained separately for each simulated Build.
   if(skill&&((skill.resourceType==='SP'?sp:mp)<skill.resourceCost))skill=null;
   if(skill){if(skill.resourceType==='SP')sp-=skill.resourceCost;else mp-=skill.resourceCost;Object.assign(cooldowns,classSkillSystem.commit(skill,cooldowns,turn));skillUses++;if(skill.effectType==='guard_strike'){playerGuardTurns=Math.max(playerGuardTurns,1);playerGuardRate=Math.max(playerGuardRate,skill.effectValue);}}
   let damage=playerAttack(skill);damageDone+=damage;
   if(skill&&damage>0&&enemyHp>0){const chain=classSkillSystem.selectChain(progress,skill.id,cooldowns,turn);if(chain&&((chain.resourceType==='SP'?sp:mp)>=chain.resourceCost)){if(chain.resourceType==='SP')sp-=chain.resourceCost;else mp-=chain.resourceCost;Object.assign(cooldowns,classSkillSystem.commit(chain,cooldowns,turn));if(chain.effectType==='guard_strike'){playerGuardTurns=Math.max(playerGuardTurns,1);playerGuardRate=Math.max(playerGuardRate,chain.effectValue);}usedChainId=chain.id;chainUses++;damageDone+=playerAttack(chain);}}
  }
  const hpAfterPlayerAction=playerHp;
  if(enemyHp<=0){killed=true;break;}
  if(playerHp>0){
   if(playerHp/maxHp<=.5&&hpPotions>0){playerHp=Math.min(maxHp,playerHp+Math.floor(maxHp*potionRestore));hpPotions--;}
   if(mp/maxMp<=.3&&mpPotions>0){mp=Math.min(maxMp,mp+Math.floor(maxMp*potionRestore));mpPotions--;}
   if(sp/maxSp<=.3&&spPotions>0){sp=Math.min(maxSp,sp+Math.floor(maxSp*potionRestore));spPotions--;}
  }
  const hpAfterPotion=playerHp,hpBeforeEnemyAttack=playerHp,potionsBeforeEnemyAttack=hpPotions;
  const statusAction=targetStatuses.resolveAction(runtimeTarget);enemyStatusDamageMultiplier=num(statusAction.damageMultiplier,1);
  if(enemyHp<=0){killed=true;break;}
  if(!ignoreIncoming&&!statusAction.skipTurn)enemyAttack();enemyStatusDamageMultiplier=1;
  if(trace)trace.push({turn:turn+1,elapsedMs:timeMs,skill:usedSkillId,chain:usedChainId,playerHpAtStart:Math.round(hpAtTurnStart),playerHpAfterAdvance:Math.round(hpAfterAdvance),playerHpAfterAction:Math.round(hpAfterPlayerAction),playerHpAfterPotion:Math.round(hpAfterPotion),playerHpBeforeEnemy:Math.round(hpBeforeEnemyAttack),incomingDamage:Math.max(0,Math.round(hpBeforeEnemyAttack-playerHp)),bossCounterDamage:Math.round(counterDamageThisTurn),reflectedDamageThisTurn:Math.round(reflectedDamageThisTurn),playerHpAfterEnemy:Math.round(playerHp),enemyHp:Math.round(enemyHp),hpPotionsUsed:hpPotionStart-hpPotions,hpPotionsThisTurn:hpPotionsAtTurnStart-potionsBeforeEnemyAttack,playerStatuses:Object.fromEntries(Object.entries(playerStatuses).map(([type,x])=>[type,{remaining:Math.round(x.remaining),carry:Math.round(x.carry||0)}])),sp:Math.round(sp),mp:Math.round(mp)});
  if(!ignoreIncoming&&playerHp<=0){died=true;break;}
  if(enemyHp<=0){killed=true;break;}
  turn++;
 }
 return{ttkMs:killed?timeMs:null,elapsedMs:timeMs,enemyHpRemaining:enemyHp,enemyMaxHp,died,killed,turns:turn,skillUses,chainUses,damageDone,counterDamage,receivedPhysicalDamage,receivedMagicDamage,bossReceivedDamage,reflectedDamage,enemyAtk:num(enemyStats.atk),physicalDefense:defense(),magicDefense:magicDefense(),hpPotionsUsed:hpPotionStart-hpPotions,mpPotionsUsed:mpPotionStock-mpPotions,spPotionsUsed:spPotionStock-spPotions,finalHp:playerHp,maxHp,hpLevelGrowth,effectiveDef:stats.def,effectiveMr:stats.mr,equipmentHp:bonus('hp'),finalMp:mp,maxMp,finalSp:sp,maxSp,hpPotionsRemaining:hpPotions,affixIds:[...affixIds],gearQuality:gearSet.quality,upgrade:gearSet.upgrade,branch};
}
// Bosses without an explicit bleed ability must not receive the legacy default bleed.
{
 const classIndex=classes.findIndex(x=>x.class_id==='swordsman'),character=characters[classIndex%characters.length];
 const base={monster_id:'phase_boss_without_bleed',monster_type:'BOSS',level:200,hp:1000000000,atk:0,def:0,matk:0,mdef:0,dex:0,agi:0};
 const options={classId:'swordsman',character,level:200,branch:'a',gearSet:{quality:'common',upgrade:0},mapLevel:200,seed:202612150053,disableSkills:true,potionStock:0,mpPotionStock:0,spPotionStock:0};
 const withoutBleed=simulate({...options,target:{...base,special_abilities:'heavy:1.5:3'}});
 const withBleed=simulate({...options,target:{...base,special_abilities:'heavy:1.5:3;bleed:3:0.025'}});
 assert.ok(withoutBleed.receivedPhysicalDamage<withBleed.receivedPhysicalDamage,'Bosses without bleed must take less damage than identical bosses with explicit bleed');
}
// Monster reflect only applies when the target survives the hit, matching CombatSystem.strikeAction.
{
 const classIndex=classes.findIndex(x=>x.class_id==='swordsman'),character=characters[classIndex%characters.length];
 const target={monster_id:'phase7_reflect_parity_target',monster_type:'普通',level:200,hp:1,atk:1,def:0,matk:0,mdef:0,dex:0,agi:0,exp:0,gold_min:0,gold_max:0};
 const result=simulate({classId:'swordsman',character,level:200,branch:'a',gearSet:{quality:'epic',upgrade:15},target,mapLevel:200,seed:202612150052,monsterAffixIdsOverride:['def_reflect'],targetHpOverride:1});
 assert.ok(result.killed,'one-hit test target must be defeated');
 assert.equal(result.reflectedDamage,0,'a monster killed by the hit must not reflect damage');
}
// The default balance model must match current CharacterSystem growth (segmented HP + DEF/MR-derived HP + physical DEF scaling).
{
 const classIndex=classes.findIndex(c=>c.class_id==='guardian'),character=characters[classIndex%characters.length],level=200;
 const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
 const target=monsterById[map.boss_id],scenario={classId:'guardian',character,level,branch:'a',gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612150001};
 const defaultModel=simulate(scenario),runtimeModel=simulate({...scenario,hpGrowthModel:'B',defenseGrowthModel:'B'}),legacyModel=simulate({...scenario,hpGrowthModel:'A',defenseGrowthModel:'A'});
 assert.equal(defaultModel.maxHp,runtimeModel.maxHp,'default simulator HP growth must match segmented CharacterSystem growth');
 assert.equal(defaultModel.maxHp,num(character.hp)+defaultModel.hpLevelGrowth+defaultModel.effectiveDef*4+defaultModel.effectiveMr*2+defaultModel.equipmentHp,'simulator maximum HP must include DEF x4 and MR x2');
 assert.equal(defaultModel.physicalDefense,runtimeModel.physicalDefense,'default simulator physical defense must match Runtime level scaling');
 assert.equal(defaultModel.bossReceivedDamage,runtimeModel.bossReceivedDamage,'default simulator damage intake must match explicit current Runtime growth models');
 assert.ok(defaultModel.maxHp>legacyModel.maxHp,'current segmented HP growth must exceed legacy linear HP at Lv.200');
 assert.ok(defaultModel.physicalDefense>legacyModel.physicalDefense,'current physical DEF growth must exceed legacy no-growth model at Lv.200');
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
   results.push({...offense,estimatedTtkMs,survivalDied:survival.died,survivalTurns:survival.turns,survivalElapsedMs:survival.elapsedMs,survivalFinalHp:survival.finalHp,survivalMaxHp:survival.maxHp,survivalReceivedPhysicalDamage:survival.receivedPhysicalDamage,survivalReceivedMagicDamage:survival.receivedMagicDamage,survivalBossReceivedDamage:survival.bossReceivedDamage,survivalDamageDone:survival.damageDone,survivalSkillUses:survival.skillUses,survivalChainUses:survival.chainUses,survivalHpPotionsUsed:survival.hpPotionsUsed,survivalMpPotionsUsed:survival.mpPotionsUsed,survivalSpPotionsUsed:survival.spPotionsUsed,classId:cls.class_id,level,targetId:target.monster_id,targetType:String(target.monster_type).toUpperCase()});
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
// 普通怪採快速擊殺設計，只限制過長 TTK；Boss 維持各裝備品質的耐久區間。
const TTK_TARGETS={普通:{rare:[0,120000],epic:[0,90000],mythic:[0,75000]},BOSS:{rare:[90000,600000],epic:[60000,540000],mythic:[40000,480000]}};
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
// Re-run the former Berserker A/B counter-death seed under current Runtime growth.
// The prior B death was tied to the legacy A/A HP/DEF model and is not a live regression.
{
 const classIndex=classes.findIndex(c=>c.class_id==='berserker'),character=characters[classIndex%characters.length],level=200;
 const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0],target=monsterById[map.boss_id];
 const seed=level*1000+classIndex*100+'b'.charCodeAt(0)+target.monster_id.length;
 const paired=['a','b'].map(branch=>{const trace=[],result=simulate({classId:'berserker',character,level,branch,gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed,trace});const replayTrace=trace.filter(t=>t.incomingDamage>0||t.bossCounterDamage>0||t.hpPotionsThisTurn>0||t.playerHpAfterEnemy<=result.maxHp*.3).slice(-24);return{branch,seed,died:result.died,turns:result.turns,elapsedMs:result.elapsedMs,maxHp:result.maxHp,finalHp:result.finalHp,bossDamage:result.bossReceivedDamage,damageDone:result.damageDone,skillUses:result.skillUses,chainUses:result.chainUses,hpPotionsUsed:result.hpPotionsUsed,spPotionsUsed:result.spPotionsUsed,trace:replayTrace};});
 assert.equal(paired[0].died,false,'Berserker A same-seed control must survive under current Runtime growth');
 assert.equal(paired[1].died,false,'Berserker B former counter-death seed must survive under current Runtime growth');
 console.log('BERSERKER A/B SAME-SEED CURRENT-RUNTIME REPLAY: '+JSON.stringify(paired));
}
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
// Phase 7 diagnostics: distinguish exact offense kills from linear TTK extrapolations and retain the paired survival-run evidence.
console.log('TTK ESTIMATE QUALITY: '+JSON.stringify({total:results.length,exactKills:results.filter(r=>r.ttkMs!==null).length,extrapolated:results.filter(r=>r.ttkMs===null).length,extrapolationCapMs:900000,turnCap:400}));
console.log('TTK OUTLIER DETAILS: '+JSON.stringify(outliers.map(r=>({classId:r.classId,branch:r.branch,level:r.level,targetId:r.targetId,targetType:r.targetType,gear:r.gearQuality+'+'+r.upgrade,estimatedTtkSec:Number((r.estimatedTtkMs/1000).toFixed(1)),exactKill:r.ttkMs!==null,actualOffenseElapsedSec:Number((r.elapsedMs/1000).toFixed(1)),offenseTurns:r.turns,enemyMaxHp:r.enemyMaxHp,enemyHpRemaining:r.enemyHpRemaining,damageDone:r.damageDone,skillUses:r.skillUses,chainUses:r.chainUses,affixIds:r.affixIds,survival:{died:r.survivalDied,turns:r.survivalTurns,elapsedSec:Number((r.survivalElapsedMs/1000).toFixed(1)),finalHp:r.survivalFinalHp,maxHp:r.survivalMaxHp,physicalDamage:r.survivalReceivedPhysicalDamage,magicDamage:r.survivalReceivedMagicDamage,bossDamage:r.survivalBossReceivedDamage,damageDone:r.survivalDamageDone,skillUses:r.survivalSkillUses,chainUses:r.survivalChainUses,hpPotions:r.survivalHpPotionsUsed,mpPotions:r.survivalMpPotionsUsed,spPotions:r.survivalSpPotionsUsed}}))));
console.log('SURVIVAL FAILURE DETAILS: '+JSON.stringify(results.filter(r=>r.survivalDied).map(r=>({classId:r.classId,branch:r.branch,level:r.level,targetId:r.targetId,gear:r.gearQuality+'+'+r.upgrade,turns:r.survivalTurns,elapsedSec:Number((r.survivalElapsedMs/1000).toFixed(1)),finalHp:r.survivalFinalHp,maxHp:r.survivalMaxHp,physicalDamage:r.survivalReceivedPhysicalDamage,magicDamage:r.survivalReceivedMagicDamage,bossDamage:r.survivalBossReceivedDamage,damageDone:r.survivalDamageDone,skillUses:r.survivalSkillUses,chainUses:r.survivalChainUses,hpPotions:r.survivalHpPotionsUsed,mpPotions:r.survivalMpPotionsUsed,spPotions:r.survivalSpPotionsUsed}))));

// 全地圖未滿裝校準：現行 3 點自由配點、現行 HP/DEF 成長、A/B 鎖定；不假設滿裝或自動藥水。
const mapBalanceGearFor=level=>level<20
 ?{equippedSlots:['weapon','body','accessory'],qualityBySlot:{weapon:'common',body:'common',accessory:'common'},upgradeBySlot:{weapon:0,body:0,accessory:0}}
 :{equippedSlots:['weapon','body','feet','accessory'],qualityBySlot:{weapon:'rare',body:'uncommon',feet:'common',accessory:'common'},upgradeBySlot:{weapon:level>=60?3:0,body:level>=60?3:0,feet:0,accessory:0}};
const mapBalanceResults=[];
const mapBasicAttackResults=[];
for(let mi=0;mi<maps.length;mi++){
 const map=maps[mi],ids=String(map.monster_ids||'').split(';').filter(Boolean),pool=ids.map(id=>monsterById[id]).filter(Boolean);
 assert.ok(pool.length===ids.length&&pool.length>0,'map balance matrix requires every listed monster: '+map.map_id);
 const bossTarget=map.boss_id?monsterById[map.boss_id]:null;
 if(map.boss_id)assert.ok(bossTarget,'map balance matrix requires configured regional boss: '+map.map_id);
 const targets=bossTarget?[...pool,bossTarget]:pool;
 for(const target of targets){
  const isBoss=String(target.monster_type).toUpperCase()==='BOSS';
  const level=isBoss?num(map.max_level):Math.max(num(map.min_level),Math.min(num(map.max_level),num(target.level)));
  const gearSet=mapBalanceGearFor(level);
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const branch of ['a','b']){
    const seed=202612190000+mi*1000000+ci*10000+branch.charCodeAt(0)*100+target.monster_id.length;
    const scenario={classId:cls.class_id,character,level,branch,gearSet,target,mapLevel:num(map.min_level),seed,allocationMode:'balanced',potionStock:10,potionRestore:.35,mpPotionStock:0,spPotionStock:0,hpGrowthModel:'B',defenseGrowthModel:'B',attributePointsPerLevel:3};
    const survival=simulate(scenario),offense=simulate({...scenario,ignoreIncoming:true});
    // 純普攻對照：關閉主動技能與連鎖技能，保留被動屬性／被動效果，裝備與種子完全相同。
    const basicScenario={...scenario,disableSkills:true};
    const basicSurvival=simulate(basicScenario),basicOffense=simulate({...basicScenario,ignoreIncoming:true});
    const basicProgress=Math.max(1,basicOffense.enemyMaxHp-basicOffense.enemyHpRemaining);
    const basicTtkMs=basicOffense.ttkMs===null?basicOffense.elapsedMs*basicOffense.enemyMaxHp/basicProgress:basicOffense.ttkMs;
    mapBasicAttackResults.push({mapId:map.map_id,mapName:map.name,targetId:target.monster_id,targetName:target.name,targetType:isBoss?'BOSS':'普通',playerLevel:level,classId:cls.class_id,branch,exact:basicOffense.ttkMs!==null,ttkMs:basicTtkMs,died:basicSurvival.died,turns:basicSurvival.turns,maxHp:basicSurvival.maxHp,finalHp:basicSurvival.finalHp,physicalDamage:basicSurvival.receivedPhysicalDamage,magicDamage:basicSurvival.receivedMagicDamage,counterDamage:basicSurvival.counterDamage,enemyAtk:basicSurvival.enemyAtk,hpPotionsUsed:basicSurvival.hpPotionsUsed,skillUses:basicSurvival.skillUses,chainUses:basicSurvival.chainUses,damageDone:basicSurvival.damageDone});

    const progress=Math.max(1,offense.enemyMaxHp-offense.enemyHpRemaining);
    const estimatedTtkMs=offense.ttkMs===null?offense.elapsedMs*offense.enemyMaxHp/progress:offense.ttkMs;
    mapBalanceResults.push({mapId:map.map_id,mapName:map.name,targetId:target.monster_id,targetName:target.name,targetType:isBoss?'BOSS':'普通',targetLevel:num(target.level),playerLevel:level,classId:cls.class_id,branch,exact:offense.ttkMs!==null,ttkMs:estimatedTtkMs,died:survival.died,turns:survival.turns,maxHp:survival.maxHp,physicalDamage:survival.receivedPhysicalDamage,magicDamage:survival.receivedMagicDamage,hpPotionsUsed:survival.hpPotionsUsed,affixIds:survival.affixIds,gearProfile:level<20?'3/6 common +0':'4/6 mixed +0/+3'});
   }
  }
 }
}
const mapBalanceMedian=values=>{const sorted=values.slice().sort((a,b)=>a-b);return sorted.length?sorted[Math.floor(sorted.length/2)]:null;};
const mapBalancePct=(values,p)=>{const sorted=values.slice().sort((a,b)=>a-b);return sorted.length?sorted[Math.floor((sorted.length-1)*p)]:null;};
console.log('MAP UNDERGEARED BALANCE MATRIX SUMMARY: '+JSON.stringify(maps.map(map=>{
 const g=mapBalanceResults.filter(r=>r.mapId===map.map_id),normal=g.filter(r=>r.targetType==='普通'),boss=g.filter(r=>r.targetType==='BOSS');
 const summarize=group=>group.length?({n:group.length,exactKills:group.filter(r=>r.exact).length,estimatedMedianSec:Number((mapBalanceMedian(group.map(r=>r.ttkMs))/1000).toFixed(2)),p90Sec:Number((mapBalancePct(group.map(r=>r.ttkMs),.9)/1000).toFixed(2)),deaths:group.filter(r=>r.died).length,deathRatePct:Number((group.filter(r=>r.died).length/group.length*100).toFixed(2)),meanHpPotions:Number((group.reduce((sum,r)=>sum+r.hpPotionsUsed,0)/group.length).toFixed(2)),deathsByBuild:Object.values(group.filter(r=>r.died).reduce((acc,r)=>{const key=r.classId+'-'+r.branch;acc[key]=(acc[key]||0)+1;return acc;},{})).length,deathBuildCounts:Object.entries(group.filter(r=>r.died).reduce((acc,r)=>{const key=r.classId+'-'+r.branch;acc[key]=(acc[key]||0)+1;return acc;},{})).map(([build,count])=>({build,count})),worstBuilds:group.slice().sort((a,b)=>b.ttkMs-a.ttkMs).slice(0,3).map(r=>({classId:r.classId,branch:r.branch,level:r.playerLevel,target:r.targetId,ttkSec:Number((r.ttkMs/1000).toFixed(1)),exact:r.exact,died:r.died}))}):null;
 return{mapId:map.map_id,name:map.name,levelRange:map.min_level+'-'+map.max_level,normal:summarize(normal),boss:summarize(boss)};
})));
console.log('MAP UNDERGEARED PER MONSTER SUMMARY: '+JSON.stringify([...new Set(mapBalanceResults.map(r=>r.targetId))].map(targetId=>{const g=mapBalanceResults.filter(r=>r.targetId===targetId),first=g[0],normal=g.filter(r=>r.targetType==='普通'),boss=g.filter(r=>r.targetType==='BOSS');const summarize=group=>group.length?({n:group.length,exact:group.filter(r=>r.exact).length,medianSec:Number((mapBalanceMedian(group.map(r=>r.ttkMs))/1000).toFixed(1)),p90Sec:Number((mapBalancePct(group.map(r=>r.ttkMs),.9)/1000).toFixed(1)),deaths:group.filter(r=>r.died).length,meanPhysicalDamage:Number((group.reduce((sum,r)=>sum+r.physicalDamage,0)/group.length).toFixed(0)),meanMagicDamage:Number((group.reduce((sum,r)=>sum+r.magicDamage,0)/group.length).toFixed(0)),meanHpPotions:Number((group.reduce((sum,r)=>sum+r.hpPotionsUsed,0)/group.length).toFixed(1))}):null;return{id:targetId,name:first.targetName,map:first.mapName,type:first.targetType,normal:summarize(normal),boss:summarize(boss)};})));
console.log('MAP BASIC ATTACK ONLY SUMMARY: '+JSON.stringify(maps.map(map=>{const g=mapBasicAttackResults.filter(r=>r.mapId===map.map_id),normal=g.filter(r=>r.targetType==='普通'),boss=g.filter(r=>r.targetType==='BOSS');const summarize=group=>group.length?({n:group.length,exact:group.filter(r=>r.exact).length,medianSec:Number((mapBalanceMedian(group.map(r=>r.ttkMs))/1000).toFixed(1)),p90Sec:Number((mapBalancePct(group.map(r=>r.ttkMs),.9)/1000).toFixed(1)),deaths:group.filter(r=>r.died).length}):null;return{id:map.map_id,name:map.name,normal:summarize(normal),boss:summarize(boss)};})));
console.log('MAP BASIC ATTACK ONLY TOTAL: '+JSON.stringify({scenarios:mapBasicAttackResults.length,normal:mapBasicAttackResults.filter(r=>r.targetType==='普通').length,boss:mapBasicAttackResults.filter(r=>r.targetType==='BOSS').length,exact:mapBasicAttackResults.filter(r=>r.exact).length,deaths:mapBasicAttackResults.filter(r=>r.died).length,activeUses:mapBasicAttackResults.reduce((n,r)=>n+r.skillUses,0),chainUses:mapBasicAttackResults.reduce((n,r)=>n+r.chainUses,0)}));
console.log('MAP BASIC ATTACK ONLY PER MONSTER: '+JSON.stringify([...new Set(mapBasicAttackResults.map(r=>r.targetId))].map(id=>{const g=mapBasicAttackResults.filter(r=>r.targetId===id),first=g[0],deaths=g.filter(r=>r.died);return{id,name:first.targetName,map:first.mapName,type:first.targetType,enemyAtk:first.enemyAtk,n:g.length,deaths:deaths.length,deathBuilds:deaths.map(r=>({classId:r.classId,branch:r.branch,level:r.playerLevel,turns:r.turns,maxHp:r.maxHp,finalHp:r.finalHp,physicalDamage:r.physicalDamage,magicDamage:r.magicDamage,counterDamage:r.counterDamage,hpPotionsUsed:r.hpPotionsUsed})),meanPhysicalDamage:Number((g.reduce((n,r)=>n+r.physicalDamage,0)/g.length).toFixed(0)),meanMagicDamage:Number((g.reduce((n,r)=>n+r.magicDamage,0)/g.length).toFixed(0)),meanCounterDamage:Number((g.reduce((n,r)=>n+r.counterDamage,0)/g.length).toFixed(0)),meanHpPotions:Number((g.reduce((n,r)=>n+r.hpPotionsUsed,0)/g.length).toFixed(2))};})));
assert.equal(mapBasicAttackResults.length,mapBalanceResults.length,'basic attack-only matrix must pair every active-skill scenario');
assert.ok(mapBasicAttackResults.every(r=>r.skillUses===0&&r.chainUses===0),'basic attack-only scenarios must never use active or chain skills');
assert.ok(mapBasicAttackResults.every(r=>Number.isFinite(r.ttkMs)),'basic attack-only matrix must produce finite TTK measurements');
console.log('MAP UNDERGEARED BALANCE MATRIX TOTAL: '+JSON.stringify({maps:maps.length,scenarios:mapBalanceResults.length,normal:mapBalanceResults.filter(r=>r.targetType==='普通').length,boss:mapBalanceResults.filter(r=>r.targetType==='BOSS').length,exactKills:mapBalanceResults.filter(r=>r.exact).length,deaths:mapBalanceResults.filter(r=>r.died).length,profiles:[...new Set(mapBalanceResults.map(r=>r.gearProfile))]}));
assert.equal(mapBalanceResults.length,maps.reduce((sum,map)=>sum+(String(map.monster_ids||'').split(';').filter(Boolean).length+(map.boss_id?1:0))*classes.length*2,0),'map balance matrix must cover every normal monster and every configured regional boss for all 16 locked Builds');
assert.ok(mapBalanceResults.every(r=>Number.isFinite(r.ttkMs)&&Number.isFinite(r.maxHp)),'map balance matrix must produce finite combat measurements');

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
  for(const branch of ['a','b']){
  for(const level of enduranceLevels){
   const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level)
    .sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
   assert.ok(map,'continuous endurance test requires a map for Lv.'+level);
   const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
   const boss=monsterById[map.boss_id];
   assert.ok(normalPool.length&&boss,'continuous endurance test requires normal monsters and a boss at Lv.'+level);
   let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,maxStreak=0,currentStreak=0,stalled=false,completedAttempts=0,totalTurns=0,receivedPhysicalDamage=0,receivedMagicDamage=0,reflectedDamage=0,firstPotionDepletionAttempt=null,firstDeath=null;
   for(let attempt=0;attempt<100;attempt++){
    const target=(kills>0&&kills%100===99)?boss:normalPool[(kills+ci+level)%normalPool.length],trace=[];
    const result=simulate({
     classId:cls.class_id,character,level,branch,
     gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),
     seed:202612130000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,
     initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,
     mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',trace
    });
    completedAttempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;
    receivedPhysicalDamage+=result.receivedPhysicalDamage;receivedMagicDamage+=result.receivedMagicDamage;reflectedDamage+=result.reflectedDamage;
    if(firstPotionDepletionAttempt===null&&hpPotions>0&&result.hpPotionsRemaining===0)firstPotionDepletionAttempt=attempt+1;
    hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
    if(result.died&&!firstDeath){
     const last=trace[trace.length-1]||null;
     const cause=last&&last.playerHpAfterAdvance<=0?'status_or_time_advance':last&&last.reflectedDamageThisTurn>0&&last.playerHpAfterAction<=0?'monster_reflect':last&&last.bossCounterDamage>0&&last.playerHpAfterAction<=0?'boss_counter':last&&last.incomingDamage>0&&last.incomingDamage>=last.playerHpBeforeEnemy?'enemy_attack':'unclassified';
     firstDeath={attempt:attempt+1,targetId:target.monster_id,branch,cause,turns:result.turns,maxHp:result.maxHp,finalHp:result.finalHp,physicalDamage:result.receivedPhysicalDamage,magicDamage:result.receivedMagicDamage,hpPotionsUsed:result.hpPotionsUsed,affixIds:result.affixIds,trace:trace.slice(-6)};
    }
    if(result.died){
     deaths++;currentStreak=0;hp=result.maxHp; // 死亡後回滿 HP，紅色藥水不補充；同一隻魔物下次重新挑戰。
    }else if(result.killed){
     kills++;currentStreak++;maxStreak=Math.max(maxStreak,currentStreak);hp=result.finalHp;
    }else{
     stalled=true;hp=result.finalHp;break; // 超過單場模擬上限而未擊殺，停止該組測試。
    }
   }
   continuousResults.push({classId:cls.class_id,branch,level,mapId:map.map_id,attempts:completedAttempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,completedAttempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,hpPotionsRemaining:hpPotions,firstPotionDepletionAttempt,receivedPhysicalDamage,receivedMagicDamage,reflectedDamage,firstDeath,maxConsecutiveKills:maxStreak,finalHp:Math.round(hp||0),finalMp:Math.round(mp||0),finalSp:Math.round(sp||0),averageTurns:Number((totalTurns/Math.max(1,completedAttempts)).toFixed(2)),stalled});
  }
  }
 }
 assert.ok(continuousResults.every(r=>Number.isFinite(r.receivedPhysicalDamage)&&Number.isFinite(r.receivedMagicDamage)),'continuous diagnostics must report finite incoming damage');
 assert.ok(continuousResults.every(r=>(r.deaths===0)===(r.firstDeath===null)),'each group must retain a first-death trace exactly when deaths occur');
 assert.ok(continuousResults.every(r=>r.firstPotionDepletionAttempt===null||(r.firstPotionDepletionAttempt>=1&&r.firstPotionDepletionAttempt<=r.attempts)),'potion depletion attempt must be within the group');
 console.log('CONTINUOUS LEVEL-BY-LEVEL TEST (Lv.20-200 step 20; 100 attempts per class/specialization/level; 16 locked Builds; 50 red potions per group; 35% max HP; HP <= 50%): '+JSON.stringify(continuousResults));
 console.log('CONTINUOUS TEST TOTALS: '+JSON.stringify({classes:classes.length,specializations:2,levels:enduranceLevels,groups:continuousResults.length,attempts:continuousResults.reduce((s,r)=>s+r.attempts,0),kills:continuousResults.reduce((s,r)=>s+r.kills,0),deaths:continuousResults.reduce((s,r)=>s+r.deaths,0),hpPotionsUsed:continuousResults.reduce((s,r)=>s+r.hpPotionsUsed,0),stalledGroups:continuousResults.filter(r=>r.stalled).map(r=>r.classId+' '+r.branch.toUpperCase()+' Lv.'+r.level)}));
 // DEF/MR -> HP coefficient comparison: current DEF*4 + MR*2 versus doubled DEF*8 + MR*4.
 // Paired locked-Build attrition runs use identical class/branch/level/target schedule and per-attempt RNG seeds.
 // Focus on Lv.160/180/200 where the existing endurance matrix shows the strongest attrition.
 const defMrHpBonusResults=[];
 const defMrHpBonusLevels=[160,180,200];
 for(const config of [{id:'current_4_2',multiplier:1},{id:'double_8_4',multiplier:2}]){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const branch of ['a','b']){
    for(const level of defMrHpBonusLevels){
     const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
     assert.ok(map,'DEF/MR HP bonus comparison requires a map for Lv.'+level);
     const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
     assert.ok(normalPool.length,'DEF/MR HP bonus comparison requires normal monsters at Lv.'+level);
     let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,attempts=0,usedPotions=0,stalled=false,totalMaxHp=0;
     for(let attempt=0;attempt<100;attempt++){
      const target=normalPool[(attempt+ci+level)%normalPool.length];
      const result=simulate({
       classId:cls.class_id,character,level,branch,gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),
       seed:202612170000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,
       initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,
       allocationMode:'balanced',hpGrowthModel:'B',defenseGrowthModel:'B',hpStatBonusMultiplier:config.multiplier
      });
      attempts++;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;totalMaxHp+=result.maxHp;
      if(result.died){deaths++;hp=result.maxHp;}
      else if(result.killed){kills++;hp=result.finalHp;}
      else{stalled=true;hp=result.finalHp;break;}
     }
     defMrHpBonusResults.push({model:config.id,classId:cls.class_id,branch,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,hpPotionsRemaining:hpPotions,meanMaxHp:Number((totalMaxHp/Math.max(1,attempts)).toFixed(1)),stalled});
    }
   }
  }
 }
 for(const config of [{id:'current_4_2'},{id:'double_8_4'}]){
  const group=defMrHpBonusResults.filter(r=>r.model===config.id),attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0);
  console.log('DEF MR HP BONUS COMPARISON SUMMARY: '+JSON.stringify({model:config.id,groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),meanMaxHp:Number((group.reduce((sum,r)=>sum+r.meanMaxHp*r.attempts,0)/Math.max(1,attempts)).toFixed(1)),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' '+r.branch.toUpperCase()+' Lv.'+r.level)}));
  console.log('DEF MR HP BONUS BY LEVEL '+config.id+': '+JSON.stringify(defMrHpBonusLevels.map(level=>{const g=group.filter(r=>r.level===level),a=g.reduce((sum,r)=>sum+r.attempts,0),d=g.reduce((sum,r)=>sum+r.deaths,0);return{level,attempts:a,deaths:d,deathRatePct:Number((d/Math.max(1,a)*100).toFixed(2)),hpPotionsUsed:g.reduce((sum,r)=>sum+r.hpPotionsUsed,0)};})));
 }
 assert.equal(defMrHpBonusResults.length,2*classes.length*2*defMrHpBonusLevels.length,'DEF/MR HP bonus comparison must cover both coefficients across all classes, locked specializations and high levels');
 assert.ok(defMrHpBonusResults.every(r=>r.deaths+r.kills<=r.attempts&&r.hpPotionsUsed<=50),'DEF/MR HP bonus comparison must conserve encounters and potion inventory');
 // Free attribute points comparison: current 3 per level versus proposed 5 per level.
 // Compare a realistic partial mixed-upgrade loadout against the old idealized full Epic +15 baseline.
 const freePointResults=[];
 const freePointLevels=[160,180,200];
 const freePointGearProfiles=[
  {id:'partial_mixed_4slots',gearSet:{equippedSlots:['weapon','body','feet','accessory'],qualityBySlot:{weapon:'rare',body:'uncommon',feet:'common',accessory:'common'},upgradeBySlot:{weapon:5,body:3,feet:0,accessory:0}}},
  {id:'full_epic15',gearSet:{quality:'epic',upgrade:15}}
 ];
 for(const gearProfile of freePointGearProfiles){
  for(const config of [{id:'current_3',pointsPerLevel:3},{id:'proposed_5',pointsPerLevel:5}]){
   for(let ci=0;ci<classes.length;ci++){
    const cls=classes[ci],character=characters[ci%characters.length];
    for(const branch of ['a','b']){
     for(const level of freePointLevels){
      const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
      assert.ok(map,'free attribute point comparison requires a map for Lv.'+level);
      const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
      assert.ok(normalPool.length,'free attribute point comparison requires normal monsters at Lv.'+level);
      let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,attempts=0,usedPotions=0,stalled=false,totalMaxHp=0,totalDamage=0,totalPhysicalDamage=0,totalMagicDamage=0,totalElapsedMs=0,totalTurns=0;const attemptDeathFlags=[];
      for(let attempt=0;attempt<100;attempt++){
       const target=normalPool[(attempt+ci+level)%normalPool.length];
       const result=simulate({
        classId:cls.class_id,character,level,branch,gearSet:gearProfile.gearSet,target,mapLevel:num(map.min_level),
        seed:202612180000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,
        initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,
        allocationMode:'balanced',hpGrowthModel:'B',defenseGrowthModel:'B',hpStatBonusMultiplier:1,attributePointsPerLevel:config.pointsPerLevel
       });
       attempts++;attemptDeathFlags.push(Boolean(result.died));usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
       totalMaxHp+=result.maxHp;totalDamage+=result.damageDone;totalPhysicalDamage+=result.receivedPhysicalDamage;totalMagicDamage+=result.receivedMagicDamage;totalElapsedMs+=result.elapsedMs;totalTurns+=result.turns;
       if(result.died){deaths++;hp=result.maxHp;}
       else if(result.killed){kills++;hp=result.finalHp;}
       else{stalled=true;hp=result.finalHp;break;}
      }
      freePointResults.push({gearProfile:gearProfile.id,model:config.id,classId:cls.class_id,branch,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,hpPotionsRemaining:hpPotions,meanMaxHp:Number((totalMaxHp/Math.max(1,attempts)).toFixed(1)),meanDamageDone:Number((totalDamage/Math.max(1,attempts)).toFixed(1)),meanTtkSec:Number((totalElapsedMs/Math.max(1,attempts)/1000).toFixed(2)),meanTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),receivedPhysicalDamage:totalPhysicalDamage,receivedMagicDamage:totalMagicDamage,stalled,attemptDeathFlags});
     }
    }
   }
  }
 }
 const pairedFreePointResults=[];
 for(const gearProfile of freePointGearProfiles){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci];
   for(const branch of ['a','b']){
    for(const level of freePointLevels){
     const current=freePointResults.find(r=>r.gearProfile===gearProfile.id&&r.model==='current_3'&&r.classId===cls.class_id&&r.branch===branch&&r.level===level);
     const proposed=freePointResults.find(r=>r.gearProfile===gearProfile.id&&r.model==='proposed_5'&&r.classId===cls.class_id&&r.branch===branch&&r.level===level);
     const pairedAttempts=Math.min(current.attemptDeathFlags.length,proposed.attemptDeathFlags.length);
     const currentDeaths=current.attemptDeathFlags.slice(0,pairedAttempts).filter(Boolean).length;
     const proposedDeaths=proposed.attemptDeathFlags.slice(0,pairedAttempts).filter(Boolean).length;
     pairedFreePointResults.push({gearProfile:gearProfile.id,classId:cls.class_id,branch,level,pairedAttempts,currentDeaths,proposedDeaths,currentDeathRatePct:Number((currentDeaths/Math.max(1,pairedAttempts)*100).toFixed(2)),proposedDeathRatePct:Number((proposedDeaths/Math.max(1,pairedAttempts)*100).toFixed(2))});
    }
   }
  }
 }
 for(const gearProfile of freePointGearProfiles){
  const paired=pairedFreePointResults.filter(r=>r.gearProfile===gearProfile.id);
  const pairedAttempts=paired.reduce((sum,r)=>sum+r.pairedAttempts,0);
  const currentDeaths=paired.reduce((sum,r)=>sum+r.currentDeaths,0);
  const proposedDeaths=paired.reduce((sum,r)=>sum+r.proposedDeaths,0);
  console.log('FREE ATTRIBUTE POINTS PAIRED SUMMARY '+gearProfile.id+': '+JSON.stringify({groups:paired.length,pairedAttempts,current3Deaths:currentDeaths,current3DeathRatePct:Number((currentDeaths/Math.max(1,pairedAttempts)*100).toFixed(2)),proposed5Deaths:proposedDeaths,proposed5DeathRatePct:Number((proposedDeaths/Math.max(1,pairedAttempts)*100).toFixed(2)),relativeDeathRateReductionPct:Number(((1-proposedDeaths/Math.max(1,currentDeaths))*100).toFixed(2)),unmatchedAttempts:freePointResults.filter(r=>r.gearProfile===gearProfile.id).reduce((sum,r)=>sum+r.attempts,0)-2*pairedAttempts}));
  for(const model of ['current_3','proposed_5']){
   const group=freePointResults.filter(r=>r.gearProfile===gearProfile.id&&r.model===model),attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0);
   console.log('FREE ATTRIBUTE POINTS BY BUILD '+gearProfile.id+' '+model+': '+JSON.stringify(group.map(r=>({classId:r.classId,branch:r.branch,level:r.level,attempts:r.attempts,deaths:r.deaths,deathRatePct:r.deathRatePct,meanMaxHp:r.meanMaxHp,meanDamageDone:r.meanDamageDone,meanTtkSec:r.meanTtkSec,meanTurns:r.meanTurns,hpPotionsUsed:r.hpPotionsUsed,stalled:r.stalled}))));
   console.log('FREE ATTRIBUTE POINTS SUMMARY '+gearProfile.id+' '+model+': '+JSON.stringify({pointsPerLevel:model==='current_3'?3:5,groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),meanMaxHp:Number((group.reduce((sum,r)=>sum+r.meanMaxHp*r.attempts,0)/Math.max(1,attempts)).toFixed(1)),meanDamageDone:Number((group.reduce((sum,r)=>sum+r.meanDamageDone*r.attempts,0)/Math.max(1,attempts)).toFixed(1)),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' '+r.branch.toUpperCase()+' Lv.'+r.level)}));
  }
  console.log('FREE ATTRIBUTE POINTS PAIRED BY LEVEL '+gearProfile.id+': '+JSON.stringify(freePointLevels.map(level=>{const g=paired.filter(r=>r.level===level),a=g.reduce((sum,r)=>sum+r.pairedAttempts,0),d3=g.reduce((sum,r)=>sum+r.currentDeaths,0),d5=g.reduce((sum,r)=>sum+r.proposedDeaths,0);return{level,pairedAttempts:a,current3Deaths:d3,current3DeathRatePct:Number((d3/Math.max(1,a)*100).toFixed(2)),proposed5Deaths:d5,proposed5DeathRatePct:Number((d5/Math.max(1,a)*100).toFixed(2))};})));
 }
 assert.equal(freePointResults.length,freePointGearProfiles.length*2*classes.length*2*freePointLevels.length,'free attribute point comparison must cover both gear profiles and point rates across all classes, locked specializations and high levels');
 assert.ok(freePointResults.every(r=>r.deaths+r.kills<=r.attempts&&r.hpPotionsUsed<=50),'free attribute point comparison must conserve encounters and potion inventory');
 // HP growth curve comparison: B=current segmented growth; A=legacy linear counterfactual; C=smooth power counterfactual.
 // B/C are anchored to the same level-growth values at Lv.40 (390) and Lv.200 (2290).
 const hpCurveResults=[];
 for(const hpGrowthModel of ['A','B','C']){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const branch of ['a','b']){
   for(const level of enduranceLevels){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch,gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612140000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
     if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    hpCurveResults.push({model:hpGrowthModel,classId:cls.class_id,branch,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,hpPotionsRemaining:hpPotions,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),stalled});
    }
   }
  }
 }
 for(const model of ['A','B','C']){
  const group=hpCurveResults.filter(r=>r.model===model);
  const attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0),kills=group.reduce((sum,r)=>sum+r.kills,0);
  console.log('HP GROWTH MODEL SUMMARY: '+JSON.stringify({model,groups:group.length,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' '+r.branch.toUpperCase()+' Lv.'+r.level)}));
  console.log('HP GROWTH MODEL BY LEVEL '+model+': '+JSON.stringify(enduranceLevels.map(level=>{const g=group.filter(r=>r.level===level);const a=g.reduce((sum,r)=>sum+r.attempts,0),d=g.reduce((sum,r)=>sum+r.deaths,0);return{level,attempts:a,deaths:d,deathRatePct:Number((d/Math.max(1,a)*100).toFixed(2)),hpPotionsUsed:g.reduce((sum,r)=>sum+r.hpPotionsUsed,0)};})));
 }
 console.log('HP GROWTH CURVE VALUES: '+JSON.stringify([20,40,60,80,100,120,140,160,180,200].map(level=>{const n=level-1;const b=10*Math.min(n,39)+11*Math.max(0,Math.min(n-39,60))+12*Math.max(0,Math.min(n-99,60))+13*Math.max(0,n-159);const c=n<=39?n*10:390+1900*Math.pow(Math.max(0,Math.min(1,(n-39)/160)),1.35);return{level,A:n*10,B:Math.round(b),C:Math.round(c)};})));
 // DEF/MDEF scaling comparison: B=current physical DEF growth; A=no growth; C/D are MDEF growth counterfactuals.
 // HP uses the current segmented growth curve (B) in every defense comparison.
 // C=MDEF +0-25%; D=both. Equipment MDEF remains a flat bonus.
 // Same seed, target order, branch, gear, HP curve and consumables across models.
 const defenseGrowthResults=[];
 for(const defenseGrowthModel of ['A','B','C','D']){
  for(let ci=0;ci<classes.length;ci++){
   const cls=classes[ci],character=characters[ci%characters.length];
   for(const branch of ['a','b']){
   for(const level of enduranceLevels){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0,physicalDamage=0,magicDamage=0,bossDamage=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch,gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612150000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:'B',defenseGrowthModel});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
     physicalDamage+=result.receivedPhysicalDamage;magicDamage+=result.receivedMagicDamage;bossDamage+=result.bossReceivedDamage;
     if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    defenseGrowthResults.push({model:defenseGrowthModel,classId:cls.class_id,branch,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,physicalDamage,magicDamage,bossDamage,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),stalled});
    }
   }
  }
 }
 for(const model of ['A','B','C','D']){
  const group=defenseGrowthResults.filter(r=>r.model===model),attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0);
  console.log('DEFENSE GROWTH MODEL SUMMARY: '+JSON.stringify({model,groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),physicalDamage:group.reduce((sum,r)=>sum+r.physicalDamage,0),magicDamage:group.reduce((sum,r)=>sum+r.magicDamage,0),bossDamage:group.reduce((sum,r)=>sum+r.bossDamage,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
  console.log('DEFENSE GROWTH BY LEVEL '+model+': '+JSON.stringify(enduranceLevels.map(level=>{const g=group.filter(r=>r.level===level),a=g.reduce((sum,r)=>sum+r.attempts,0),d=g.reduce((sum,r)=>sum+r.deaths,0);return{level,attempts:a,deaths:d,deathRatePct:Number((d/Math.max(1,a)*100).toFixed(2)),hpPotionsUsed:g.reduce((sum,r)=>sum+r.hpPotionsUsed,0)};})));
 }
 console.log('DEFENSE GROWTH SCALE: '+JSON.stringify([20,40,60,80,100,120,140,160,180,200].map(level=>({level,physicalAndMagicMultiplier:Number((1+(level-1)/199*.25).toFixed(3))}))));

 // Combined HP + physical DEF growth counterfactuals.
 // Only BB matches the current runtime; AA is legacy linear/no-DEF-growth, BA/AB isolate each growth change.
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
   for(const branch of ['a','b']){
   for(const level of enduranceLevels){
    const map=maps.filter(m=>m.map_id!=='shattered_rift'&&num(m.min_level)<=level&&num(m.max_level)>=level).sort((a,b)=>num(b.min_level)-num(a.min_level))[0];
    const normalPool=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
    let hp=null,mp=null,sp=null,hpPotions=50,kills=0,deaths=0,usedPotions=0,stalled=false,attempts=0,totalTurns=0,physicalDamage=0;
    for(let attempt=0;attempt<100;attempt++){
     const target=normalPool[(attempt+ci+level)%normalPool.length];
     const result=simulate({classId:cls.class_id,character,level,branch,gearSet:{quality:'epic',upgrade:15},target,mapLevel:num(map.min_level),seed:202612160000+ci*1000000+level*1000+attempt,potionStock:50,potionRestore:redPotionRestore,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',hpGrowthModel:config.hpGrowthModel,defenseGrowthModel:config.defenseGrowthModel});
     attempts++;totalTurns+=result.turns;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;
     physicalDamage+=result.receivedPhysicalDamage;
     if(result.died){deaths++;hp=result.maxHp;}else if(result.killed){kills++;hp=result.finalHp;}else{stalled=true;hp=result.finalHp;break;}
    }
    combinedGrowthResults.push({model:config.id,classId:cls.class_id,branch,level,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:usedPotions,physicalDamage,averageTurns:Number((totalTurns/Math.max(1,attempts)).toFixed(2)),stalled});
   }
   }
  }
 }
 for(const config of combinedGrowthConfigs){
  const group=combinedGrowthResults.filter(r=>r.model===config.id),attempts=group.reduce((sum,r)=>sum+r.attempts,0),deaths=group.reduce((sum,r)=>sum+r.deaths,0);
  console.log('COMBINED HP DEF GROWTH SUMMARY: '+JSON.stringify({model:config.id,hpGrowthModel:config.hpGrowthModel,defenseGrowthModel:config.defenseGrowthModel,groups:group.length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),hpPotionsUsed:group.reduce((sum,r)=>sum+r.hpPotionsUsed,0),physicalDamage:group.reduce((sum,r)=>sum+r.physicalDamage,0),stalledGroups:group.filter(r=>r.stalled).map(r=>r.classId+' Lv.'+r.level)}));
  console.log('COMBINED HP DEF GROWTH BY LEVEL '+config.id+': '+JSON.stringify(enduranceLevels.map(level=>{const g=group.filter(r=>r.level===level),a=g.reduce((sum,r)=>sum+r.attempts,0),d=g.reduce((sum,r)=>sum+r.deaths,0);return{level,attempts:a,deaths:d,deathRatePct:Number((d/Math.max(1,a)*100).toFixed(2)),hpPotionsUsed:g.reduce((sum,r)=>sum+r.hpPotionsUsed,0)};})));
 }



 assert.equal(continuousResults.length,classes.length*2*enduranceLevels.length,'continuous test must cover all 16 locked class/specialization Builds at all ten levels');
 assert.equal(new Set(continuousResults.map(r=>r.classId+'|'+r.branch+'|'+r.level)).size,continuousResults.length,'each continuous endurance group must represent one unique locked Build and level');
 assert.ok(continuousResults.every(r=>r.branch==='a'||r.branch==='b'),'continuous endurance runs must never switch mutually exclusive specializations');
 assert.ok(continuousResults.every(r=>r.attempts<=100&&r.hpPotionsUsed<=50&&r.hpPotionsRemaining>=0),'each locked class/build/level group must conserve its 50-potion inventory');
 assert.ok(continuousResults.every(r=>r.deaths+r.kills<=r.attempts),'continuous test fight accounting must be internally consistent');

 // Phase 7: report and validate all 16 class/specialization Builds independently.
const buildMatrix=[];
for(const cls of classes)for(const branch of ['a','b']){
 const group=results.filter(r=>r.classId===cls.class_id&&r.branch===branch);
 const expectedPerBuild=TARGET_LEVELS.length*GEAR_SETS.length*2;
 assert.equal(group.length,expectedPerBuild,cls.class_id+' '+branch.toUpperCase()+' Build must cover every level, gear tier and target type');
 for(const level of TARGET_LEVELS){
  const levelGroup=group.filter(r=>r.level===level);
  assert.equal(levelGroup.length,GEAR_SETS.length*2,cls.class_id+' '+branch.toUpperCase()+' Build must cover both target types at Lv.'+level);
  assert.equal(levelGroup.filter(r=>r.targetType==='普通').length,GEAR_SETS.length,'normal-monster coverage missing for '+cls.class_id+' '+branch+' Lv.'+level);
  assert.equal(levelGroup.filter(r=>r.targetType==='BOSS').length,GEAR_SETS.length,'Boss coverage missing for '+cls.class_id+' '+branch+' Lv.'+level);
 }
 const summaries=['普通','BOSS'].flatMap(targetType=>GEAR_SETS.map(gear=>{
  const scenarios=group.filter(r=>r.targetType===targetType&&r.gearQuality===gear.quality);
  return{targetType,gear:gear.quality,n:scenarios.length,medianTtkSec:Number((medianOf(scenarios.map(r=>r.estimatedTtkMs))/1000).toFixed(1)),exactKills:scenarios.filter(r=>r.ttkMs!==null).length,survivalFailures:scenarios.filter(r=>r.survivalDied).length};
 }));
 buildMatrix.push({classId:cls.class_id,branch,scenarios:group.length,summaries});
}
// Compare A/B specialization medians side by side; report differences without assuming equal TTK is desirable.
const specializationComparisons=[];
for(const cls of classes)for(const targetType of ['普通','BOSS'])for(const gear of GEAR_SETS){
 const a=results.filter(r=>r.classId===cls.class_id&&r.branch==='a'&&r.targetType===targetType&&r.gearQuality===gear.quality);
 const b=results.filter(r=>r.classId===cls.class_id&&r.branch==='b'&&r.targetType===targetType&&r.gearQuality===gear.quality);
 const medianA=medianOf(a.map(r=>r.estimatedTtkMs)),medianB=medianOf(b.map(r=>r.estimatedTtkMs));
 specializationComparisons.push({classId:cls.class_id,targetType,gear:gear.quality,medianASec:Number((medianA/1000).toFixed(1)),medianBSec:Number((medianB/1000).toFixed(1)),bToARatio:Number((medianB/Math.max(1,medianA)).toFixed(3))});
}
console.log('PHASE 7 A/B SPECIALIZATION COMPARISON: '+JSON.stringify(specializationComparisons));
assert.equal(buildMatrix.length,16,'Phase 7 must validate exactly 16 class/specialization Builds');
assert.ok(buildMatrix.every(build=>build.summaries.length===6&&build.summaries.every(s=>s.n===TARGET_LEVELS.length)),'each Build must report normal/Boss TTK across all three gear tiers');
console.log('PHASE 7 BUILD MATRIX (16 Builds): '+JSON.stringify(buildMatrix));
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
