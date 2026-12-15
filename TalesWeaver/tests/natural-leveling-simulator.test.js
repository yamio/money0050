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
const economyConfig=Object.fromEntries(rows('economy.csv').map(row=>[String(row.parameter||'').trim(),num(row.value)]));
const shopInventory=rows('shop_inventory.csv');
const healthPotionPrice=num(shopInventory.find(row=>row.item_id==='health_potion')?.buy_price,25);
assert.ok(Number.isFinite(economyConfig.battle_fee_rate)&&economyConfig.battle_fee_rate>=0,'economy.csv must define battle_fee_rate');
assert.ok(Number.isFinite(economyConfig.recovery_fee_rate)&&economyConfig.recovery_fee_rate>=0,'economy.csv must define recovery_fee_rate');
assert.ok(healthPotionPrice>0,'shop_inventory.csv must define a health potion price');
TalesWeaverProgression.loadTable(rows('level_progression.csv'));
const classes=rows('class_mastery.csv'),nodes=rows('skill_tree.csv'),talents=rows('character_talents.csv');
const mastery=rows('class_mastery_progression.csv'),talentProgression=rows('character_talent_progression.csv');
const characterRows=rows('characters.csv'),characters=[...new Map(characterRows.map(r=>[r.character_id,r])).values()];
const tree=TalesWeaverSkillTreeSystem.create({classes,nodes,talents,masteryProgression:mastery,talentProgression,characterIds:characters.map(r=>r.character_id)});
const skillEffects=rows('skill_effects.csv'),skillEffectSystem=TalesWeaverSkillEffectSystem.create({effects:skillEffects,skillTreeSystem:tree});
const classSkills=rows('class_skills.csv'),classSkillEffects=rows('class_skill_effects.csv'),classSkillSystem=TalesWeaverClassSkillSystem.create({skills:classSkills,effects:classSkillEffects,skillTreeSystem:tree});
const equipmentRows=rows('equipment.csv'),qualities=rows('equipment_quality.csv'),equipmentAffixes=rows('equipment_affixes.csv'),equipmentPools=rows('equipment_affix_pools.csv'),equipmentDropPools=rows('equipment_drop_pools.csv'),npcsRows=rows('npcs.csv');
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
 if(gearSet.quality==='natural'){
  const totals={},equippedAffixes=[];
  for(const stored of Object.values(gearSet.loadout||{})){
   const instance=typeof stored==='string'?{equipmentId:stored,quality:'common',upgradeLevel:0,durability:100,affixes:[],gems:[]}:stored;
   const definition=equipmentRows.find(row=>row.item_id===instance.equipmentId);if(!definition)continue;
   const itemStats=equipmentSystem.calculateStats(definition,instance);
   Object.entries(itemStats).forEach(([key,value])=>totals[key]=(totals[key]||0)+num(value));
   (Array.isArray(instance.affixes)?instance.affixes:[]).forEach(id=>{const affix=equipmentAffixes.find(a=>a.affix_id===id);if(affix&&affix.effect_type==='proc')equippedAffixes.push(affix);});
  }
  return{totals,affixes:equippedAffixes};
 }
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
function simulate({classId,character,level,branch,gearSet,target,mapLevel,seed,ignoreIncoming=false,potionStock=99,potionRestore=.6,disableSkills=false,allocationMode='class',initialHp=null,initialMp=null,initialSp=null,initialHpPotions=null,mpPotionStock=potionStock,spPotionStock=potionStock,hpGrowthModel='A',defenseGrowthModel='A',masteryLevel=100,naturalProgressMode=false,basicAttackMode='physical'}){
 const random=seeded(seed),progress=naturalProgressMode?naturalProgress(character.character_id,classId,branch,level,masteryLevel):buildProgress(character.character_id,classId,branch,level),skillBonus=skillEffectSystem.getBonuses(progress);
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
 const maxHp=num(character.hp)+hpLevelGrowth+stats.def*4+stats.mr*2+bonus('hp');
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
 const cooldowns={};let playerGuardTurns=0,playerGuardRate=0,enemyStatusDamageMultiplier=1;let receivedPhysicalDamage=0,receivedMagicDamage=0,bossReceivedDamage=0;let playerAttackAttempts=0,playerAttackHits=0,enemyAttackAttempts=0,enemyAttackHits=0,enemyAttackMisses=0,guardDamageReduced=0,shieldAbsorbed=0,playerShieldHp=0,playerShieldHits=0,healingByPotion=0,healingBySkill=0,healingByDrain=0,healingByEquipment=0,lastDamageSource=null;
 const targetStatuses=TalesWeaverEquipmentAffixTargetStatusSystem.create();
 const equipmentProcs=equipmentEffectSystem.create({getEquippedAffixes:()=>gear.affixes,random,getCurrentHp:()=>playerHp,setCurrentHp:v=>{const before=playerHp;playerHp=v;if(v>before)healingByEquipment+=v-before;},maxHp:()=>maxHp,getCurrentMp:()=>mp,setCurrentMp:v=>{mp=v;},maxMp:()=>maxMp,getCurrentSp:()=>sp,setCurrentSp:v=>{sp=v;},maxSp:()=>maxSp,pushLog:()=>{}});
 const playerStatuses={};
 function applyPlayerStatus(type,duration,magnitude){const old=playerStatuses[type];playerStatuses[type]={remaining:Math.max(old?old.remaining:0,duration),magnitude:Math.max(old?old.magnitude:0,magnitude),carry:old?old.carry:0};}
 function status(type){const x=playerStatuses[type];return x&&x.remaining>0?x.magnitude:0;}
 function applySkillOnCast(skill){for(const effect of skill&&skill.effects||[]){if(effect.trigger!=='on_cast'||effect.target!=='self')continue;if(effect.type==='shield_absorb'){playerShieldHp+=Math.floor(maxHp*effect.value);playerShieldHits=Math.max(playerShieldHits,effect.durationTurns);}else if(effect.type==='guard_reduction'){playerGuardTurns=Math.max(playerGuardTurns,effect.durationTurns);playerGuardRate=Math.max(playerGuardRate,effect.value);}else if(effect.type==='heal_max_hp'){const before=playerHp;playerHp=Math.min(maxHp,playerHp+Math.floor(maxHp*effect.value));healingBySkill+=playerHp-before;}}}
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
  const isMagic=skill?skill.resourceType==='MP':basicAttackMode==='magic'&&['elementalist','cleric'].includes(classId),hits=skill?Math.max(1,Math.min(10,skill.hitCount)):1;
  let multiplier=skill?skill.effectivePower:1;
  if(skill&&skill.effectType==='execute'&&enemyHp<=enemyMaxHp*.3)multiplier*=1+Math.min(.75,skill.effectValue);
  const lockedTarget=runtimeTarget,base=isMagic?magicPower(skill?skill.intScaling:4):attackPower();let total=0;
  for(let i=0;i<hits&&enemyHp>0;i++){
   const accuracy=Math.min(.99,CombatRules.playerAccuracy(stats.dex,level,enemyStats.agi,num(enemyStats.evasionPct))*(1+bonus('accuracyPct')));
   playerAttackAttempts++;if(!CombatRules.hit(accuracy,random()))continue;playerAttackHits++;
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
  const lifesteal=skill&&(skill.effects||[]).find(effect=>effect.trigger==='after_damage'&&effect.type==='lifesteal'&&effect.target==='self');if(lifesteal&&total>0){const before=playerHp;playerHp=Math.min(maxHp,playerHp+Math.floor(total*lifesteal.value));healingByDrain+=playerHp-before;}
  return total;
 }
 function enemyAttack(){
  if(boss){
   bossTurn++;const enrage=abilities.enrage&&enemyHp<=enemyMaxHp*abilities.enrage[0]?(abilities.enrage[1]||1.3):1;
   const heavy=abilities.heavy||[1.65,3],heavyEvery=Math.max(1,Math.floor(heavy[1]||3)),isHeavy=bossTurn%heavyEvery===0;
   if(isHeavy&&abilities.bleed)bleedTurns=Math.max(bleedTurns,Math.floor(abilities.bleed[0]||3));
   let incoming=Math.max(1,Math.floor(enemyStats.atk*enrage*(isHeavy?(heavy[0]||1.65):1)-defense()));incoming=Math.max(0,Math.floor(incoming*enemyStatusDamageMultiplier));
   if(bleedTurns>0){const bleed=abilities.bleed||[3,.025];incoming+=Math.max(1,Math.floor(maxHp*(bleed[1]||.025)));bleedTurns--;}
   const proc=equipmentProcs.trigger('on_damage_taken',{foe:runtimeTarget,damage:incoming,log:false});incoming=Math.max(0,Math.floor(incoming*(1-num(proc.damageReduction))));if(playerGuardTurns>0&&incoming>0){const beforeGuard=incoming;incoming=Math.max(1,Math.floor(incoming*(1-playerGuardRate)));guardDamageReduced+=Math.max(0,beforeGuard-incoming);playerGuardTurns--;if(playerGuardTurns<=0)playerGuardRate=0;}
   if(incoming>0&&playerShieldHp>0&&playerShieldHits>0){const absorbed=Math.min(incoming,playerShieldHp);shieldAbsorbed+=absorbed;playerShieldHp-=absorbed;incoming-=absorbed;playerShieldHits--;if(playerShieldHp<=0||playerShieldHits<=0){playerShieldHp=0;playerShieldHits=0;}}
   bossReceivedDamage+=incoming;receivedPhysicalDamage+=incoming;
   if(incoming>0)lastDamageSource='physical';playerHp=Math.max(0,playerHp-incoming);
   if(abilities.drain&&enemyHp>0)enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(incoming*Math.max(0,Math.min(.2,abilities.drain[0]))));
  }else{
   const accuracy=CombatRules.enemyAccuracy(enemyStats.dex,stats.agi,enemyStats.accuracyPct);enemyAttackAttempts++;
   if(CombatRules.hit(accuracy,random())){enemyAttackHits++;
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
    const damageProc=equipmentProcs.trigger('on_damage_taken',{foe:runtimeTarget,damage:incoming,log:false});incoming=Math.max(0,Math.floor(incoming*(1-num(damageProc.damageReduction))));if(playerGuardTurns>0&&incoming>0){const beforeGuard=incoming;incoming=Math.max(1,Math.floor(incoming*(1-playerGuardRate)));guardDamageReduced+=Math.max(0,beforeGuard-incoming);playerGuardTurns--;if(playerGuardTurns<=0)playerGuardRate=0;}
    if(incoming>0&&playerShieldHp>0&&playerShieldHits>0){const absorbed=Math.min(incoming,playerShieldHp);shieldAbsorbed+=absorbed;playerShieldHp-=absorbed;incoming-=absorbed;playerShieldHits--;if(playerShieldHp<=0||playerShieldHits<=0){playerShieldHp=0;playerShieldHits=0;}}
    if(enemyStats.matk>0)receivedMagicDamage+=incoming;else receivedPhysicalDamage+=incoming;
    if(incoming>0)lastDamageSource=enemyStats.matk>0?'magic':'physical';playerHp=Math.max(0,playerHp-incoming);
    const steal=effectValue('proc_lifesteal');if(steal>0&&incoming>0)enemyHp=Math.min(enemyMaxHp,enemyHp+Math.floor(incoming*Math.min(.5,steal)));
   }else enemyAttackMisses++;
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
  const targetStatusTick=targetStatuses.advanceTime(runtimeTarget,ms,enemyMaxHp);if(targetStatusTick.damage>0)enemyHp=Math.max(0,enemyHp-targetStatusTick.damage);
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
 let died=false,killed=false,skillUses=0,chainUses=0,damageDone=0;
 while(turn<400&&timeMs<900000){
  const elapsed=interval();advance(elapsed);timeMs+=elapsed;
  if(status('freeze')<=0){
   const silence=status('silence')>0;
   let skill=(silence||disableSkills)?null:classSkillSystem.select(progress,cooldowns,turn);
   // Cooldowns are maintained separately for each simulated Build.
   if(skill&&((skill.resourceType==='SP'?sp:mp)<skill.resourceCost))skill=null;
   if(skill){if(skill.resourceType==='SP')sp-=skill.resourceCost;else mp-=skill.resourceCost;Object.assign(cooldowns,classSkillSystem.commit(skill,cooldowns,turn));skillUses++;applySkillOnCast(skill);if(skill.effectType==='guard_strike'){playerGuardTurns=Math.max(playerGuardTurns,1);playerGuardRate=Math.max(playerGuardRate,skill.effectValue);}}
   let damage=playerAttack(skill);damageDone+=damage;
   if(skill&&damage>0&&enemyHp>0){const chain=classSkillSystem.selectChain(progress,skill.id,cooldowns,turn);if(chain&&((chain.resourceType==='SP'?sp:mp)>=chain.resourceCost)){if(chain.resourceType==='SP')sp-=chain.resourceCost;else mp-=chain.resourceCost;Object.assign(cooldowns,classSkillSystem.commit(chain,cooldowns,turn));applySkillOnCast(chain);if(chain.effectType==='guard_strike'){playerGuardTurns=Math.max(playerGuardTurns,1);playerGuardRate=Math.max(playerGuardRate,chain.effectValue);}chainUses++;damageDone+=playerAttack(chain);}}
  }
  if(enemyHp<=0){killed=true;break;}
  if(playerHp>0){
   if(playerHp/maxHp<=.5&&hpPotions>0){const before=playerHp;playerHp=Math.min(maxHp,playerHp+Math.floor(maxHp*potionRestore));healingByPotion+=playerHp-before;hpPotions--;}
   if(mp/maxMp<=.3&&mpPotions>0){mp=Math.min(maxMp,mp+Math.floor(maxMp*potionRestore));mpPotions--;}
   if(sp/maxSp<=.3&&spPotions>0){sp=Math.min(maxSp,sp+Math.floor(maxSp*potionRestore));spPotions--;}
  }
  if(enemyHp<=0){killed=true;break;}
  const statusAction=targetStatuses.resolveAction(runtimeTarget);enemyStatusDamageMultiplier=num(statusAction.damageMultiplier,1);
  if(!ignoreIncoming&&!statusAction.skipTurn)enemyAttack();enemyStatusDamageMultiplier=1;
  if(!ignoreIncoming&&playerHp<=0){died=true;break;}
  if(enemyHp<=0){killed=true;break;}
  turn++;
 }
 const onKillProc=killed?equipmentProcs.trigger('on_kill',{foe:runtimeTarget,log:false}):{goldMultiplier:0};
 return{ttkMs:killed?timeMs:null,elapsedMs:timeMs,playerAttackAttempts,playerAttackHits,enemyAttackAttempts,enemyAttackHits,enemyAttackMisses,playerHitRatePct:Number((playerAttackHits/Math.max(1,playerAttackAttempts)*100).toFixed(2)),enemyHitRatePct:Number((enemyAttackHits/Math.max(1,enemyAttackAttempts)*100).toFixed(2)),effectiveDefense:defense(),effectiveMagicDefense:magicDefense(),guardDamageReduced,shieldAbsorbed,playerShieldHpRemaining:playerShieldHp,playerShieldHitsRemaining:playerShieldHits,healingByPotion,healingBySkill,healingByDrain,healingByEquipment,lastDamageSource,enemyHpRemaining:enemyHp,enemyMaxHp,rewardGoldMin:Math.max(0,num(enemyStats.goldMin,num(target.gold_min))),rewardGoldMax:Math.max(Math.max(0,num(enemyStats.goldMin,num(target.gold_min))),num(enemyStats.goldMax,num(target.gold_max))),died,killed,turns:turn,skillUses,chainUses,damageDone,receivedPhysicalDamage,receivedMagicDamage,bossReceivedDamage,hpPotionsUsed:hpPotionStart-hpPotions,mpPotionsUsed:mpPotionStock-mpPotions,spPotionsUsed:spPotionStock-spPotions,finalHp:playerHp,maxHp,finalMp:mp,maxMp,finalSp:sp,maxSp,hpPotionsRemaining:hpPotions,onKillGoldMultiplier:num(onKillProc.goldMultiplier),affixIds:[...affixIds],gearQuality:gearSet.quality,upgrade:gearSet.upgrade,branch};
}
// Natural Lv.1-200 progression: 24 class/weapon journeys, deterministic RNG,
// EXP/mastery growth, attribute points, skill unlocks, common-quality loot,
// HP/MP/SP/potion carry-over and map progression.
function naturalMasteryLevel(exp){let level=1;for(const row of mastery){if(num(row.cumulative_exp)<=exp)level=num(row.mastery_level);else break;}return Math.min(100,level);}
function advanceNaturalMastery(level,exp,amount,characterLevel){const cap=Math.max(1,Math.min(100,characterLevel));if(level>=cap)return{level,exp:0};let remaining=amount;while(remaining>0&&level<cap){const required=num(mastery[level-1]&&mastery[level-1].exp_required);const total=exp+remaining;if(total<required){exp=total;remaining=0;}else{remaining=total-required;exp=0;level++;}}if(level>=cap)exp=0;return{level,exp};}
function naturalProgress(characterId,classId,branch,characterLevel,masteryLevel){
 const progress=tree.createProgress(characterId,classId),data=progress.classProgress[classId];
 data.masteryLevel=masteryLevel;data.masteryExp=0;data.skillPoints=Math.max(0,masteryLevel-1);
 const ranks={},selected=[];let points=data.skillPoints;
 const candidates=Object.values(tree.nodes).filter(n=>n.classId===classId&&(n.branchId==='core'||n.branchId===branch)).sort((a,b)=>num(a.sortOrder)-num(b.sortOrder));
 for(const node of candidates){if(num(node.requiredMasteryLevel)>masteryLevel)continue;const parent=node.prerequisiteNodeId?tree.nodes[node.prerequisiteNodeId]:null;if(parent&&num(ranks[parent.id])<Math.max(1,num(node.prerequisiteRank,1)))continue;const cost=Math.max(1,num(node.pointCost,1));if(points<cost)continue;ranks[node.id]=1;points-=cost;selected.push(node);}
 data.nodeRanks=ranks;data.skillPoints=points;
 const chainSources=selected.filter(n=>n.type==='chain').map(n=>{let p=tree.nodes[n.prerequisiteNodeId];while(p&&!p.skillId&&p.prerequisiteNodeId)p=tree.nodes[p.prerequisiteNodeId];return p&&p.skillId;}).filter(Boolean);
 data.builds[0]={buildId:'natural_build',name:'自然成長',activeSkills:[...new Set([...chainSources,...selected.filter(n=>n.skillId&&['active','ultimate'].includes(n.type)).map(n=>n.skillId)])],activeSkillsConfigured:true,passiveSkills:selected.filter(n=>n.type==='passive').map(n=>n.id)};
 data.activeBuildId='natural_build';
 const talentProgress=progress.characterTalentProgress,earned=num(talentProgression[Math.max(1,Math.min(200,characterLevel))-1]?.cumulative_points);talentProgress.earnedPoints=earned;talentProgress.points=earned;
 const talentNodes=Object.values(tree.talents).filter(t=>t.characterId===characterId&&t.branchId===branch).sort((a,b)=>a.sortOrder-b.sortOrder);
 for(const talent of talentNodes){if(characterLevel<talent.requiredCharacterLevel)continue;if(talent.prerequisiteTalentId&&num(talentProgress.nodeRanks[talent.prerequisiteTalentId])<talent.prerequisiteRank)continue;const rank=Math.min(talent.maxRank,Math.floor(talentProgress.points/talent.pointCost));if(rank>0){talentProgress.nodeRanks[talent.id]=rank;talentProgress.points-=rank*talent.pointCost;}}
 return progress;
}
const naturalMaps=maps.filter(m=>m.map_id!=='shattered_rift').sort((a,b)=>num(b.required_level,num(b.min_level))-num(a.required_level,num(a.min_level)));
function naturalMap(level){return naturalMaps.find(m=>num(m.required_level,num(m.min_level))<=level);}
function naturalSpawnPool(map,playerLevel){
 const all=String(map.monster_ids||'').split(';').map(id=>monsterById[id]).filter(Boolean);
 const inRange=all.filter(foe=>num(foe.level)>=(num(map.min_level)||1)&&num(foe.level)<=(num(map.max_level)||99));
 const candidates=inRange.filter(foe=>num(foe.level)<=playerLevel+3);
 return candidates.length?candidates:(inRange.length?inRange:all);
}
const earlyMap12=maps.find(m=>m.map_id==='crandia12'),earlyMap13=maps.find(m=>m.map_id==='crandia13');
assert.ok(!naturalSpawnPool(earlyMap12,5).some(foe=>['mon_red_cat','mon_duck_warrior'].includes(foe.monster_id)),'Lv.5 spawn pool must exclude monsters above Lv.8');
assert.ok(!naturalSpawnPool(earlyMap13,10).some(foe=>['mon_rockbeak','mon_poison_scorpion'].includes(foe.monster_id)),'Lv.10 spawn pool must exclude monsters above Lv.13');
assert.ok(naturalSpawnPool(earlyMap13,14).some(foe=>foe.monster_id==='mon_poison_scorpion'),'Lv.14 spawn pool may include Lv.17 monsters');
function naturalGearDrop(map,foe,kills,level,loadout,random){
 const foeLevel=num(foe.level),rate=foeLevel>=13?.005:(foeLevel>=8?.0035:.0025);if(kills%200!==0&&random()>=rate)return null;
 const pool=equipmentDropPools.filter(r=>r.map_id===map.map_id);
 let candidates=pool.filter(r=>num(r.required_level)<=num(foe.level)&&num(r.required_level)>=Math.max(1,num(foe.level)-9));
 if(!candidates.length)candidates=pool.filter(r=>num(r.required_level)<=num(foe.level)).sort((a,b)=>num(b.required_level)-num(a.required_level)).slice(0,12);
 if(!candidates.length)return null;const total=candidates.reduce((s,r)=>s+Math.max(0,num(r.drop_weight,1)),0);let ticket=random()*Math.max(1,total);
 const chosen=candidates.find(r=>{ticket-=Math.max(0,num(r.drop_weight,1));return ticket<0;})||candidates[candidates.length-1],item=equipmentRows.find(r=>r.item_id===chosen.item_id);
 if(!item)return null;const old=loadout[item.slot]||null,instance=equipmentSystem.generateInstance(item,{level:num(foe.level),random});
 loadout[item.slot]=instance;return{itemId:item.item_id,slot:item.slot,replaced:old,quality:instance.quality,affixes:instance.affixes};
}
function runNaturalJourney(character,classId,seedIndex,basicAttackMode='physical',disableSkills=false,targetLevel=200,branch='a'){
 const random=seeded(610000+seedIndex*7919+classId.length*97);
 let level=1,exp=0,masteryLevel=1,masteryExp=0,gold=50,hp=null,mp=null,sp=null,hpPotions=5,kills=0,deaths=0,attempts=0,usedPotions=0,notKilled=0,streak=0,maxStreak=0,elapsedMs=0,totalExp=0,totalGoldFees=0,totalRecoveryFees=0,stalled=false;
 const loadout={},mapStats={},monsterStats={},levelEvents=[],loot=[];const maxAttempts=basicAttackMode==='physical'&&['elementalist','cleric'].includes(classId)?12000:50000;let currentFoe=null,shopTrips=0,potionsPurchased=0,potionCosts=0,stalledEncounter=null,skippedEncounters=0;
 while(level<targetLevel&&attempts<maxAttempts){
  const map=naturalMap(level);if(!map){stalled=true;break;}
  if(hpPotions===0){
   const npcs=npcsRows,stock=shopInventory;
   const merchant=npcs.find(n=>n.town_id===map.town_id&&n.role==='merchant'&&stock.some(x=>x.npc_id===n.npc_id&&x.item_id==='health_potion'&&num(x.required_level)<=level));
   if(merchant&&gold>=healthPotionPrice){const quantity=Math.min(5,Math.floor(gold/healthPotionPrice));gold-=quantity*healthPotionPrice;hpPotions+=quantity;potionsPurchased+=quantity;potionCosts+=quantity*healthPotionPrice;shopTrips++;}
  }
  const pool=naturalSpawnPool(map,level);if(!pool.length){stalled=true;break;}
  const foe=currentFoe||pool[Math.floor(random()*pool.length)];currentFoe=foe;const gearSet={quality:'natural',upgrade:0,loadout};
  const result=simulate({classId,character,level,branch,gearSet,target:foe,mapLevel:num(map.min_level),seed:Math.floor(random()*0x7fffffff),potionStock:hpPotions,potionRestore:.35,initialHp:hp,initialMp:mp,initialSp:sp,initialHpPotions:hpPotions,mpPotionStock:0,spPotionStock:0,allocationMode:'balanced',masteryLevel,naturalProgressMode:true,hpGrowthModel:'B',defenseGrowthModel:'B',basicAttackMode,disableSkills});
  attempts++;elapsedMs+=result.elapsedMs;usedPotions+=result.hpPotionsUsed;hpPotions=result.hpPotionsRemaining;mp=result.finalMp;sp=result.finalSp;const monsterKey=map.map_id+':'+foe.monster_id,monsterBucket=monsterStats[monsterKey]||(monsterStats[monsterKey]={monsterId:foe.monster_id,monsterName:foe.name,mapId:map.map_id,mapName:map.name,attempts:0,deaths:0,potions:0,playerAttempts:0,playerHits:0,enemyAttempts:0,enemyHits:0,physicalDamage:0,magicDamage:0,guardDamageReduced:0,shieldAbsorbed:0,effectiveDefenseTotal:0,effectiveMagicDefenseTotal:0,maxHpTotal:0,defenseSamples:0,potionHealing:0,skillHealing:0,drainHealing:0,equipmentHealing:0,deathSources:{}});monsterBucket.attempts++;monsterBucket.potions+=result.hpPotionsUsed;monsterBucket.playerAttempts+=result.playerAttackAttempts;monsterBucket.playerHits+=result.playerAttackHits;monsterBucket.enemyAttempts+=result.enemyAttackAttempts;monsterBucket.enemyHits+=result.enemyAttackHits;monsterBucket.physicalDamage+=result.receivedPhysicalDamage;monsterBucket.magicDamage+=result.receivedMagicDamage;monsterBucket.guardDamageReduced+=result.guardDamageReduced;monsterBucket.shieldAbsorbed+=result.shieldAbsorbed;monsterBucket.effectiveDefenseTotal+=result.effectiveDefense;monsterBucket.effectiveMagicDefenseTotal+=result.effectiveMagicDefense;monsterBucket.maxHpTotal+=result.maxHp;monsterBucket.defenseSamples++;monsterBucket.potionHealing+=result.healingByPotion;monsterBucket.skillHealing+=result.healingBySkill;monsterBucket.drainHealing+=result.healingByDrain;monsterBucket.equipmentHealing+=result.healingByEquipment;if(result.died){monsterBucket.deaths++;const source=result.lastDamageSource||'unknown';monsterBucket.deathSources[source]=(monsterBucket.deathSources[source]||0)+1;}
  const bucket=mapStats[map.map_id]||(mapStats[map.map_id]={map:map.name,attempts:0,kills:0,deaths:0,ttk:[],potions:0,exp:0});
  bucket.attempts++;bucket.potions+=result.hpPotionsUsed;
  if(result.died){deaths++;bucket.deaths++;const fee=Math.min(gold,Math.max(Math.ceil(level*.5),Math.floor(gold*economyConfig.recovery_fee_rate)));gold-=fee;totalRecoveryFees+=fee;hp=result.maxHp;streak=0;}
  else if(result.killed){
   kills++;bucket.kills++;streak++;maxStreak=Math.max(maxStreak,streak);hp=result.finalHp;
   const rate=TalesWeaverProgression.expMultiplier(level,num(foe.level)),award=Math.floor(num(foe.exp)*rate);totalExp+=award;bucket.exp+=award;exp+=award;if(award>0){const mastery=advanceNaturalMastery(masteryLevel,masteryExp,Math.max(1,Math.floor(award*.05)),level);masteryLevel=mastery.level;masteryExp=mastery.exp;}
   const before=level;if(level<targetLevel&&exp>=TalesWeaverProgression.expRequired(level)){exp-=TalesWeaverProgression.expRequired(level);level++;hp=null;}
   if(level>before)levelEvents.push({level,kills,totalExp});
   const drop=naturalGearDrop(map,foe,kills,level,loadout,random);if(drop)loot.push({...drop,atLevel:level});currentFoe=null;
   const goldMin=result.rewardGoldMin,goldMax=Math.max(goldMin,result.rewardGoldMax),gross=goldMin+Math.floor(random()*(goldMax-goldMin+1)),rewarded=Math.floor(gross*(1+num(result.onKillGoldMultiplier))),fee=Math.min(gold+rewarded,Math.ceil(gross*economyConfig.battle_fee_rate));gold+=rewarded-fee;totalGoldFees+=fee;
   bucket.ttk.push(result.ttkMs===null?result.elapsedMs:result.ttkMs);
  }else{notKilled++;skippedEncounters++;if(!stalledEncounter)stalledEncounter={monsterId:foe.monster_id,monsterName:foe.name,mapId:map.map_id,turns:result.turns,elapsedMs:result.elapsedMs,damageDone:result.damageDone,enemyHpRemaining:result.enemyHpRemaining,enemyMaxHp:result.enemyMaxHp,playerHp:result.finalHp,maxHp:result.maxHp,finalMp:result.finalMp,maxMp:result.maxMp,affixIds:result.affixIds};currentFoe=null;}
 }
 const mapRows=Object.entries(mapStats).map(([mapId,v])=>{const sorted=v.ttk.slice().sort((a,b)=>a-b);return{mapId,...v,medianTtkSec:sorted.length?Number((sorted[Math.floor(sorted.length/2)]/1000).toFixed(1)):null,p90TtkSec:sorted.length?Number((sorted[Math.floor(sorted.length*.9)]/1000).toFixed(1)):null};});
 return{character:character.name,classId,weaponType:character.type,basicAttackMode,level,exp,masteryLevel,masteryExp,gold,hpPotions,attempts,kills,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(2)),usedPotions,maxConsecutiveKills:maxStreak,notKilled,skippedEncounters,stalled:stalled||level<targetLevel,elapsedMinutes:Number((elapsedMs/60000).toFixed(1)),totalExp,totalGoldFees,totalRecoveryFees,shopTrips,potionsPurchased,potionCosts,stalledEncounter,loadout,loot,levelEvents,maps:mapRows,monsterStats:Object.values(monsterStats)};
}
function runNaturalBatch(basicAttackMode){const journeys=[];for(const cls of classes){const characterId=['elementalist','cleric'].includes(cls.class_id)?'tichiel':'ispin';const variants=characterRows.filter(r=>r.character_id===characterId);for(const row of variants)for(let replicate=0;replicate<2;replicate++)journeys.push(runNaturalJourney(row,cls.class_id,journeys.length,basicAttackMode));}return journeys;}
const naturalPhysical=runNaturalBatch('physical'),naturalMagic=runNaturalBatch('magic');
const berserkerClassIndex=classes.findIndex(c=>c.class_id==='berserker'),berserkerVariants=characterRows.filter(r=>r.character_id==='ispin');
const berserkerBranchB=berserkerVariants.map((row,i)=>runNaturalJourney(row,'berserker',berserkerClassIndex*berserkerVariants.length+i,'magic',false,200,'b'));
function runPureBasicBatch(basicAttackMode){
 const journeys=[];
 for(const cls of classes.filter(c=>['elementalist','cleric'].includes(c.class_id))){
  const variants=characterRows.filter(r=>r.character_id==='tichiel');
  for(const row of variants)journeys.push(runNaturalJourney(row,cls.class_id,100+journeys.length,basicAttackMode,true,60));
 }
 return journeys;
}
const purePhysical=runPureBasicBatch('physical'),pureMagic=runPureBasicBatch('magic');

