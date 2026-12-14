(function(root){
'use strict';
const STAT_TARGETS=new Set(['hp','sp','mp','atk','matk','def','mdef','stab','hack','int','dex','agi','mr','critPct','evasionPct','accuracyPct','attackSpeedPct','damageReductionPct']);
const STATUS_TYPES=new Set(['bleed_dot','burn_dot','poison_dot','stun','bind','silence','fear']);
const EFFECT_TYPES=new Set(['stat_flat','damage_bonus','damage_reduction','next_skill_bonus','resource_restore','apply_status','counter_damage','heal','heal_bonus','shield_absorb']);
const TRIGGERS=new Set(['always','before_skill_damage','before_damage_taken','on_skill_hit','on_critical','on_kill','on_damage_taken','on_dodge','on_status_applied','on_trap_trigger','before_heal','on_heal','on_counter','on_shield_gain']);
const TRIGGER_COMPATIBILITY={
 stat_flat:new Set(['always']),damage_bonus:new Set(['before_skill_damage']),damage_reduction:new Set(['before_damage_taken']),
 next_skill_bonus:new Set(['on_critical','on_dodge','on_heal','on_counter']),
 resource_restore:new Set(['on_critical','on_kill','on_damage_taken','on_dodge','on_status_applied','on_trap_trigger','on_heal','on_skill_hit']),
 apply_status:new Set(['on_skill_hit','on_trap_trigger']),counter_damage:new Set(['on_damage_taken','on_dodge']),
 heal:new Set(['on_critical','on_kill']),heal_bonus:new Set(['before_heal']),shield_absorb:new Set(['on_shield_gain','on_heal'])
};
function validCondition(condition){
 if(['always','target_is_boss','guard_active','shield_active'].includes(condition))return true;
 if(/^player_hp_pct_lte:(?:100|\\d{1,2})(?:\\.\\d+)?$/.test(condition))return true;
 if(/^target_hp_pct_(?:lte|gte):(?:100|\\d{1,2})(?:\\.\\d+)?$/.test(condition))return true;
 if(/^skill_hit_count_gte:\\d+$/.test(condition))return true;
 const status=condition.match(/^target_status:([a-z_]+)$/);
 return Boolean(status&&(status[1]==='any_control'||STATUS_TYPES.has(status[1])));
}

function number(value,fallback=0){const n=Number(value);return Number.isFinite(n)?n:fallback;}
function clamp(value,min,max){return Math.max(min,Math.min(max,value));}
function create(config={}){
 const rows=Array.isArray(config.effects)?config.effects:[],tree=config.skillTreeSystem;
 if(!tree||!tree.nodes||!tree.talents)throw new Error('技能效果系統缺少技能樹定義。');
 const effects=Object.create(null),cooldowns=Object.create(null);let turn=0;
 for(const row of rows){
  const id=String(row.effect_id||'').trim(),type=String(row.effect_type||'').trim(),target=String(row.target||'').trim();
  const base=number(row.base_value,NaN),per=number(row.per_rank_value,NaN),cap=number(row.max_value,NaN);
  const trigger=String(row.trigger||'always').trim(),chance=number(row.chance,1),chancePerRank=number(row.chance_per_rank,0);
  const condition=String(row.condition||'always').trim(),cooldownTurns=number(row.cooldown_turns,0);
  const statusType=String(row.status_type||'').trim(),durationMs=number(row.duration_ms,0),durationTurns=number(row.duration_turns,1);
  const targetValid=type==='stat_flat'?STAT_TARGETS.has(target):
   type==='damage_bonus'?target==='outgoing_damage':
   type==='damage_reduction'?target==='incoming_damage':
   type==='next_skill_bonus'?target==='next_skill_damage':
   type==='resource_restore'?['hp','sp','mp'].includes(target):
   type==='apply_status'?target==='enemy'&&STATUS_TYPES.has(statusType):
   type==='counter_damage'?target==='enemy':
   type==='heal'?target==='hp':
   type==='heal_bonus'?target==='healing':
   type==='shield_absorb'?target==='self':false;
  if(!id||effects[id]||!EFFECT_TYPES.has(type)||!targetValid||!Number.isFinite(base)||!Number.isFinite(per)||per<0||
    !Number.isFinite(cap)||cap<0||!TRIGGERS.has(trigger)||!TRIGGER_COMPATIBILITY[type].has(trigger)||!validCondition(condition)||chance<0||chance>1||chancePerRank<0||chancePerRank>1||
    cooldownTurns<0||cooldownTurns>100||durationMs<0||(type==='shield_absorb'&&durationTurns<1)||
    (type==='apply_status'&&durationMs<=0)||
    (type==='stat_flat'&&trigger!=='always')||
    (type!=='stat_flat'&&trigger==='always')){
   throw new Error('skill_effects.csv 效果定義無效或重複：'+(id||'empty'));
  }
  effects[id]=Object.freeze({id,type,target,baseValue:base,perRankValue:per,maxValue:cap,trigger,chance,chancePerRank,condition,
   cooldownTurns,statusType,durationMs,durationTurns});
 }
 for(const n of Object.values(tree.nodes))if(n.effectId&&!effects[n.effectId])throw new Error('技能節點引用不存在效果：'+n.id);
 for(const t of Object.values(tree.talents))if(t.effectId&&!effects[t.effectId])throw new Error('角色天賦引用不存在效果：'+t.id);
 function activeClassData(progress){
  const classId=progress&&progress.activeClassId,data=classId&&progress.classProgress&&progress.classProgress[classId];
  const build=data&&Array.isArray(data.builds)?data.builds.find(item=>item&&item.buildId===data.activeBuildId):null;
  return{classId,data,build};
 }
 function activePassives(progress){
  const {classId,data,build}=activeClassData(progress);if(!classId||!data||!build)return[];
  const selected=new Set(Array.isArray(build.passiveSkills)?build.passiveSkills:[]);
  return Object.entries(data.nodeRanks||{}).flatMap(([id,rank])=>{
   const node=tree.nodes[id],effect=node&&effects[node.effectId],r=Math.max(0,Math.floor(number(rank)));
   return node&&node.classId===classId&&node.type==='passive'&&selected.has(id)&&r>0&&effect
    ?[{...effect,rank:r,nodeId:id,value:Math.min(effect.maxValue,effect.baseValue+effect.perRankValue*r)}]:[];
  });
 }
 function getBonuses(progress){
  const out=Object.create(null);if(!progress||typeof progress!=='object')return out;
  const {classId,data,build}=activeClassData(progress);
  const enabled=new Set(build&&Array.isArray(build.passiveSkills)?build.passiveSkills:[]);
  if(data&&data.nodeRanks)for(const[id,rank]of Object.entries(data.nodeRanks)){
   const node=tree.nodes[id];if(node&&node.classId===classId&&node.type==='passive'&&enabled.has(id)){
    const effect=effects[node.effectId];if(effect&&effect.type==='stat_flat'&&rank>0)add(out,effect,Number(rank)||0);
   }
  }
  const talentProgress=progress.characterTalentProgress;
  if(talentProgress&&talentProgress.characterId===progress.characterId&&talentProgress.nodeRanks){
   for(const[id,rank]of Object.entries(talentProgress.nodeRanks)){
    const talent=tree.talents[id];if(talent&&talent.characterId===progress.characterId){
     const effect=effects[talent.effectId];if(effect&&effect.type==='stat_flat')add(out,effect,Number(rank)||0);
    }
   }
  }
  return out;
 }
 function add(out,effect,rank){if(!effect||rank<=0)return;out[effect.target]=(out[effect.target]||0)+Math.min(effect.maxValue,effect.baseValue+effect.perRankValue*rank);}
 function conditionMatches(condition,context={}){
  if(!condition||condition==='always')return true;
  let match=condition.match(/^player_hp_pct_lte:(\d+(?:\.\d+)?)$/);if(match)return number(context.playerHpPct,100)<=Number(match[1]);
  match=condition.match(/^target_hp_pct_lte:(\d+(?:\.\d+)?)$/);if(match)return number(context.targetHpPct,100)<=Number(match[1]);
  match=condition.match(/^target_hp_pct_gte:(\d+(?:\.\d+)?)$/);if(match)return number(context.targetHpPct,0)>=Number(match[1]);
  match=condition.match(/^skill_hit_count_gte:(\d+)$/);if(match)return number(context.skillHitCount,1)>=Number(match[1]);
  match=condition.match(/^target_status:([a-z_]+)$/);
  if(match){const statuses=new Set(Array.isArray(context.targetStatuses)?context.targetStatuses:[]);
   return match[1]==='any_control'?['stun','bind','fear','silence'].some(type=>statuses.has(type)):statuses.has(match[1]);}
  if(condition==='target_is_boss')return context.targetIsBoss===true;
  if(condition==='guard_active')return context.guardActive===true;
  if(condition==='shield_active')return context.shieldActive===true;
  return false;
 }
 function resolvePassives(progress,trigger,context={}){
  const out=[];
  for(const effect of activePassives(progress)){
   if(effect.type==='stat_flat'||effect.trigger!==trigger||!conditionMatches(effect.condition,context))continue;
   if(number(cooldowns[effect.id],-1)>turn)continue;
   const procChance=clamp(effect.chance+effect.chancePerRank*effect.rank,0,1);
   if(procChance<1&&Math.random()>=procChance)continue;
   if(effect.cooldownTurns>0)cooldowns[effect.id]=turn+effect.cooldownTurns;
   out.push(effect);
  }
  return out;
 }
 function advanceTurn(){turn+=1;return turn;}
 function resetEncounter(){turn=0;Object.keys(cooldowns).forEach(id=>delete cooldowns[id]);}
 return Object.freeze({effects:Object.freeze(effects),getBonuses,getActivePassives:activePassives,resolvePassives,advanceTurn,resetEncounter});
}
root.TalesWeaverSkillEffectSystem=Object.freeze({create});
})(window);
