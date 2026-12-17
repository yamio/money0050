(function(g){
'use strict';
function create(d){
const {
 document,$,skillSelectElement,skillsById,characters,equipmentRoot,inventoryRoot,craftingRoot,questRoot,questTabs,achievementRoot,achievementTabs,mapRoot,bossButton,
 classSkillPanel,skillTreeSystem,skillEffectSystem,classSkillSystem,selectClass,investClassNode,resetClassTree,restoreClassProgress,discardClassRecovery,investCharacterTalent,resetCharacterTalentTree,toggleBuildPassive,
 state,equipmentSlots,getEquipmentInstance,getEquipmentDefinition,equipmentQualityName,equipmentAffixDefinitions,
 formatEquipmentStats,equipmentInstanceStats,itemDefinitions,getCurrentHp,setCurrentHp,maxHp,safeInt,equipItem,
 unequipItem,save,render,toast,pushLog,addInventoryItem,setInventoryNeedsRender,
 craftingRecipes,questDefinitions,achievementDefinitions,maps,currentMap,changeMapHandler,craftItem,acceptQuest,
 refreshDailyQuestDay,dailyQuestCount,updateBossButtonText,level,
 startFor,maxSp,maxMp,expNeeded,equipmentBonuses,effectiveStat,magicDefense,attackPower,defense,
 getCurrentSp,getCurrentMp,setCurrentSp=()=>{},setCurrentMp=()=>{},getCurrentFoe,getEnemyHp,foeMaxHp,monsterAffixDisplayData,monsterRuntimeFlag,getEnemyStatusEffects=()=>[],getCombatStats=()=>({current:{},total:{}}),recordCombatMetric=()=>{},expPenaltyLabel
}=d;
let activeQuestTab='inProgress';
let activeInventoryTab='all';
let activeInventorySort='name';
let activeAchievementTab='incomplete';
const MAP_BANDS=[
 {label:'Lv.1–17',min:1,max:17,mapIds:['crandia1','crandia12','crandia13']},
 {label:'Lv.18–40',min:18,max:40,mapIds:['mistwood','crystalcave','emberwastes']},
 {label:'Lv.41–82',min:41,max:82,mapIds:['frostvalley','ancientruins','magicrift']},
 {label:'Lv.83–125',min:83,max:125,mapIds:['finalaltar','astral_frontier','abyssal_forge']},
 {label:'Lv.126–170',min:126,max:170,mapIds:['celestial_garden','timeworn_sanctum','void_sea']},
 {label:'Lv.171–200',min:171,max:200,mapIds:['primordial_cradle','eternal_spire','shattered_rift']}
];
const initialMapBand=MAP_BANDS.findIndex(band=>level()>=band.min&&level()<=band.max);
let activeMapBand=Math.max(0,initialMapBand);
let activeSkillBranch=null;
 let activeTalentBranch='a';
function showScreen(name){$('startScreen').hidden=name!=='start';$('characterScreen').hidden=name!=='characters';$('gameScreen').hidden=name!=='game';}
function renderStartingPreview(characterId,typeIndex){
 const character=characters[characterId]||characters.boris,select=$('startingTypeChoice');select.replaceChildren();
 character.starts.forEach((start,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=start.weapon+'｜'+start.type;select.append(option);});
 const selected=Math.max(0,Math.min(character.starts.length-1,typeIndex));select.value=String(selected);
 const start=character.starts[selected],stats=$('startingStats');stats.replaceChildren();
 [['HP','hp'],['MP','mp'],['SP','sp'],['STAB','stab'],['HACK','hack'],['INT','int'],['DEF','def'],['MR','mr'],['DEX','dex'],['AGI','agi']].forEach(([label,key])=>{const item=document.createElement('div');item.className='starting-stat';const name=document.createElement('span');name.textContent=label;const displayedValue=key==='sp'?start.sp+start.int*20:(key==='mp'?start.mp+start.int*10:start[key]);const value=document.createElement('b');value.textContent=displayedValue;item.append(name,value);stats.append(item);});
 return selected;
}
function renderCharacterChoices(selectedCharacter,selectedType,onSelect){
 const root=$('characterChoices');root.replaceChildren();
 Object.entries(characters).forEach(([id,character])=>{const selected=selectedCharacter===id,button=document.createElement('button');button.type='button';button.className='character-card'+(selected?' selected':'');button.setAttribute('aria-pressed',String(selected));const image=document.createElement('img');image.src='assets/'+(character.fullBody||character.portrait);image.alt='';if(!character.fullBody)image.className='portrait';const label=document.createElement('span');label.textContent=character.name;button.append(image,label);button.addEventListener('click',()=>onSelect(id));root.append(button);});
 return renderStartingPreview(selectedCharacter,selectedType);
}
const STAT_LABELS={hp:'HP',sp:'SP',mp:'MP',atk:'物理攻擊 ATK',matk:'魔法攻擊 MATK',def:'物理防禦 DEF',mdef:'魔法防禦 MDEF',stab:'STAB',hack:'HACK',int:'INT',dex:'DEX',agi:'AGI',mr:'MR',critPct:'暴擊率',evasionPct:'迴避率',accuracyPct:'命中率',attackSpeedPct:'攻擊速度',damageReductionPct:'傷害減免'};
const PERCENT_STATS=new Set(['critPct','evasionPct','accuracyPct','attackSpeedPct','damageReductionPct']);
function skillValue(value){return Number(Number(value).toFixed(2)).toString();}
function formatEffectValue(target,value){return (PERCENT_STATS.has(target)?skillValue(value*100)+'%':skillValue(value))+(PERCENT_STATS.has(target)?'':' 點');}

const PASSIVE_TRIGGER_LABELS={before_skill_damage:'造成職業技能傷害前',before_damage_taken:'受到傷害前',on_skill_hit:'職業技能命中時',on_critical:'職業技能暴擊時',on_kill:'擊殺目標時',on_damage_taken:'受到傷害後',on_dodge:'成功閃避時',on_status_applied:'成功施加狀態時',on_trap_trigger:'陷阱觸發時',before_heal:'治療前',on_heal:'治療後',on_counter:'成功反擊後',on_shield_gain:'獲得護盾時'};
const CLASS_EFFECT_TRIGGER_LABELS={before_damage:'造成傷害前',on_cast:'施放時',after_damage:'造成傷害後',on_trap_trigger:'陷阱觸發時'};
const PASSIVE_EFFECT_LABELS={stat_flat:'屬性加成',damage_bonus:'技能傷害增幅',damage_reduction:'受到傷害減免',next_skill_bonus:'下次技能增幅',resource_restore:'資源恢復',apply_status:'施加狀態',counter_damage:'反擊傷害',heal:'擊殺／暴擊治療',heal_bonus:'治療增幅',shield_absorb:'額外護盾'};
const CLASS_EFFECT_LABELS={execute_bonus:'斬殺增傷',guard_reduction:'防禦減傷',heal_max_hp:'生命治療',lifesteal:'傷害吸血',deploy_trap:'部署陷阱',apply_status:'施加狀態',shield_absorb:'護盾吸收',cleanse_status:'淨化狀態',evade_chance:'閃避機率',counter_damage:'反擊傷害',reflect_damage:'傷害反射',restore_resource:'資源恢復',charge_next_attack:'蓄力增幅',combo_hit_bonus:'連擊段數'};
const STATUS_LABELS={bleed_dot:'流血',burn_dot:'灼傷',poison_dot:'毒傷',stun:'暈眩',bind:'束縛',silence:'沉默',fear:'恐懼',slow:'緩速',poison:'中毒',weaken_atk:'攻擊弱化',weaken_def:'防禦弱化'};
function conditionLabel(condition){
 if(!condition||condition==='always')return'無額外條件';
 let m=condition.match(/^player_hp_pct_lte:(\d+(?:\.\d+)?)$/);if(m)return'自身 HP ≤ '+m[1]+'%';
 m=condition.match(/^target_hp_pct_lte:(\d+(?:\.\d+)?)$/);if(m)return'目標 HP ≤ '+m[1]+'%';
 m=condition.match(/^target_hp_pct_gte:(\d+(?:\.\d+)?)$/);if(m)return'目標 HP ≥ '+m[1]+'%';
 m=condition.match(/^skill_hit_count_gte:(\d+)$/);if(m)return'技能總段數 ≥ '+m[1]+' 段';
 m=condition.match(/^target_status:([a-z_]+)$/);if(m)return m[1]==='any_control'?'目標處於暈眩、束縛、恐懼或沉默':'目標處於'+(STATUS_LABELS[m[1]]||m[1]);
 if(condition==='target_is_boss')return'目標為首領';
 if(condition==='guard_active')return'防禦架勢生效中';
 if(condition==='shield_active')return'自身護盾存在期間';
 return condition;
}
function preciseSkillValue(value){return Number(Number(value).toFixed(3)).toString();}
function chanceLabel(chance){return skillValue(Math.max(0,Math.min(1,Number(chance)||0))*100)+'%';}
function durationLabel(ms,turns,type){
 if(Number(ms)>0)return skillValue(Number(ms)/1000)+' 秒';
 if(Number(turns)>0)return type==='shield_absorb'?'吸收 '+turns+' 次敵方攻擊':turns+' 回合';
 return'即時／不適用';
}
function passiveValueLabel(effect,value){
 const v=Number(value)||0,pct=skillValue(v*100)+'%';
 switch(effect.type){
  case'damage_bonus':return'職業技能傷害 +'+pct;
  case'damage_reduction':return'受到傷害 -'+pct;
  case'next_skill_bonus':return'下一次職業技能傷害 +'+pct;
  case'resource_restore':return'恢復 '+skillValue(v)+' '+String(effect.target||'').toUpperCase();
  case'apply_status':return'施加'+(STATUS_LABELS[effect.statusType]||effect.statusType||'狀態')+'（強度係數 '+preciseSkillValue(v)+'）';
  case'counter_damage':return'反擊造成 '+skillValue(v)+' 倍 ATK';
  case'heal':return'恢復最大 HP 的 '+pct;
  case'heal_bonus':return'治療量 +'+pct;
  case'shield_absorb':return'額外獲得最大 HP '+pct+' 的護盾';
  default:return(STAT_LABELS[effect.target]||effect.target)+' +'+formatEffectValue(effect.target,v);
 }
}
function passiveEffectSummary(effect,rank){
 const value=Math.min(effect.maxValue,effect.baseValue+effect.perRankValue*rank);
 const chance=Number(effect.chance||0)+Number(effect.chancePerRank||0)*rank;
 return(PASSIVE_TRIGGER_LABELS[effect.trigger]||effect.trigger)+'｜'+passiveValueLabel(effect,value)+'｜機率 '+chanceLabel(chance)+
  (effect.durationMs>0?'｜持續 '+durationLabel(effect.durationMs,0,effect.type):'')+
  (effect.condition&&effect.condition!=='always'?'｜條件 '+conditionLabel(effect.condition):'');
}
function classSkillValueLabel(effect,value){
 const v=Number(value)||0,pct=skillValue(v*100)+'%';
 switch(effect.type){
  case'execute_bonus':case'guard_reduction':case'lifesteal':case'heal_max_hp':case'shield_absorb':case'evade_chance':case'reflect_damage':case'charge_next_attack':return pct;
  case'counter_damage':return skillValue(v)+' 倍 ATK';
  case'combo_hit_bonus':return'+'+Math.floor(v)+' 段';
  case'restore_resource':return'恢復量 '+skillValue(v);
  case'apply_status':return'狀態強度 '+preciseSkillValue(v);
  case'deploy_trap':case'cleanse_status':return'依技能說明';
  default:return skillValue(v);
 }
}
function classSkillEffectSummary(effect,rank){
 const value=Number(effect.value||0)+Number(effect.perRankValue||0)*(rank-1);
 const parts=[CLASS_EFFECT_LABELS[effect.type]||effect.type,classSkillValueLabel(effect,value)];
 if(Number(effect.chance)<1)parts.push('機率 '+chanceLabel(effect.chance));
 if(Number(effect.durationMs)>0||Number(effect.durationTurns)>0)parts.push('持續 '+durationLabel(effect.durationMs,effect.durationTurns,effect.type));
 if(effect.condition)parts.push(conditionLabel(effect.condition));
 if(['apply_status','deploy_trap','cleanse_status','restore_resource'].includes(effect.type)&&effect.description)parts.push(effect.description);
 return parts.filter(Boolean).join(' ');
}
function appendClassSkillEffectDetails(addLine,effects,rank){
 (Array.isArray(effects)?effects:[]).forEach((effect,index)=>{
  const value=Number(effect.value||0)+Number(effect.perRankValue||0)*(rank-1);
  addLine('效果 '+(index+1)+'｜'+(CLASS_EFFECT_LABELS[effect.type]||effect.type),effect.description||'');
  addLine('觸發時機',CLASS_EFFECT_TRIGGER_LABELS[effect.trigger]||effect.trigger||'未指定');
  addLine('作用目標',({self:'自身',enemy:'敵方',ally:'友方',party:'隊伍'}[effect.target]||effect.target||'未指定'));
  addLine('效果數值',classSkillValueLabel(effect,value));
  if(Number(effect.perRankValue)>0)addLine('每階成長','+'+classSkillValueLabel(effect,Number(effect.perRankValue)));
  addLine('觸發機率',chanceLabel(effect.chance));
  if(Number(effect.durationMs)>0||Number(effect.durationTurns)>0)addLine('持續時間',durationLabel(effect.durationMs,effect.durationTurns,effect.type));
  if(Number(effect.tickIntervalMs)>0)addLine('DOT 間隔',skillValue(Number(effect.tickIntervalMs)/1000)+' 秒');
  if(Number(effect.tickDamageScale)>0)addLine('DOT 傷害係數',skillValue(effect.tickDamageScale)+' 倍');
  if(Number(effect.stackLimit)>1)addLine('最大疊加',String(effect.stackLimit)+' 層');
  if(effect.condition)addLine('觸發條件',conditionLabel(effect.condition));
 });
}
function createSkillDetail(node,rank,build){
 const panel=document.createElement('div');panel.className='skill-detail-panel';panel.hidden=true;panel.dataset.skillDetailPanel=node.id;
 const addLine=(label,value)=>{const line=document.createElement('div');line.className='skill-detail-line';const key=document.createElement('strong');key.textContent=label;const val=document.createElement('span');val.textContent=value;line.append(key,val);panel.append(line);};
 const currentRank=Math.max(0,Math.min(node.maxRank,rank)),previewRank=currentRank||1;
 addLine('技能類型',({active:'主動技能',passive:'被動技能',chain:'連鎖型技能',support:'輔助技能',ultimate:'終極技能'}[node.type]||node.type));
 addLine('學習狀態',currentRank?'已學習 Rank '+currentRank+'/'+node.maxRank:'尚未學習｜以下顯示 Rank 1 效果預覽');
 addLine('解鎖條件','職業熟練度 Lv.'+node.requiredMasteryLevel+'｜每階消耗 '+node.pointCost+' 技能點');
 if(node.prerequisiteNodeId){const parent=skillTreeSystem.nodes[node.prerequisiteNodeId];addLine('前置技能',(parent?parent.name:node.prerequisiteNodeId)+' Rank '+node.prerequisiteRank);}
 if(node.branchId==='a'||node.branchId==='b')addLine('專精限制',''+(node.branchId==='a'?'A':'B')+' 專精；A／B 擇一，投資此分支後不可投資另一分支。');
 if(node.exclusiveGroup)addLine('分支限制','此終極技能與另一分支的終極技能互斥，只能選擇其一。');
 if(node.type==='passive'){
  const effect=skillEffectSystem&&skillEffectSystem.effects[node.effectId];
  addLine('技能說明',node.description||'');
  if(effect){
   const valueAt=r=>Math.min(effect.maxValue,effect.baseValue+effect.perRankValue*r);
   const current=currentRank?valueAt(currentRank):0,next=currentRank<node.maxRank?valueAt(Math.max(1,currentRank+1)):null;
   if(effect.type==='stat_flat'){
    addLine('被動效果',(STAT_LABELS[effect.target]||effect.target)+'增加 '+formatEffectValue(effect.target,valueAt(previewRank))+'（每階成長 '+formatEffectValue(effect.target,effect.perRankValue)+'，上限 '+formatEffectValue(effect.target,effect.maxValue)+'）');
    if(currentRank)addLine('目前實際加成','+'+formatEffectValue(effect.target,current));
    if(next!==null)addLine(currentRank?'升級後加成':'學習後加成','+'+formatEffectValue(effect.target,next));
   }else{
    addLine('效果機制',PASSIVE_EFFECT_LABELS[effect.type]||effect.type);
    addLine('觸發時機',PASSIVE_TRIGGER_LABELS[effect.trigger]||effect.trigger);
    addLine('觸發條件',conditionLabel(effect.condition));
    addLine('效果數值',passiveValueLabel(effect,valueAt(previewRank)));
    addLine('觸發機率',chanceLabel(Number(effect.chance||0)+Number(effect.chancePerRank||0)*previewRank));
    if(Number(effect.chancePerRank)>0)addLine('機率成長','每階 +'+chanceLabel(effect.chancePerRank));
    if(Number(effect.perRankValue)>0)addLine('每階成長','+'+passiveValueLabel(effect,effect.perRankValue));
    addLine('數值上限',passiveValueLabel(effect,effect.maxValue));
    if(Number(effect.durationMs)>0||Number(effect.durationTurns)>0)addLine('持續時間',durationLabel(effect.durationMs,effect.durationTurns,effect.type));
    if(Number(effect.cooldownTurns)>0)addLine('觸發冷卻','每個玩家行動最多觸發 '+effect.cooldownTurns+' 次');
    if(currentRank)addLine('目前 Rank '+currentRank+' 效果',passiveValueLabel(effect,current));
    if(next!==null)addLine(currentRank?'升級後效果':'學習後效果',passiveValueLabel(effect,next));
   }
   addLine('目前配置',build&&Array.isArray(build.passiveSkills)&&build.passiveSkills.includes(node.id)?'已啟用，此被動目前生效':'未啟用，需在目前配置切換 ON 才會生效');
   const note=document.createElement('p');note.className='skill-detail-note';note.textContent='被動不佔主動技能輪替；只有目前 Build 中 ON 的被動才會生效。';panel.append(note);
  }else addLine('效果狀態','找不到對應的被動效果資料，請檢查 skill_effects.csv。');
 }else{
  const skill=classSkillSystem&&classSkillSystem.byNode[node.id];
  if(skill){
   const power=skill.powerMultiplier+skill.perRankMultiplier*(previewRank-1),currentPower=currentRank?skill.powerMultiplier+skill.perRankMultiplier*(currentRank-1):null,nextPower=currentRank<node.maxRank?skill.powerMultiplier+skill.perRankMultiplier*currentRank:null;
   const effects=Array.isArray(skill.effects)?skill.effects:[],hasCharge=effects.some(effect=>effect.type==='charge_next_attack'),hasTrap=effects.some(effect=>effect.type==='deploy_trap'),comboEffect=effects.find(effect=>effect.type==='combo_hit_bonus');
   const setupOnly=skill.type!=='chain'&&(hasCharge||hasTrap);
   addLine('資源消耗',skill.resourceCost+' '+skill.resourceType);
   addLine('冷卻時間',skill.cooldownTurns+' 回合');
   addLine('技能說明',skill.description||node.description||'');
   if(hasTrap&&skill.type!=='chain'){
    addLine('技能型態','陷阱部署（不直接造成傷害）');
    addLine('陷阱倍率',skillValue(power)+' 倍'+(skill.perRankMultiplier>0?'（每階 +'+skillValue(skill.perRankMultiplier)+' 倍）':''));
   }else if(hasCharge&&skill.type!=='chain'){
    const charge=effects.filter(effect=>effect.type==='charge_next_attack').reduce((best,effect)=>Math.max(best,Math.max(0,Number(effect.value)||0)+Math.max(0,Number(effect.perRankValue)||0)*(previewRank-1)),0);
    addLine('技能型態','蓄力（不直接造成傷害）');
    addLine('蓄力效果','下一次施放的職業技能傷害提高 '+skillValue(charge*100)+'%');
   }else{
    addLine('攻擊屬性',skill.resourceType==='MP'?'魔法攻擊（依魔法攻擊力計算）':'物理攻擊（依物理攻擊力計算）');
    addLine('攻擊段數',skill.hitCount+' 段');
    addLine('技能總倍率',skillValue(power)+' 倍'+(skill.hitCount>1?'（每段約 '+skillValue(power/skill.hitCount)+' 倍）':''));
    if(currentRank)addLine('目前 Rank '+currentRank+' 倍率',skillValue(currentPower)+' 倍');
    if(nextPower!==null)addLine(currentRank?'下一階倍率':'學習後倍率',skillValue(nextPower)+' 倍');
    if(skill.perRankMultiplier>0)addLine('每階倍率成長','+'+skillValue(skill.perRankMultiplier)+' 倍');
    if(skill.intScaling>0)addLine('INT 係數',skillValue(skill.intScaling));
    if(hasCharge&&skill.type==='chain'){
     const charge=effects.filter(effect=>effect.type==='charge_next_attack').reduce((best,effect)=>Math.max(best,Math.max(0,Number(effect.value)||0)+Math.max(0,Number(effect.perRankValue)||0)*(previewRank-1)),0);
     addLine('連鎖增幅','本次追擊傷害提高 '+skillValue(charge*100)+'%');
    }
   }
   if(comboEffect){
    const extraHits=Math.max(0,Math.min(9,Math.floor((Number(comboEffect.value)||0)+(Number(comboEffect.perRankValue)||0)*(previewRank-1))));
    addLine('連擊效果','額外增加 '+extraHits+' 段攻擊；總技能倍率不變，平均分配至所有攻擊段。');
   }
   appendClassSkillEffectDetails(addLine,effects,previewRank);
   if(!effects.length&&!setupOnly)addLine('特殊效果','直接造成物理或魔法傷害；傷害仍受攻擊、防禦、命中與暴擊計算影響。');
   if(node.type==='chain'){const note=document.createElement('p');note.className='skill-detail-note';note.textContent='連鎖技能：前置路徑中的主動技能成功命中後自動觸發；自訂 Build 必須將此技能加入配置，預設輪替則會自動啟用已解鎖的連鎖技能。';panel.append(note);}
   addLine('自動施放優先序',String(skill.priority)+'（未自訂 Build 輪替時，數值較高者優先）');
  }else addLine('效果狀態','找不到對應的職業技能資料，請檢查 class_skills.csv。');
 }
 return panel;
}
function renderSkillTree(){
 const progress=state.skillProgressByCharacter&&state.skillProgressByCharacter[state.character];
 const classList=$('classChoiceList'),summary=$('classMasterySummary'),tabs=$('skillBranchTabs'),nodesRoot=$('skillNodeList'),buildSummary=$('skillBuildSummary'),talentSummary=$('characterTalentSummary');
 if(!progress||!classSkillPanel)return;
 classList.replaceChildren();
 Object.values(skillTreeSystem.classes).filter(cls=>!progress.activeClassId||cls.id===progress.activeClassId).forEach(cls=>{
  const button=document.createElement('button');button.type='button';button.className='class-choice'+(progress.activeClassId===cls.id?' active':'');button.dataset.classId=cls.id;
  button.disabled=Boolean(progress.activeClassId);
  button.title=progress.activeClassId?'職業已選定，無法更改。':'選定後即永久鎖定。';
  button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!progress.activeClassId)selectClass(cls.id);});
  const name=document.createElement('strong');name.textContent=cls.name;
  const role=document.createElement('span');role.textContent=cls.role;
  button.append(name,role);classList.append(button);
 });
 const classId=progress.activeClassId;
 if(!classId){
  summary.textContent='尚未選擇職業。請選擇一個職業；選定後將永久鎖定，無法轉職。角色起始型態不會自動指定職業。';
  tabs.replaceChildren();nodesRoot.replaceChildren();
  buildSummary.textContent='請先選擇職業。';
 }else{
  const cls=skillTreeSystem.classes[classId],data=progress.classProgress[classId];
  summary.replaceChildren();
  const info=document.createElement('div');info.className='skill-mastery-line';info.textContent=cls.name+'｜熟練度 Lv.'+data.masteryLevel+'/'+cls.masteryCap+'｜技能點 '+data.skillPoints;summary.append(info);
  const lockedNote=document.createElement('div');lockedNote.className='skill-note';lockedNote.textContent='職業已永久鎖定，無法更改。';summary.append(lockedNote);
  const required=skillTreeSystem.masteryExpRequired(data.masteryLevel),currentExp=Number(data.masteryExp)||0;
  const expLine=document.createElement('div');expLine.className='skill-mastery-exp';expLine.textContent=data.masteryLevel>=cls.masteryCap?'熟練度 EXP：MAX':('熟練度 EXP：'+currentExp.toLocaleString()+' / '+required.toLocaleString());summary.append(expLine);
  const expBar=document.createElement('div');expBar.className='mastery-exp-bar';expBar.setAttribute('role','progressbar');expBar.setAttribute('aria-label','職業熟練度經驗');expBar.setAttribute('aria-valuemin','0');expBar.setAttribute('aria-valuemax',String(Math.max(1,required)));expBar.setAttribute('aria-valuenow',String(currentExp));
  const expFill=document.createElement('i');expFill.style.width=(data.masteryLevel>=cls.masteryCap?100:Math.min(100,currentExp/Math.max(1,required)*100))+'%';expBar.append(expFill);summary.append(expBar);
  const note=document.createElement('div');note.className='skill-note';note.textContent='熟練 EXP：一般魔物獎勵 EXP 的 5%，首領 2.5%；依角色等級差距後的實得 EXP 計算，離線擊殺同樣累積。只有目前啟用的職業取得熟練 EXP。';summary.append(note);
  const reset=document.createElement('button');reset.type='button';reset.dataset.skillReset='true';reset.textContent='重置此職業技能樹';reset.disabled=!Object.keys(data.nodeRanks||{}).length;summary.append(reset);
  const builds=Array.isArray(data.builds)?data.builds:[];
  const build=builds.find(item=>item&&item.buildId===data.activeBuildId);
  buildSummary.replaceChildren();
  const buildLabel=document.createElement('div');
  buildLabel.textContent='目前使用配置：'+(build?.name||'配置一')+'｜技能輪替：'+(build?.activeSkillsConfigured?'自訂順序':'依技能優先序自動施放');
  buildSummary.append(buildLabel);
  const rotationSkills=build&&build.activeSkillsConfigured&&Array.isArray(build.activeSkills)
   ?build.activeSkills.map(skillId=>classSkillSystem.skills[skillId]).filter(skill=>skill&&skill.classId===cls.id&&Number(data.nodeRanks[skill.nodeId])>0)
   :Object.values(classSkillSystem.skills).filter(skill=>skill.classId===cls.id&&skill.type!=='chain'&&Number(data.nodeRanks[skill.nodeId])>0)
    .sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
  const rotationSummary=document.createElement('div');rotationSummary.className='skill-note';
  rotationSummary.textContent='目前技能輪替：'+(rotationSkills.length?rotationSkills.map(skill=>(skill.type==='chain'?'[連鎖] ':'')+skill.name).join(' → '):'尚無已學習的可施放技能');
  buildSummary.append(rotationSummary);
  const learnedPassiveCount=Object.entries(data.nodeRanks||{}).filter(([nodeId,rank])=>{
   const node=skillTreeSystem.nodes[nodeId];
   return node&&node.classId===cls.id&&node.type==='passive'&&Number(rank)>0;
  }).length;
  const enabledPassiveCount=build&&Array.isArray(build.passiveSkills)?build.passiveSkills.filter(nodeId=>{
   const node=skillTreeSystem.nodes[nodeId];
   return node&&node.classId===cls.id&&node.type==='passive'&&Number(data.nodeRanks[nodeId])>0;
  }).length:0;
  const passiveSummary=document.createElement('div');passiveSummary.className='skill-note';
  passiveSummary.textContent='職業被動：已學會 '+learnedPassiveCount+' 項｜目前配置啟用 '+enabledPassiveCount+' 項';
  buildSummary.append(passiveSummary);
  const talentProgress=progress.characterTalentProgress;
  const investedTalentCount=talentProgress&&talentProgress.characterId===progress.characterId
   ?Object.entries(talentProgress.nodeRanks||{}).filter(([nodeId,rank])=>skillTreeSystem.talents[nodeId]&&Number(rank)>0).length:0;
  const talentSummaryLine=document.createElement('div');talentSummaryLine.className='skill-note';
  talentSummaryLine.textContent='角色天賦：已投資 '+investedTalentCount+' 項（投資後自動生效，不需加入配置）';
  buildSummary.append(talentSummaryLine);
  const bonuses=skillEffectSystem&&typeof skillEffectSystem.getBonuses==='function'?skillEffectSystem.getBonuses(progress):{};
  const bonusLines=Object.entries(bonuses).filter(([,value])=>Number(value)!==0).map(([key,value])=>(STAT_LABELS[key]||key)+' +'+formatEffectValue(key,value));
  const bonusSummary=document.createElement('div');bonusSummary.className='skill-note';
  bonusSummary.textContent='實際生效的額外加成：'+(bonusLines.length?bonusLines.join('、'):'目前沒有額外加成')+'（職業被動＋角色天賦）';
  buildSummary.append(bonusSummary);
  const buildSwitches=document.createElement('div');buildSwitches.className='skill-build-switches';
  builds.forEach(item=>{
   const button=document.createElement('button');button.type='button';button.dataset.buildSelect=item.buildId;
   button.textContent=item.name||item.buildId;button.className=item.buildId===data.activeBuildId?'active':'';
   button.setAttribute('aria-pressed',String(item.buildId===data.activeBuildId));buildSwitches.append(button);
  });
  buildSummary.append(buildSwitches);
  tabs.replaceChildren();
  tabs.className='skill-tree-legend';
  [['invested','已投入'],['available','可投資'],['locked','前置／熟練度未滿'],['blocked-points','技能點不足']].forEach(([status,label])=>{
   const item=document.createElement('span');item.className='skill-tree-legend-item '+status;
   const dot=document.createElement('i');dot.setAttribute('aria-hidden','true');
   const text=document.createElement('span');text.textContent=label;item.append(dot,text);tabs.append(item);
  });
  nodesRoot.replaceChildren();nodesRoot.className='skill-node-list skill-tree-graph';
  const coreLane=document.createElement('section');coreLane.className='skill-tree-lane skill-tree-core';coreLane.setAttribute('aria-label','核心技能主幹');
  const fork=document.createElement('div');fork.className='skill-tree-fork';fork.textContent='核心主幹完成後，選擇專精方向';
  const branchGrid=document.createElement('div');branchGrid.className='skill-tree-branches';
  const branchLanes={core:coreLane},branchContent={};
  const investedBranches=new Set(Object.entries(data.nodeRanks||{}).filter(([,rank])=>Number(rank)>0).map(([nodeId])=>skillTreeSystem.nodes[nodeId]).filter(node=>node&&node.classId===classId&&(node.branchId==='a'||node.branchId==='b')).map(node=>node.branchId));
  const committedBranch=investedBranches.size===1?[...investedBranches][0]:null;
  const shownBranch=committedBranch||activeSkillBranch;
  [['a',cls.branchAName||'專精分支 A'],['b',cls.branchBName||'專精分支 B']].forEach(([branch,label])=>{
   if(committedBranch&&branch!==committedBranch)return;
   const lane=document.createElement('section');lane.className='skill-tree-lane skill-tree-branch skill-tree-branch-'+branch;
   lane.setAttribute('aria-label',label);
   const toggle=document.createElement('button');toggle.type='button';toggle.className='skill-branch-toggle';toggle.dataset.skillBranch=branch;
   toggle.setAttribute('aria-expanded',String(shownBranch===branch));toggle.textContent=(shownBranch===branch?'▼ ':'▶ ')+label;
   const content=document.createElement('div');content.className='skill-branch-content';content.id='skillBranch_'+classId+'_'+branch;content.hidden=shownBranch!==branch;
   toggle.setAttribute('aria-controls',content.id);
   lane.append(toggle,content);branchLanes[branch]=content;branchContent[branch]=content;branchGrid.append(lane);
  });
  nodesRoot.append(coreLane,fork,branchGrid);
  skillTreeSystem.nodesByClass[classId].slice().sort((a,b)=>a.sortOrder-b.sortOrder).forEach(node=>{
   const rank=Number(data.nodeRanks[node.id])||0,check=skillTreeSystem.canInvest(progress,classId,node.id);
   const status=rank>0?'invested':(check.ok?'available':(check.reason==='職業技能點不足。'?'blocked-points':'locked'));
   const card=document.createElement('article');card.className='skill-node-card skill-tree-node '+status;card.dataset.nodeId=node.id;card.dataset.status=status;
   const heading=document.createElement('div');heading.className='skill-node-heading';
   const name=document.createElement('strong');name.textContent=node.name;
   const rankText=document.createElement('span');rankText.textContent='Rank '+rank+'/'+node.maxRank;
   const dot=document.createElement('button');dot.type='button';dot.className='skill-node-dot';dot.dataset.skillToggle=node.id;dot.setAttribute('aria-expanded','false');dot.setAttribute('aria-label','顯示 '+node.name+' 資訊');
   rankText.hidden=true;
   heading.classList.add('skill-node-compact-heading');
   heading.append(dot,name,rankText);
   const meta=document.createElement('div');meta.className='skill-node-meta';meta.textContent='熟練 Lv.'+node.requiredMasteryLevel+'｜消耗 '+node.pointCost+' 點｜'+({active:'主動',passive:'被動',chain:'連鎖',support:'輔助',ultimate:'終極'}[node.type]||node.type);
   card.append(heading,meta);
    const effectSummary=document.createElement('div');effectSummary.className='skill-node-summary';
    if(node.type==='passive'){
     const effect=skillEffectSystem&&skillEffectSystem.effects[node.effectId];
     if(effect){
      const previewRank=rank||1,value=Math.min(effect.maxValue,effect.baseValue+effect.perRankValue*previewRank);
      effectSummary.textContent='效果｜'+(effect.type==='stat_flat'?(STAT_LABELS[effect.target]||effect.target)+' +'+formatEffectValue(effect.target,value)+(effect.perRankValue?'（每階 +'+formatEffectValue(effect.target,effect.perRankValue)+'）':''):passiveEffectSummary(effect,previewRank));
     }else effectSummary.textContent='效果｜被動效果資料尚未設定';
    }else{
     const skill=classSkillSystem&&classSkillSystem.byNode[node.id];
     if(skill){
      const previewRank=rank||1,power=skill.powerMultiplier+skill.perRankMultiplier*(previewRank-1);
      const attackType=skill.resourceType==='MP'?'魔法':'物理';
      const effectPreview=(Array.isArray(skill.effects)?skill.effects:[]).map(effect=>classSkillEffectSummary(effect,previewRank)).filter(Boolean).join('；');
      effectSummary.textContent='效果｜'+attackType+'傷害 '+skillValue(power)+' 倍｜'+skill.hitCount+' 段｜消耗 '+skill.resourceCost+' '+skill.resourceType+'｜冷卻 '+skill.cooldownTurns+' 回合'+(effectPreview?'｜'+effectPreview:'');
     }else effectSummary.textContent='效果｜技能效果資料尚未設定';
    }
    card.append(effectSummary);
   if(node.prerequisiteNodeId){
    const parent=skillTreeSystem.nodes[node.prerequisiteNodeId],parentRank=Number(data.nodeRanks[node.prerequisiteNodeId])||0;
    if(parentRank<node.prerequisiteRank){
     const prerequisite=document.createElement('div');prerequisite.className='skill-node-meta skill-node-prerequisite';
     prerequisite.textContent='前置：'+(parent?parent.name:node.prerequisiteNodeId)+' Rank '+node.prerequisiteRank+'（目前 '+parentRank+'）';card.append(prerequisite);
    }
   }
   const stateLabel=document.createElement('div');stateLabel.className='skill-tree-node-state';
   stateLabel.textContent=rank>0?'已投入 Rank '+rank:check.ok?'條件符合，可投資':check.reason;
   card.append(stateLabel);
   const detailButton=document.createElement('button');detailButton.type='button';detailButton.dataset.skillDetail=node.id;detailButton.setAttribute('aria-expanded','false');detailButton.textContent='詳情';detailButton.setAttribute('aria-controls','skillDetail_'+node.id);
   const detail=createSkillDetail(node,rank,build);detail.id='skillDetail_'+node.id;
   card.append(detail);
   const actions=document.createElement('div');actions.className='skill-node-actions';
   actions.append(detailButton);
   const invest=document.createElement('button');invest.type='button';invest.dataset.nodeInvest=node.id;invest.textContent=rank>=node.maxRank?'已滿階':'+';invest.setAttribute('aria-label',rank>=node.maxRank?'技能已滿階':'投資技能點');invest.disabled=rank>=node.maxRank;invest.title=check.ok?'投資技能點':check.reason;invest.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!check.ok){toast(check.reason);return;}investClassNode(node.id);});actions.append(invest);
   const skill=classSkillSystem.byNode[node.id];
   if(node.type==='passive'&&rank>0){
    const enabled=Boolean(build&&Array.isArray(build.passiveSkills)&&build.passiveSkills.includes(node.id));
    const togglePassive=document.createElement('button');togglePassive.type='button';togglePassive.dataset.buildPassive=node.id;
    togglePassive.textContent=enabled?'ON':'OFF';
    togglePassive.classList.toggle('active',enabled);
    togglePassive.setAttribute('aria-pressed',String(enabled));
    togglePassive.title=enabled?'目前配置已啟用；點擊可停用':'目前配置尚未啟用；點擊可啟用';
    togglePassive.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(typeof toggleBuildPassive==='function')toggleBuildPassive(node.id);else toast('被動配置處理程序尚未就緒，請重新整理頁面。');});
    actions.append(togglePassive);
   }
   if(skill&&rank>0){
    const activeSkills=build&&Array.isArray(build.activeSkills)?build.activeSkills:[];
    const configured=Boolean(build&&build.activeSkillsConfigured),inRotation=activeSkills.includes(skill.id);
    const toggle=document.createElement('button');toggle.type='button';toggle.dataset.buildSkill=skill.id;
    toggle.textContent=skill.type==='chain'?(inRotation?'移出連鎖配置':'加入連鎖配置'):(inRotation?'移除技能':'加入技能');actions.append(toggle);
    if(configured&&inRotation){
     const up=document.createElement('button');up.type='button';up.dataset.skillMove=skill.id;up.dataset.direction='up';up.textContent='↑';up.disabled=activeSkills.indexOf(skill.id)===0;actions.append(up);
     const down=document.createElement('button');down.type='button';down.dataset.skillMove=skill.id;down.dataset.direction='down';down.textContent='↓';down.disabled=activeSkills.indexOf(skill.id)===activeSkills.length-1;actions.append(down);
    }
   }
   card.append(actions);(node.branchId==='core'?branchLanes.core:branchContent[node.branchId])?.append(card);
  });
 }
 if(progress.recovery){
  const notice=document.createElement('div');notice.className='skill-note';notice.dataset.saveRecoveryNotice='true';
  const title=document.createElement('strong');title.textContent='偵測到異常職業存檔，原始資料已保留。';
  const reason=document.createElement('div');reason.textContent='原因：'+String(progress.recovery.reason||'資料驗證未通過。');
  const restore=document.createElement('button');restore.type='button';restore.dataset.saveRecovery='restore';restore.textContent='驗證並還原原始職業進度';
  const discard=document.createElement('button');discard.type='button';discard.dataset.saveRecovery='discard';discard.textContent='放棄這份復原資料';
  notice.append(title,reason,restore,discard);summary.append(notice);
 }
 const talent=progress.characterTalentProgress||{points:0,earnedPoints:0,nodeRanks:{}};
 talentSummary.replaceChildren();
 const talentHeader=document.createElement('div');talentHeader.className='skill-mastery-line';
 talentHeader.textContent='角色專屬天賦｜可用點數 '+(Number(talent.points)||0)+'｜累計取得 '+(Number(talent.earnedPoints)||0)+'｜角色 Lv.'+level();
 talentSummary.append(talentHeader);
 const talentNote=document.createElement('div');talentNote.className='skill-note';
 talentNote.textContent='獨立天賦成長：角色每達 Lv.10，取得 1 點天賦點。與職業技能是分離計算。';
 talentSummary.append(talentNote);
 const talentReset=document.createElement('button');talentReset.type='button';talentReset.dataset.talentReset='true';talentReset.textContent='重置角色天賦';talentReset.disabled=!Object.keys(talent.nodeRanks||{}).length;talentSummary.append(talentReset);
 const talentTabs=document.createElement('div');talentTabs.className='skill-branch-tabs';
 [['a','專屬分支 A'],['b','專屬分支 B']].forEach(([branch,label])=>{
  const button=document.createElement('button');button.type='button';button.dataset.talentBranch=branch;button.className=activeTalentBranch===branch?'active':'';button.textContent=label;talentTabs.append(button);
 });
 talentSummary.append(talentTabs);
 const talentNodes=document.createElement('div');talentNodes.className='skill-node-list skill-tree-graph';
 (skillTreeSystem.talentsByCharacter[state.character]||[]).filter(node=>node.branchId===activeTalentBranch).forEach(node=>{
  const rank=Number(talent.nodeRanks&&talent.nodeRanks[node.id])||0;
  const check=skillTreeSystem.canInvestTalent(progress,level(),node.id);
  const status=rank>0?'invested':(check.ok?'available':(check.reason==='角色天賦點不足。'?'blocked-points':'locked'));
  const card=document.createElement('article');card.className='skill-node-card skill-tree-node '+status;card.dataset.nodeId=node.id;card.dataset.status=status;
  const heading=document.createElement('div');heading.className='skill-node-heading skill-node-compact-heading';
  const dot=document.createElement('button');dot.type='button';dot.className='skill-node-dot';dot.dataset.talentToggle=node.id;dot.setAttribute('aria-expanded','false');dot.setAttribute('aria-label','顯示 '+node.name+' 天賦資訊');
  const name=document.createElement('strong');name.textContent=node.name;
  const rankText=document.createElement('span');rankText.textContent='Rank '+rank+'/'+node.maxRank;rankText.hidden=true;
  heading.append(dot,name,rankText);card.append(heading);
  const details=document.createElement('div');details.className='skill-talent-details';
  const meta=document.createElement('div');meta.className='skill-node-meta';
  meta.textContent='角色 Lv.'+node.requiredCharacterLevel+'｜消耗 '+node.pointCost+' 天賦點｜角色專屬被動';
  const description=document.createElement('div');description.className='skill-node-description';description.textContent=node.description;
  details.append(meta,description);
  if(node.prerequisiteTalentId){const prerequisite=skillTreeSystem.talents[node.prerequisiteTalentId];const line=document.createElement('div');line.className='skill-node-meta';line.textContent='前置天賦：'+(prerequisite?prerequisite.name:node.prerequisiteTalentId)+' Rank '+node.prerequisiteRank;details.append(line);}
  const effect=skillEffectSystem&&skillEffectSystem.effects[node.effectId];
  if(effect){const line=document.createElement('div');line.className='skill-node-meta';const value=Math.min(effect.maxValue,effect.baseValue+effect.perRankValue*(rank||1));line.textContent='效果：'+(STAT_LABELS[effect.target]||effect.target)+' +'+formatEffectValue(effect.target,value)+(rank?'｜目前 Rank '+rank:'｜Rank 1 預覽');details.append(line);}
  const stateLabel=document.createElement('div');stateLabel.className='skill-tree-node-state';stateLabel.textContent=rank>0?'已投入 Rank '+rank:check.ok?'條件符合，可投資':check.reason;details.append(stateLabel);
  const actions=document.createElement('div');actions.className='skill-node-actions';
  const invest=document.createElement('button');invest.type='button';invest.dataset.talentInvest=node.id;invest.textContent=rank>=node.maxRank?'已滿階':'＋ 投資天賦點（'+node.pointCost+' 點）';invest.disabled=rank>=node.maxRank;invest.title=check.ok?'投資此天賦':check.reason;
  invest.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!check.ok){toast(check.reason);return;}investCharacterTalent(node.id);});
  actions.append(invest);details.append(actions);card.append(details);talentNodes.append(card);
 });
 talentSummary.append(talentNodes);
}
function renderStatusBadges(root,effects){
 root.replaceChildren();
 const labels={poison:'中毒',slow:'緩速',freeze:'凍結',weaken_atk:'攻擊弱化',weaken_def:'防禦弱化',silence:'沉默',bleed_dot:'流血',burn_dot:'灼傷',poison_dot:'中毒',stun:'暈眩',bind:'束縛',fear:'恐懼'};
 const icons={poison:'☠',slow:'⌛',freeze:'❄',weaken_atk:'↓ATK',weaken_def:'↓DEF',silence:'🔇',bleed_dot:'🩸',burn_dot:'🔥',poison_dot:'☠',stun:'✦',bind:'⛓',fear:'！'};
 (Array.isArray(effects)?effects:[]).filter(effect=>effect&&effect.type&&(Number(effect.remainingMs)>0||Number(effect.remaining)>0)).forEach(effect=>{
  const badge=document.createElement('span');badge.className='status-badge status-'+effect.type;
  const duration=Math.ceil(Number(effect.remainingMs)/1000)+'秒';
  badge.textContent=(icons[effect.type]||'•')+' '+(labels[effect.type]||effect.type)+' '+duration;
  badge.title=(labels[effect.type]||effect.type)+'，剩餘 '+duration;
  root.append(badge);
 });
 if(!root.children.length){const empty=document.createElement('span');empty.className='status-empty';empty.textContent='無異常狀態';root.append(empty);}
}
let combatStatTabsBound=false;
function renderCombatStats(){
 const stats=getCombatStats()||{},current=stats.current||{},total=stats.total||{};
 const number=value=>Math.max(0,Number(value)||0);
 const format=value=>Math.floor(number(value)).toLocaleString('zh-TW');
 const rate=(value,ms)=>ms>0?Math.round(number(value)/(number(ms)/60000)):0;
 const dps=(value,ms)=>ms>0?(number(value)/(number(ms)/1000)).toFixed(1):'0';
 const duration=ms=>{const seconds=Math.floor(number(ms)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor((seconds%3600)/60),remain=seconds%60;return hours>0?hours+':'+String(minutes).padStart(2,'0')+':'+String(remain).padStart(2,'0'):String(minutes).padStart(2,'0')+':'+String(remain).padStart(2,'0');};
 const set=(id,value)=>{const node=$(id);if(node)node.textContent=value;};
 const fill=(prefix,data)=>{
  const net=number(data.goldEarned)-number(data.goldFees),time=number(data.combatTimeMs);
  set(prefix+'-damageDealt',format(data.damageDealt));
  set(prefix+'-damageTaken',format(data.damageTaken));
  set(prefix+'-healing',format(data.healing));
  set(prefix+'-time',duration(time));
  set(prefix+'-dps',dps(data.dpsDamageDealt??0,time));
  set(prefix+'-goldEarned',format(data.goldEarned)+' G');
  set(prefix+'-goldFees',format(data.goldFees)+' G');
  set(prefix+'-netGold',format(net)+' G');
  set(prefix+'-expGained',format(data.expGained));
  set(prefix+'-lootItems',format(data.lootItems)+' 件');
  set(prefix+'-kills',format(data.kills));
  set(prefix+'-potionsUsed',format(data.potionsUsed));
  set(prefix+'-goldPerMinute',format(rate(net,time))+' G/min');
  set(prefix+'-expPerMinute',format(rate(data.expGained,time))+' EXP/min');
  set(prefix+'-averageKillTime',number(data.kills)>0?duration(time/number(data.kills)):'00:00');
 };
 fill('combatCurrent',current);
 fill('combatTotal',total);
 if(!combatStatTabsBound){
  document.querySelectorAll('[data-combat-tab]').forEach(button=>button.addEventListener('click',()=>{
   const selected=button.getAttribute('data-combat-tab');
   document.querySelectorAll('[data-combat-tab]').forEach(tab=>{const active=tab===button;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',active?'true':'false');});
   document.querySelectorAll('[data-combat-panel]').forEach(panel=>{panel.hidden=panel.getAttribute('data-combat-panel')!==selected;});
  }));
  combatStatTabsBound=true;
 }
}
function renderGame(){
 const currentFoe=getCurrentFoe(),enemyHp=getEnemyHp(),currentHp=getCurrentHp(),currentSp=getCurrentSp(),currentMp=getCurrentMp();
        Array.from(skillSelectElement.options).forEach(option => { const skill = skillsById[option.value]; option.disabled = !skill || state.level < skill.requiredLevel; });
        const character = characters[state.character] || characters.boris;
        const map = currentMap();
        const hp = maxHp();
        $('levelValue').textContent = 'Lv. ' + state.level;
        $('xpValue').textContent = state.level >= 200 ? 'MAX' : state.exp.toLocaleString() + ' / ' + expNeeded().toLocaleString();
        $('xpFill').style.width = (state.level >= 200 ? 100 : Math.min(100, state.exp / expNeeded() * 100)) + '%';
        $('goldValue').textContent = state.gold.toLocaleString() + ' G';
        $('killsValue').textContent = state.kills.toLocaleString();
        $('heroName').textContent = character.name;
        const startingBuild = startFor(state.character, state.startingType);
        const activeClassId = state.skillProgressByCharacter && state.skillProgressByCharacter[state.character] && state.skillProgressByCharacter[state.character].activeClassId;
        const activeClassName = activeClassId && skillTreeSystem.classes[activeClassId] ? skillTreeSystem.classes[activeClassId].name : '未選擇職業';
        $('heroClass').textContent = startingBuild.weapon + '｜' + startingBuild.type + ' · ' + activeClassName + ' · Lv. ' + state.level;
        $('characterImage').src = 'assets/' + character.portrait;
        $('characterImage').alt = character.name;
        $('avatar').classList.toggle('avatar--portrait', !character.fullBody);
        $('playerBattleImage').src = 'assets/' + (character.fullBody || character.portrait);
        $('playerBattleImage').alt = character.name;
        const gearBonuses = equipmentBonuses();
        ['stab','hack','dex','agi','int','mr','def'].forEach((key) => {
          $(key + 'Value').textContent = effectiveStat(key) + (gearBonuses[key] ? '（裝備 +' + gearBonuses[key] + '）' : '');
        });
        $('mpValue').textContent = Math.floor(maxMp()); $('spValue').textContent = Math.floor(maxSp());
        $('mdefValue').textContent = magicDefense();
        $('atkValue').textContent = attackPower(); $('pdefValue').textContent = defense();
        $('statPointsSummary').textContent = '自由點數：' + state.statPoints;
        ['stab','hack','dex','agi','int','mr','def'].forEach((key) => {
          document.querySelector('[data-stat="' + key + '"]').disabled = state.statPoints < 1;
        });
        $('hpText').textContent = Math.ceil(currentHp) + ' / ' + hp;
        $('hpFill').style.width = Math.max(0, Math.min(100, currentHp / hp * 100)) + '%';
        $('spText').textContent = Math.floor(currentSp) + ' / ' + Math.floor(maxSp());
        $('spFill').style.width = Math.max(0, Math.min(100, currentSp / maxSp() * 100)) + '%';
        $('mpText').textContent = Math.floor(currentMp) + ' / ' + Math.floor(maxMp());
        $('mpFill').style.width = Math.max(0, Math.min(100, currentMp / maxMp() * 100)) + '%';
        renderStatusBadges($('playerStatusBadges'),state.playerStatusEffects||[]);
        renderStatusBadges($('enemyStatusBadges'),getEnemyStatusEffects()||[]);
        renderCombatStats();
        $('locationName').textContent = map.name + (map.townName ? '｜' + map.townName : '');
        $('townStatus').textContent = (state.inTown ? '安全城鎮：' : '最近城鎮：') + (map.townName || '未知') + '｜' + (state.inTown ? '戰鬥已暫停，可使用當地 NPC 服務。' : (map.townDescription || '可進入城鎮休整並使用當地 NPC 服務。'));
        $('townTravelButton').textContent = state.inTown ? '離開城鎮｜返回冒險' : '進入城鎮｜' + (map.townName || '城鎮');
        $('townTravelButton').setAttribute('aria-pressed',String(Boolean(state.inTown)));
        $('enemyName').textContent = currentFoe.name;
        $('enemyLevel').textContent = (currentFoe.isBoss ? '階段 ' + state.bossPhase + ' · ' : 'Lv. ') + (currentFoe.isBoss ? '' : currentFoe.level + ' · ') + 'HP ' + foeMaxHp() + (currentFoe.isBoss ? ' · 護盾／重擊機制' : ' · DEX ' + currentFoe.dex + ' / AGI ' + currentFoe.agi);
        const affixDisplay = monsterAffixDisplayData();
        $('enemyAffixes').className = 'enemy-affixes rank-' + affixDisplay.rankId;
        $('enemyAffixes').replaceChildren();
        const rankBadge = document.createElement('span');
        rankBadge.className = 'rank-badge';
        rankBadge.textContent = affixDisplay.rankName;
        $('enemyAffixes').append(rankBadge);
        if (affixDisplay.affixNames.length) {
          affixDisplay.affixNames.forEach(name => {
            const badge = document.createElement('span');
            badge.className = 'affix-badge';
            badge.textContent = name;
            $('enemyAffixes').append(badge);
          });
        } else if (!currentFoe.isBoss) {
          const empty = document.createElement('span');
          empty.className = 'affix-empty';
          empty.textContent = '無特殊詞綴';
          $('enemyAffixes').append(empty);
        }
        if (!currentFoe.isBoss) {
          const activeStates = [];
          const periodicShield = monsterRuntimeFlag('periodic_shield');
          const lowShield = monsterRuntimeFlag('low_hp_shield');
          const mirror = monsterRuntimeFlag('mirror_triggered');
          const summons = monsterRuntimeFlag('summons_triggered');
          const split = monsterRuntimeFlag('split_phase');
          const haste = monsterRuntimeFlag('haste_window');
          if (periodicShield && periodicShield.shield > 0) activeStates.push('週期護盾');
          if (lowShield && lowShield.shield > 0) activeStates.push('低血量護盾');
          if (mirror && mirror.active && mirror.shield > 0) activeStates.push('鏡像分身');
          if (summons && summons.count > 0) activeStates.push('召喚支援 ×' + summons.count);
          if (split && split.count > 0) activeStates.push('分裂階段 ' + split.count + '/2');
          if (monsterRuntimeFlag('phase_cataclysm')) activeStates.push('災厄階段');
          if (monsterRuntimeFlag('phase_eternal')) activeStates.push('永恆階段');
          if (haste && haste.remaining > 0) activeStates.push('時序扭曲');
          if (monsterRuntimeFlag('unyielding_used')) activeStates.push('不屈已觸發');
          activeStates.forEach(label => {
            const badge = document.createElement('span');
            badge.className = 'affix-badge active-effect-badge';
            badge.textContent = label;
            $('enemyAffixes').append(badge);
          });
        }
        const summonVisuals = $('enemySummons');
        if (summonVisuals) {
          summonVisuals.replaceChildren();
          const summonCount = !currentFoe.isBoss ? Math.max(0, Math.min(3, Number((monsterRuntimeFlag('summons_triggered') || {}).count) || 0)) : 0;
          summonVisuals.hidden = summonCount === 0;
          summonVisuals.setAttribute('aria-label', summonCount ? '召喚支援單位 ' + summonCount + ' 隻' : '目前沒有召喚支援單位');
          summonVisuals.title = summonCount ? '召喚支援 ×' + summonCount + '（協同追加傷害，非獨立攻擊目標）' : '';
          for (let index = 0; index < summonCount; index += 1) {
            const unit = document.createElement('span');
            unit.className = 'summon-unit';
            unit.textContent = '👾';
            unit.setAttribute('aria-hidden', 'true');
            summonVisuals.append(unit);
          }
          if (summonCount > 1) {
            const count = document.createElement('span');
            count.className = 'summon-count';
            count.textContent = '×' + summonCount;
            summonVisuals.append(count);
          }
        }
        $('enemyCount').textContent = '本區 ' + (state.kills % 37) + ' 隻';
        $('enemyImage').src = 'assets/' + currentFoe.image;
        $('enemyImage').alt = currentFoe.name;
        $('enemyHpText').textContent = Math.max(0, Math.ceil(enemyHp)) + ' / ' + foeMaxHp();
        $('enemyFill').style.width = Math.max(0, Math.min(100, enemyHp / foeMaxHp() * 100)) + '%';
        $('mapImage').src = 'assets/' + map.image;
        $('mapImage').alt = map.name + '地圖';
        $('mapCaption').textContent = '地圖導覽｜' + map.name;
        $('toggleBattle').textContent = state.autoBattle ? '暫停冒險' : '繼續冒險';
        $('battleStatus').style.opacity = state.autoBattle ? '1' : '.65';
        skillSelectElement.value = state.skill;
        updateMapListState();
        $('expPenalty').textContent = expPenaltyLabel(currentFoe);
        updateBossButton();
      
}
function renderEquipment(){
 equipmentRoot.replaceChildren();
 equipmentSlots.forEach(([slot,label])=>{
  const id=state.equipment[slot],inst=getEquipmentInstance(id),item=getEquipmentDefinition(inst),row=document.createElement('div');
  row.className='equipment-slot';
  const header=document.createElement('div'),sl=document.createElement('div');
  header.className='equipment-slot-header';sl.className='equipment-slot-label';sl.textContent=label;header.append(sl);
  const info=document.createElement('div');info.className='equipment-slot-info';
  const nm=document.createElement('div');nm.className='equipment-slot-name';nm.textContent=item?item.name+' +'+inst.upgradeLevel+' ['+equipmentQualityName(inst.quality)+']':'尚未裝備';info.append(nm);
  if(item){
   const meta=document.createElement('div');meta.className='equipment-slot-bonus';
   meta.textContent=inst.durability+'/'+inst.maxDurability+' 耐久｜'+(inst.affixes.map(id=>equipmentAffixDefinitions[id]?.name||id).join('、')||'無詞綴')+'｜'+(formatEquipmentStats(equipmentInstanceStats(inst))||'無加成')+(inst.durability<=0?'｜已損壞':'');
   info.append(meta);
  }
  row.append(header,info);
  if(item){const actions=document.createElement('div');actions.className='equipment-slot-actions';const btn=document.createElement('button');btn.type='button';btn.dataset.equipAction='unequip';btn.dataset.slot=slot;btn.textContent='卸下裝備';actions.append(btn);row.append(actions);}
  equipmentRoot.append(row);
 });
}
function renderInventory(){
 inventoryRoot.replaceChildren();
 const equipped=new Set(Object.values(state.equipment).filter(Boolean));
 const stackEntries=[['health_potion',state.potions],...Object.entries(state.inventory).filter(([id,n])=>id!=='health_potion'&&n>0)].map(([itemId,count])=>{
  const item=itemDefinitions[itemId]||{name:itemId,category:'其他',description:'',sellable:false};
  const category=item.equipSlot||['武器','頭部','身體','手部','腳部','飾品'].includes(item.category)?'gear':item.category==='消耗品'||item.usable?'consumable':item.category==='素材'?'material':'other';
  return {itemId,count,item,category};
 });
 const gearEntries=state.equipmentInstances.filter(inst=>!equipped.has(inst.instanceId)).map(inst=>({inst,item:getEquipmentDefinition(inst),category:'gear'})).filter(entry=>entry.item);
 const entries=[...stackEntries,...gearEntries];
 const categories=[{id:'all',label:'全部'},{id:'gear',label:'裝備'},{id:'consumable',label:'消耗品'},{id:'material',label:'素材'},{id:'other',label:'其他'}];
 const counts={all:entries.reduce((sum,entry)=>sum+(entry.count||1),0)};
 categories.slice(1).forEach(category=>counts[category.id]=entries.filter(entry=>entry.category===category.id).reduce((sum,entry)=>sum+(entry.count||1),0));
 const tabs=document.createElement('div');tabs.className='inventory-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','背包物品分類');
 categories.forEach(category=>{
  const button=document.createElement('button');button.type='button';button.dataset.inventoryTab=category.id;button.className=activeInventoryTab===category.id?'active':'';
  button.setAttribute('aria-pressed',String(activeInventoryTab===category.id));button.textContent=category.label+' ('+counts[category.id]+')';tabs.append(button);
 });
 inventoryRoot.append(tabs);
 const list=document.createElement('div');list.className='inventory-items';
 const visible=activeInventoryTab==='all'?entries:entries.filter(entry=>entry.category===activeInventoryTab);
 const sortBar=document.createElement('div');sortBar.className='inventory-sort';
 const sortLabel=document.createElement('label');sortLabel.textContent='排序方式 ';
 const sortSelect=document.createElement('select');sortSelect.dataset.inventorySort='true';
 [['name','名稱'],['level','需求等級'],['quality','品質'],['power','素質總和']].forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;sortSelect.append(option);});
 sortSelect.value=activeInventorySort;sortLabel.append(sortSelect);sortBar.append(sortLabel);inventoryRoot.append(sortBar);
 const qualityOrder={common:0,uncommon:1,rare:2,epic:3,legendary:4,mythic:5};
 const equipmentPower=entry=>entry.inst?Object.values(equipmentInstanceStats(entry.inst)||{}).reduce((sum,value)=>sum+Math.max(0,Number(value)||0),0):0;
 visible.sort((a,b)=>{
  if(activeInventorySort==='level')return (Number(b.item.requiredLevel)||1)-(Number(a.item.requiredLevel)||1)||String(a.item.name).localeCompare(String(b.item.name),'zh-Hant');
  if(activeInventorySort==='quality')return (qualityOrder[b.inst?.quality]??-1)-(qualityOrder[a.inst?.quality]??-1)||String(a.item.name).localeCompare(String(b.item.name),'zh-Hant');
  if(activeInventorySort==='power')return equipmentPower(b)-equipmentPower(a)||String(a.item.name).localeCompare(String(b.item.name),'zh-Hant');
  return String(a.item.name).localeCompare(String(b.item.name),'zh-Hant');
 });
 visible.forEach(entry=>{
  const row=document.createElement('div');row.className='inventory-item';
  const info=document.createElement('div'),name=document.createElement('div');name.className='item-name';
  const actions=document.createElement('div');actions.className='item-actions';
  if(entry.inst){
   const inst=entry.inst,item=entry.item;
   name.textContent=item.name+' +'+inst.upgradeLevel+'｜'+equipmentQualityName(inst.quality);
   const meta=document.createElement('div');meta.className='item-meta';meta.textContent=(inst.affixes.map(id=>equipmentAffixDefinitions[id]?.name||id).join('、')||'無詞綴')+'｜耐久 '+inst.durability+'/'+inst.maxDurability+'｜'+formatEquipmentStats(equipmentInstanceStats(inst))+(inst.durability<=0?'｜已損壞':'');info.append(name,meta);
   const equippedId=state.equipment[item.equipSlot],equippedInst=equippedId?getEquipmentInstance(equippedId):null,equippedItem=equippedInst?getEquipmentDefinition(equippedInst):null;
   const comparison=document.createElement('div');comparison.className='item-meta equipment-comparison';
   if(equippedInst&&equippedInst.instanceId!==inst.instanceId){
    const nextStats=equipmentInstanceStats(inst)||{},oldStats=equipmentInstanceStats(equippedInst)||{};
    const labels={atk:'ATK',matk:'MATK',def:'DEF',mdef:'MDEF',hp:'HP',sp:'SP',mp:'MP',stab:'STAB',hack:'HACK',int:'INT',dex:'DEX',agi:'AGI',mr:'MR'};
    const deltas=Object.keys(labels).map(key=>({key,delta:(Number(nextStats[key])||0)-(Number(oldStats[key])||0)})).filter(x=>x.delta!==0);
    const heading=document.createElement('span');heading.className='equipment-comparison-heading';heading.textContent='相較目前 '+(equippedItem?equippedItem.name:'裝備')+'：';comparison.append(heading);
    if(deltas.length){deltas.forEach((entry,index)=>{if(index){comparison.append(document.createTextNode('、'));}const value=document.createElement('span');value.className=entry.delta>0?'stat-delta-positive':'stat-delta-negative';value.textContent=(entry.delta>0?'+':'')+entry.delta+' '+labels[entry.key];comparison.append(value);});}
    else comparison.append(document.createTextNode('素質相同'));
   }else comparison.textContent=equippedInst?'目前已裝備此個體':'此部位目前空缺';
   info.append(comparison);
   const btn=document.createElement('button');btn.type='button';btn.dataset.gearAction='equip';btn.dataset.instanceId=inst.instanceId;btn.textContent='裝備';btn.disabled=inst.durability<=0;actions.append(btn);
  }else{
   const {itemId,count,item}=entry;
   name.textContent=item.name+' ×'+count;
   const meta=document.createElement('div');meta.className='item-meta';meta.textContent=item.category+'｜'+item.description;info.append(name,meta);
   if(Boolean(item.potionType)||item.equipSlot){const btn=document.createElement('button');btn.type='button';btn.dataset.action=item.potionType?'use-potion':'convert-equipment';btn.dataset.itemId=itemId;btn.textContent=item.potionType?'使用':'轉換為裝備個體';const resourceCurrent=item.potionType==='HP'?getCurrentHp():item.potionType==='MP'?getCurrentMp():getCurrentSp();const resourceMax=item.potionType==='HP'?maxHp():item.potionType==='MP'?maxMp():maxSp();btn.disabled=item.potionType?(count<1||resourceCurrent>=resourceMax):state.equipmentInstances.length>=5000;name.dataset.potionType=item.potionType||'';actions.append(btn);}
  }
  row.append(info);if(actions.children.length)row.append(actions);list.append(row);
 });
 if(!visible.length){const empty=document.createElement('span');empty.className='empty';empty.textContent=entries.length?'此分類目前沒有物品。':'尚無物品。';list.append(empty);}
 inventoryRoot.append(list);
}
function renderCrafting(){
 craftingRoot.replaceChildren();
 craftingRecipes.forEach(recipe=>{
  const item=itemDefinitions[recipe.output];if(!item)return;
  const card=document.createElement('div');card.className='feature-card';
  const title=document.createElement('div');title.className='feature-title';
  const name=document.createElement('span');name.textContent=item.name;const lv=document.createElement('span');lv.textContent='Lv.'+recipe.level;title.append(name,lv);
  const meta=document.createElement('div');meta.className='feature-meta';
  const materialText=Object.entries(recipe.ingredients).map(([id,need])=>itemDefinitions[id].name+' '+safeInt(state.inventory[id],0,0,1000000)+'/'+need).join('、');
  meta.textContent=materialText+'；製作費 '+recipe.gold+' G；'+formatEquipmentStats(item.stats);
  const actions=document.createElement('div');actions.className='feature-actions';const button=document.createElement('button');button.type='button';button.textContent='製作';
  const enough=level()>=recipe.level&&state.gold>=recipe.gold&&Object.entries(recipe.ingredients).every(([id,need])=>safeInt(state.inventory[id],0,0,1000000)>=need);
  button.disabled=!enough;button.dataset.craftId=recipe.id;actions.append(button);card.append(title,meta,actions);craftingRoot.append(card);
 });
}
function questLocationLabel(quest){
 if(quest.targetMonsterId){const found=maps.filter(map=>map.foes.some(foe=>foe.id===quest.targetMonsterId)||(map.boss&&map.boss.id===quest.targetMonsterId));return found.length?found.map(map=>map.name).join('、'):'未配置地圖';}
 if(quest.type==='boss'&&quest.target==='any_boss')return '各地圖區域首領';
 return '';
}
function renderQuests(){
 refreshDailyQuestDay();questRoot.replaceChildren();
 const completed=questDefinitions.filter(q=>q.repeatable?dailyQuestCount(q.id)>0:state.completedQuestIds.includes(q.id));
 const active=questDefinitions.find(q=>q.id===state.activeQuestId);
 const available=questDefinitions.filter(q=>q.repeatable?dailyQuestCount(q.id)<q.dailyLimit:!state.completedQuestIds.includes(q.id));
 const inProgressCount=available.length;
 const completeCount=completed.length;
 const inTab=questTabs.querySelector('[data-quest-tab="inProgress"]'),doneTab=questTabs.querySelector('[data-quest-tab="complete"]');
 inTab.textContent='進行中 ('+inProgressCount+')';doneTab.textContent='完成 ('+completeCount+')';
 inTab.classList.toggle('active',activeQuestTab==='inProgress');doneTab.classList.toggle('active',activeQuestTab==='complete');
 inTab.setAttribute('aria-pressed',String(activeQuestTab==='inProgress'));doneTab.setAttribute('aria-pressed',String(activeQuestTab==='complete'));
 const visible=activeQuestTab==='complete'?completed:available;
 if(activeQuestTab==='inProgress'&&active){
  const card=document.createElement('div');card.className='feature-card quest-active-card';
  const title=document.createElement('div');title.className='feature-title';title.textContent='目前進行｜'+active.name;
  const meta=document.createElement('div');meta.className='feature-meta';meta.textContent=active.description+' 進度：'+state.questProgress+'/'+active.amount+'；獎勵 '+active.exp+' EXP、'+active.gold+' G。';
  card.append(title,meta);const location=questLocationLabel(active);if(location){const place=document.createElement('div');place.className='feature-meta quest-location';place.textContent='目標地點：'+location;card.append(place);}questRoot.append(card);
 }
 if(!visible.length){const empty=document.createElement('div');empty.className='feature-empty';empty.textContent=activeQuestTab==='complete'?'尚無已完成或今日額度已用盡的任務。':'目前沒有可接受的任務。';questRoot.append(empty);return;}
 visible.forEach(quest=>{
  if(activeQuestTab==='inProgress'&&active&&quest.id===active.id)return;
  const card=document.createElement('div');card.className='feature-card';
  const title=document.createElement('div');title.className='feature-title';title.textContent=quest.name;
  const meta=document.createElement('div');meta.className='feature-meta';
  const daily=quest.repeatable?dailyQuestCount(quest.id):0;
  meta.textContent=quest.description+' 獎勵：'+quest.exp+' EXP、'+quest.gold+' G。'+(quest.repeatable?' 今日完成：'+daily+'/'+quest.dailyLimit+'（台灣時間每日重置）':'');
  const location=questLocationLabel(quest);
  const actions=document.createElement('div');actions.className='feature-actions';const button=document.createElement('button');button.type='button';button.dataset.questId=quest.id;
  if(activeQuestTab==='complete'){button.textContent=quest.repeatable?(daily>=quest.dailyLimit?'今日額度已用盡':'今日完成 '+daily+'/'+quest.dailyLimit+' 次'):'已完成';button.disabled=true;}
  else {button.textContent=state.activeQuestId?'先完成目前任務':(quest.repeatable?'接受委託':'接受任務');button.disabled=Boolean(state.activeQuestId)||level()<(quest.requiredLevel||1);if(level()<(quest.requiredLevel||1)){button.textContent='需要 Lv.'+quest.requiredLevel;}}
  actions.append(button);card.append(title,meta);if(location){const place=document.createElement('div');place.className='feature-meta quest-location';place.textContent='目標地點：'+location;card.append(place);}card.append(actions);questRoot.append(card);
 });
}
function renderAchievements(){
 achievementRoot.replaceChildren();const unlocked=new Set(state.achievementsUnlocked);
 const completedCount=achievementDefinitions.filter(a=>unlocked.has(a.id)).length,incompleteCount=achievementDefinitions.length-completedCount;
 const incomplete=achievementTabs.querySelector('[data-achievement-tab="incomplete"]'),complete=achievementTabs.querySelector('[data-achievement-tab="complete"]');
 incomplete.textContent='未完成 ('+incompleteCount+')';complete.textContent='完成 ('+completedCount+')';
 incomplete.classList.toggle('active',activeAchievementTab==='incomplete');complete.classList.toggle('active',activeAchievementTab==='complete');
 incomplete.setAttribute('aria-pressed',String(activeAchievementTab==='incomplete'));complete.setAttribute('aria-pressed',String(activeAchievementTab==='complete'));
 const visible=achievementDefinitions.filter(a=>unlocked.has(a.id)===(activeAchievementTab==='complete'));
 if(!visible.length){const empty=document.createElement('div');empty.className='feature-empty';empty.textContent=activeAchievementTab==='complete'?'尚未完成任何成就。':'所有成就均已完成。';achievementRoot.append(empty);return;}
 visible.forEach(a=>{
  const done=unlocked.has(a.id),card=document.createElement('div');card.className='feature-card';
  const title=document.createElement('div');title.className='feature-title'+(done?' achievement-done':'');title.textContent=(done?'✓ ':'◇ ')+a.name;
  const meta=document.createElement('div');meta.className='feature-meta';meta.textContent=a.description+' 獎勵：'+a.reward+' G'+(done?'｜已完成':'｜尚未解鎖');card.append(title,meta);
  if(Number.isFinite(a.targetValue)&&typeof a.currentValue==='function'){
   const current=Math.max(0,Number(a.currentValue(state))||0),target=Math.max(1,a.targetValue),shown=Math.min(current,target),pct=Math.min(100,current/target*100);
   const progress=document.createElement('div');progress.className='achievement-progress-text';progress.textContent='進度：'+shown.toLocaleString()+' / '+target.toLocaleString()+'（'+Math.floor(pct)+'%）';
   const bar=document.createElement('div');bar.className='achievement-progress-bar';bar.setAttribute('role','progressbar');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(target));bar.setAttribute('aria-valuenow',String(shown));
   const fill=document.createElement('i');fill.style.width=pct+'%';bar.append(fill);card.append(progress,bar);
  }
  achievementRoot.append(card);
 });
}
function renderMaps(){
 const tabs=document.getElementById('mapLevelTabs');tabs.replaceChildren();
 MAP_BANDS.forEach((band,index)=>{
  const tab=document.createElement('button');tab.type='button';tab.dataset.mapBand=String(index);tab.className='map-level-tab'+(activeMapBand===index?' active':'');tab.textContent=band.label;tab.setAttribute('aria-pressed',String(activeMapBand===index));tabs.append(tab);
 });
 mapRoot.replaceChildren();
 const selectedBand=MAP_BANDS[activeMapBand]||MAP_BANDS[0];
 maps.filter(map=>selectedBand.mapIds.includes(map.id)).forEach(map=>{

  const locked=level()<map.requirement,button=document.createElement('button');button.type='button';button.dataset.mapId=map.id;button.className='map-option'+(state.map===map.id?' selected':'');button.disabled=locked;
  const title=document.createElement('span');title.className='map-title';const name=document.createElement('b');name.textContent=map.name;const tag=document.createElement('span');tag.className='map-status'+(locked?' lock':'');tag.textContent=locked?'Lv.'+map.requirement+' 開放':'可探索';title.append(name,tag);
  const meta=document.createElement('div');meta.className='map-meta';const levels=map.foes.map(foe=>foe.level);meta.textContent=map.foes.length+' 種魔物 · Lv.'+Math.min(...levels)+'–'+Math.max(...levels);
  const distribution=document.createElement('div');distribution.className='map-distribution';distribution.textContent='地圖分佈：'+map.foes.map(foe=>foe.name+' Lv.'+foe.level).join('、')+(map.boss?'；區域首領：'+map.boss.name+' Lv.'+map.boss.level:'');
  button.append(title,meta,distribution);mapRoot.append(button);
 });
}
function updateMapListState(){
 mapRoot.querySelectorAll('[data-map-id]').forEach(button=>{const map=maps.find(item=>item.id===button.dataset.mapId);if(!map)return;const locked=level()<map.requirement;button.disabled=locked;button.classList.toggle('selected',state.map===map.id);const tag=button.querySelector('.map-status');if(tag){tag.textContent=locked?'Lv.'+map.requirement+' 開放':'可探索';tag.classList.toggle('lock',locked);}});
}
function updateBossButton(){const map=currentMap(),boss=map.boss,foe=getCurrentFoe(),inBossFight=Boolean(foe&&foe.isBoss&&foe.id===(boss&&boss.id));updateBossButtonText(boss,inBossFight);}
function bindEvents(){
 inventoryRoot.addEventListener('change',event=>{if(event.target.matches('select[data-inventory-sort]')){activeInventorySort=event.target.value;renderInventory();}});
 inventoryRoot.addEventListener('click',event=>{const tab=event.target.closest('button[data-inventory-tab]');if(tab){activeInventoryTab=tab.dataset.inventoryTab;renderInventory();return;}const gear=event.target.closest('button[data-gear-action]');if(gear&&!gear.disabled){if(gear.dataset.gearAction==='equip')equipItem(gear.dataset.instanceId);save();render();return;}const button=event.target.closest('button[data-action]');if(!button||button.disabled)return;const action=button.dataset.action,itemId=button.dataset.itemId;if(action==='convert-equipment'){if(safeInt(state.inventory[itemId],0,0,1000000)>0&&addInventoryItem(itemId,1)){state.inventory[itemId]--;if(!state.inventory[itemId])delete state.inventory[itemId];save();render();}return;}if(action==='use-potion'){const item=itemDefinitions[itemId],legacy=itemId==='health_potion',owned=legacy?state.potions:safeInt(state.inventory[itemId],0,0,1000000);if(!item||!item.potionType||owned<1){toast('沒有可使用的生命藥水。');return;}const type=item.potionType,maximum=type==='HP'?maxHp():type==='MP'?maxMp():maxSp(),current=type==='HP'?getCurrentHp():type==='MP'?getCurrentMp():getCurrentSp();if(current>=maximum){toast(type+' 已滿，無須使用藥水。');return;}const actual=Math.min(Math.max(1,Math.round(maximum*(Number(item.restorePercent)||item.healPercent)/100)),maximum-current);if(type==='HP')setCurrentHp(current+actual);else if(type==='MP')setCurrentMp(current+actual);else setCurrentSp(current+actual);if(type==='HP')recordCombatMetric('healing',actual);if(legacy)state.potions--;else{state.inventory[itemId]=owned-1;if(!state.inventory[itemId])delete state.inventory[itemId];}setInventoryNeedsRender(true);toast(item.name+'生效，恢復 '+Math.floor(actual)+' '+type+'。');pushLog('使用'+item.name+'，恢復 '+Math.floor(actual)+' '+type+'。');}save();render();});
 equipmentRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-equip-action]');if(!button||button.disabled)return;if(button.dataset.equipAction==='unequip')unequipItem(button.dataset.slot);save();render();});
 questTabs.addEventListener('click',event=>{const button=event.target.closest('[data-quest-tab]');if(!button)return;activeQuestTab=button.dataset.questTab;renderQuests();});
 questRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-quest-id]');if(button&&!button.disabled)acceptQuest(button.dataset.questId);});
 achievementTabs.addEventListener('click',event=>{const button=event.target.closest('[data-achievement-tab]');if(!button)return;activeAchievementTab=button.dataset.achievementTab;renderAchievements();});
 craftingRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-craft-id]');if(button&&!button.disabled)craftItem(button.dataset.craftId);});
 const mapLevelTabs=document.getElementById('mapLevelTabs');mapLevelTabs.addEventListener('click',event=>{const tab=event.target.closest('button[data-map-band]');if(!tab)return;activeMapBand=safeInt(tab.dataset.mapBand,0,0,MAP_BANDS.length-1);renderMaps();});
 mapRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-map-id]');if(button&&!button.disabled)changeMapHandler(button.dataset.mapId);});
}
function bindGameEvents(h){
  const skillNavLink=document.querySelector('.skill-nav-link');
  if(skillNavLink)skillNavLink.addEventListener('click',event=>{event.preventDefault();classSkillPanel.open=true;classSkillPanel.scrollIntoView({behavior:'smooth',block:'start'});});
 document.getElementById('enterCharacterSelection').addEventListener('click',h.enterCharacterSelection);
 document.getElementById('backToStart').addEventListener('click',h.backToStart);
 document.getElementById('startingTypeChoice').addEventListener('change',event=>h.startingTypeChange(Number(event.target.value)));
 document.getElementById('confirmCharacter').addEventListener('click',h.confirmCharacter);
 document.getElementById('exportSaveButton').addEventListener('click',h.exportSave);
 document.getElementById('importSaveButton').addEventListener('click',()=>document.getElementById('importSaveInput').click());
 document.getElementById('importSaveInput').addEventListener('change',h.importSave);
 document.getElementById('toggleBattle').addEventListener('click',h.toggleBattle);
 document.getElementById('manualAttack').addEventListener('click',h.manualAttack);
 skillSelectElement.addEventListener('change',event=>h.skillChange(event.target.value));
 document.querySelectorAll('[data-stat]').forEach(button=>button.addEventListener('click',()=>h.allocateStat(button.dataset.stat)));
 classSkillPanel.addEventListener('click',event=>{
  const target=event.target.closest('button');if(!target)return;
  if(target.dataset.saveRecovery==='restore')restoreClassProgress();
  else if(target.dataset.saveRecovery==='discard')discardClassRecovery();
  else if(target.dataset.classId)h.selectClass(target.dataset.classId);
  else if(target.dataset.skillReset)resetClassTree();
  else if(target.dataset.skillToggle){const card=target.closest('.skill-tree-node'),expanded=card&&!card.classList.contains('expanded');if(card){card.classList.toggle('expanded',expanded);target.setAttribute('aria-expanded',String(expanded));}}
  else if(target.dataset.skillDetail){const detail=classSkillPanel.querySelector('[data-skill-detail-panel="'+target.dataset.skillDetail+'"]');if(detail){detail.hidden=!detail.hidden;target.setAttribute('aria-expanded',String(!detail.hidden));target.textContent=detail.hidden?'技能詳情':'收合詳情';}}
  else if(target.dataset.buildSelect)h.switchBuild(target.dataset.buildSelect);
  else if(target.dataset.buildSkill)h.toggleBuildSkill(target.dataset.buildSkill);
  else if(target.dataset.skillMove)h.moveBuildSkill(target.dataset.skillMove,target.dataset.direction);
  else if(target.dataset.skillBranch){activeSkillBranch=target.dataset.skillBranch;renderSkillTree();}
  else if(target.dataset.talentBranch){activeTalentBranch=target.dataset.talentBranch;renderSkillTree();}
  else if(target.dataset.talentToggle){const card=target.closest('.skill-tree-node'),expanded=card&&!card.classList.contains('expanded');if(card){card.classList.toggle('expanded',expanded);target.setAttribute('aria-expanded',String(expanded));}}
  else if(target.dataset.talentReset)resetCharacterTalentTree();
 });
}
return Object.freeze({showScreen,renderCharacterChoices,renderStartingPreview,renderGame,renderSkillTree,renderEquipment,renderInventory,renderCrafting,renderQuests,renderAchievements,renderMaps,updateMapListState,updateBossButton,bindEvents,bindGameEvents});
}
g.TalesWeaverUIController=Object.freeze({create});
})(window);