function runPureMagic200Batch(){const journeys=[];for(const cls of classes.filter(c=>['elementalist','cleric'].includes(c.class_id))){const variants=characterRows.filter(r=>r.character_id==='tichiel');for(const row of variants)journeys.push(runNaturalJourney(row,cls.class_id,300+journeys.length,'magic',true,200));}return journeys;}
const pureMagic200=runPureMagic200Batch();
const pureMagic200Summary=journeys=>({journeys:journeys.length,completed:journeys.filter(r=>r.level>=200&&!r.stalled).length,stalled:journeys.filter(r=>r.stalled).length,attempts:journeys.reduce((s,r)=>s+r.attempts,0),deaths:journeys.reduce((s,r)=>s+r.deaths,0),deathRatePct:Number((journeys.reduce((s,r)=>s+r.deaths,0)/Math.max(1,journeys.reduce((s,r)=>s+r.attempts,0))*100).toFixed(3)),potions:journeys.reduce((s,r)=>s+r.usedPotions,0),avgPotions:Number((journeys.reduce((s,r)=>s+r.usedPotions,0)/Math.max(1,journeys.length)).toFixed(1)),avgElapsedMinutes:Number((journeys.reduce((s,r)=>s+r.elapsedMinutes,0)/Math.max(1,journeys.length)).toFixed(1)),avgExpPerMinute:Number((journeys.reduce((s,r)=>s+r.totalExp,0)/Math.max(1,journeys.reduce((s,r)=>s+r.elapsedMinutes,0))).toFixed(1)),byClass:Object.fromEntries(['elementalist','cleric'].map(c=>{const rows=journeys.filter(r=>r.classId===c);const attempts=rows.reduce((n,r)=>n+r.attempts,0),deaths=rows.reduce((n,r)=>n+r.deaths,0),minutes=rows.reduce((n,r)=>n+r.elapsedMinutes,0);return[c,{completed:rows.filter(r=>r.level>=200&&!r.stalled).length,attempts,deaths,deathRatePct:Number((deaths/Math.max(1,attempts)*100).toFixed(3)),avgPotions:Number((rows.reduce((n,r)=>n+r.usedPotions,0)/Math.max(1,rows.length)).toFixed(1)),avgElapsedMinutes:Number((minutes/Math.max(1,rows.length)).toFixed(1)),expPerMinute:Number((rows.reduce((n,r)=>n+r.totalExp,0)/Math.max(1,minutes)).toFixed(1))}]}))});
console.log('PURE MAGIC BASIC LV1-200 (NO ACTIVE/CHAIN): '+JSON.stringify(pureMagic200Summary(pureMagic200)));

const pureSummary=journeys=>({journeys:journeys.length,completed:journeys.filter(r=>r.level>=60&&!r.stalled).length,stalled:journeys.filter(r=>r.stalled).length,attempts:journeys.reduce((s,r)=>s+r.attempts,0),kills:journeys.reduce((s,r)=>s+r.kills,0),deaths:journeys.reduce((s,r)=>s+r.deaths,0),potions:journeys.reduce((s,r)=>s+r.usedPotions,0)});
console.log('NATURAL PURE-BASIC A/B SUMMARY: '+JSON.stringify({physical:pureSummary(purePhysical),magicBasic:pureSummary(pureMagic)}));
console.log('NATURAL PURE-BASIC A/B DETAILS: '+JSON.stringify({physical:purePhysical.map(({classId,weaponType,level,stalled,attempts,kills,deaths,deathRatePct,usedPotions,elapsedMinutes,gold,hpPotions,totalGoldFees,totalRecoveryFees,shopTrips,potionsPurchased,potionCosts,loot,loadout,stalledEncounter})=>({classId,weaponType,level,stalled,attempts,kills,deaths,deathRatePct,usedPotions,elapsedMinutes,gold,hpPotions,totalGoldFees,totalRecoveryFees,shopTrips,potionsPurchased,potionCosts,netGoldEarned:gold+totalGoldFees+totalRecoveryFees+potionCosts-50,lootCount:loot.length,equippedSlots:Object.keys(loadout),stalledEncounter})),magicBasic:pureMagic.map(({classId,weaponType,level,stalled,attempts,kills,deaths,deathRatePct,usedPotions,elapsedMinutes,gold,hpPotions,totalGoldFees,totalRecoveryFees,shopTrips,potionsPurchased,potionCosts,loot,loadout,stalledEncounter})=>({classId,weaponType,level,stalled,attempts,kills,deaths,deathRatePct,usedPotions,elapsedMinutes,gold,hpPotions,totalGoldFees,totalRecoveryFees,shopTrips,potionsPurchased,potionCosts,netGoldEarned:gold+totalGoldFees+totalRecoveryFees+potionCosts-50,lootCount:loot.length,equippedSlots:Object.keys(loadout),stalledEncounter}))}));
function batchSummary(journeys){return{journeys:journeys.length,completed:journeys.filter(r=>r.level>=200&&!r.stalled).length,stalled:journeys.filter(r=>r.stalled).length,attempts:journeys.reduce((s,r)=>s+r.attempts,0),kills:journeys.reduce((s,r)=>s+r.kills,0),deaths:journeys.reduce((s,r)=>s+r.deaths,0),potions:journeys.reduce((s,r)=>s+r.usedPotions,0)};}

function classBalanceSummary(journeys){
 const result={};
 for(const classId of [...new Set(journeys.map(row=>row.classId))].sort()){
  const group=journeys.filter(row=>row.classId===classId),sum=key=>group.reduce((total,row)=>total+num(row[key]),0),loot=group.flatMap(row=>row.loot||[]),qualityCounts={};
  loot.forEach(item=>{const quality=String(item.quality||'unknown');qualityCounts[quality]=(qualityCounts[quality]||0)+1;});
  const finalSlots=group.reduce((total,row)=>total+Object.keys(row.loadout||{}).length,0),combat=group.flatMap(row=>row.monsterStats||[]).reduce((a,m)=>{for(const key of ['playerAttempts','playerHits','enemyAttempts','enemyHits','physicalDamage','magicDamage','guardDamageReduced','shieldAbsorbed','potionHealing','skillHealing','drainHealing','equipmentHealing','effectiveDefenseTotal','effectiveMagicDefenseTotal','maxHpTotal','defenseSamples'])a[key]+=num(m[key]);return a;},{playerAttempts:0,playerHits:0,enemyAttempts:0,enemyHits:0,physicalDamage:0,magicDamage:0,guardDamageReduced:0,shieldAbsorbed:0,potionHealing:0,skillHealing:0,drainHealing:0,equipmentHealing:0,effectiveDefenseTotal:0,effectiveMagicDefenseTotal:0,maxHpTotal:0,defenseSamples:0});
  result[classId]={journeys:group.length,completed:group.filter(row=>row.level>=200&&!row.stalled).length,levels:group.map(row=>row.level),avgElapsedMinutes:+(sum('elapsedMinutes')/group.length).toFixed(1),avgExpPerMinute:+(group.reduce((total,row)=>total+num(row.totalExp),0)/Math.max(1,sum('elapsedMinutes'))).toFixed(1),attempts:sum('attempts'),kills:sum('kills'),deaths:sum('deaths'),deathRatePct:+(100*sum('deaths')/Math.max(1,sum('attempts'))).toFixed(2),potions:sum('usedPotions'),avgPotions:+(sum('usedPotions')/group.length).toFixed(1),lootCount:loot.length,avgLoot:+(loot.length/group.length).toFixed(1),finalEquippedSlots:+(finalSlots/group.length).toFixed(2),sixSlotCompletions:group.filter(row=>Object.keys(row.loadout||{}).length===6).length,combat:{playerHitRatePct:+(combat.playerHits/Math.max(1,combat.playerAttempts)*100).toFixed(2),enemyHitRatePct:+(combat.enemyHits/Math.max(1,combat.enemyAttempts)*100).toFixed(2),physicalDamage:combat.physicalDamage,magicDamage:combat.magicDamage,guardDamageReduced:combat.guardDamageReduced,shieldAbsorbed:combat.shieldAbsorbed,potionHealing:combat.potionHealing,skillHealing:combat.skillHealing,drainHealing:combat.drainHealing,equipmentHealing:combat.equipmentHealing,avgEffectiveDefense:+(combat.effectiveDefenseTotal/Math.max(1,combat.defenseSamples)).toFixed(2),avgEffectiveMagicDefense:+(combat.effectiveMagicDefenseTotal/Math.max(1,combat.defenseSamples)).toFixed(2),avgMaxHp:+(combat.maxHpTotal/Math.max(1,combat.defenseSamples)).toFixed(1)},lootQuality:qualityCounts,goldRemaining:sum('gold'),battleFees:sum('totalGoldFees'),recoveryFees:sum('totalRecoveryFees'),potionCosts:sum('potionCosts'),shopTrips:sum('shopTrips')};
 }
 return result;
}
console.log('NATURAL LV1-200 CLASS BALANCE: '+JSON.stringify({physical:classBalanceSummary(naturalPhysical),magicBasic:classBalanceSummary(naturalMagic)}));
console.log('NATURAL LV1-200 A/B SUMMARY: '+JSON.stringify({physical:batchSummary(naturalPhysical),magicBasic:batchSummary(naturalMagic)}));

const monsterHotspots=(()=>{const grouped={};for(const journey of naturalMagic)for(const row of journey.monsterStats||[]){const key=journey.classId+'|'+row.mapId+'|'+row.monsterId;const x=grouped[key]||(grouped[key]={classId:journey.classId,mapId:row.mapId,mapName:row.mapName,monsterId:row.monsterId,monsterName:row.monsterName,attempts:0,deaths:0,potions:0});x.attempts+=row.attempts;x.deaths+=row.deaths;x.potions+=row.potions;}return Object.values(grouped).map(x=>({...x,deathRatePct:Number((x.deaths/Math.max(1,x.attempts)*100).toFixed(2))})).sort((a,b)=>b.deaths-a.deaths).slice(0,30);})();
const berserkerBranchSummary=journeys=>({journeys:journeys.length,completed:journeys.filter(r=>r.level>=200&&!r.stalled).length,avgDeathRatePct:Number((journeys.reduce((s,r)=>s+r.deaths,0)/Math.max(1,journeys.reduce((s,r)=>s+r.attempts,0))*100).toFixed(3)),deaths:journeys.reduce((s,r)=>s+r.deaths,0),attempts:journeys.reduce((s,r)=>s+r.attempts,0),avgPotions:Number((journeys.reduce((s,r)=>s+r.usedPotions,0)/Math.max(1,journeys.length)).toFixed(1)),avgElapsedMinutes:Number((journeys.reduce((s,r)=>s+r.elapsedMinutes,0)/Math.max(1,journeys.length)).toFixed(1)),avgExpPerMinute:Number((journeys.reduce((s,r)=>s+r.totalExp,0)/Math.max(1,journeys.reduce((s,r)=>s+r.elapsedMinutes,0))).toFixed(1))});
console.log('NATURAL LV1-200 MONSTER DEATH HOTSPOTS: '+JSON.stringify(monsterHotspots));
console.log('BERSERKER BRANCH A/B LV1-200: '+JSON.stringify({branchA:berserkerBranchSummary(naturalMagic.filter(r=>r.classId==='berserker')),branchB:berserkerBranchSummary(berserkerBranchB),branchBDetails:berserkerBranchB.map(r=>({weaponType:r.weaponType,level:r.level,deaths:r.deaths,attempts:r.attempts,deathRatePct:r.deathRatePct,usedPotions:r.usedPotions,elapsedMinutes:r.elapsedMinutes,stalled:r.stalled}))}));

console.log('NATURAL LV1-200 A/B DETAILS: '+JSON.stringify({physical:naturalPhysical,magicBasic:naturalMagic}));
assert.equal(naturalPhysical.length,48,'physical baseline must simulate eight classes x three weapon variants x two seeds');
assert.equal(naturalMagic.length,48,'magic-basic experiment must simulate the same 48 journeys');
assert.equal(purePhysical.length,6,'pure-basic physical caster baseline must simulate six caster weapon variants');
assert.equal(pureMagic.length,6,'pure-basic magic caster experiment must simulate the same six caster weapon variants');
assert.ok([...naturalPhysical,...naturalMagic].every(r=>r.attempts<=50000),'natural journey attempts must be bounded at 50000');
