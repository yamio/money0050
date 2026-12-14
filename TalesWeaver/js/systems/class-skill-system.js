(function(root){
'use strict';
const TYPES=new Set(['active','chain','ultimate']);
const EFFECTS=new Set(['damage','multi_hit','execute','drain_strike','heal_strike','guard_strike','shield_strike','freeze_strike','trap_deploy','trap_poison']);
const EFFECT_TRIGGERS=new Set(['before_damage','on_cast','after_damage','on_trap_trigger']);
const EFFECT_TARGETS=new Set(['self','enemy','ally','party']);
const EFFECT_KINDS=new Set(['execute_bonus','guard_reduction','heal_max_hp','lifesteal','deploy_trap','apply_status','shield_absorb','cleanse_status','evade_chance','counter_damage','reflect_damage','restore_resource','charge_next_attack','combo_hit_bonus']);
const EFFECT_COMPATIBILITY=Object.freeze({
 execute_bonus:{before_damage:['enemy']},
 guard_reduction:{on_cast:['self']},
 heal_max_hp:{on_cast:['self']},
 lifesteal:{after_damage:['self']},
 deploy_trap:{on_cast:['enemy']},
 apply_status:{on_cast:['self','enemy'],after_damage:['self','enemy'],on_trap_trigger:['enemy']},
 shield_absorb:{on_cast:['self']},
 cleanse_status:{on_cast:['self','enemy']},
 evade_chance:{on_cast:['self']},
 counter_damage:{on_cast:['self']},
 reflect_damage:{on_cast:['self']},
 restore_resource:{on_cast:['self']},
 charge_next_attack:{on_cast:['self']},
 combo_hit_bonus:{on_cast:['self']}
});
const LEGACY_EFFECT_KIND=Object.freeze({execute:'execute_bonus',guard_strike:'guard_reduction',shield_strike:'shield_absorb',freeze_strike:'apply_status',heal_strike:'heal_max_hp',drain_strike:'lifesteal',trap_deploy:'deploy_trap',trap_poison:'apply_status'});
function create(config={}){
 const rows=Array.isArray(config.skills)?config.skills:[],effectRows=Array.isArray(config.effects)?config.effects:[],tree=config.skillTreeSystem,skills=Object.create(null),byNode=Object.create(null),effects=Object.create(null);
 if(!tree||!tree.nodes)throw new Error('職業技能系統缺少技能樹定義。');
 for(const row of rows){
  const id=String(row.skill_id||'').trim(),classId=String(row.class_id||'').trim(),nodeId=String(row.node_id||'').trim();
  const resource=String(row.resource_type||'').toUpperCase(),effect=String(row.effect_type||'');
  const number=k=>Number(row[k]);
  if(!id||skills[id]||!tree.classes[classId]||!tree.nodes[nodeId]||tree.nodes[nodeId].classId!==classId||
   tree.nodes[nodeId].type!==row.skill_type||!TYPES.has(row.skill_type)||!['SP','MP'].includes(resource)||
   !EFFECTS.has(effect)||!Number.isFinite(number('resource_cost'))||number('resource_cost')<0||
   !Number.isFinite(number('power_multiplier'))||number('power_multiplier')<=0||
   !Number.isFinite(number('per_rank_multiplier'))||number('per_rank_multiplier')<0||
   !Number.isSafeInteger(number('hit_count'))||number('hit_count')<1||number('hit_count')>10||
   !Number.isSafeInteger(number('cooldown_turns'))||number('cooldown_turns')<1||
   !Number.isFinite(number('effect_value'))||number('effect_value')<0||number('effect_value')>1){
   throw new Error('class_skills.csv 技能資料無效或重複：'+(id||'empty'));
  }
  const skill={id,classId,nodeId,name:String(row.name||id),type:row.skill_type,resourceType:resource,
   resourceCost:number('resource_cost'),powerMultiplier:number('power_multiplier'),perRankMultiplier:number('per_rank_multiplier'),
   intScaling:number('int_scaling')||0,hitCount:number('hit_count'),cooldownTurns:number('cooldown_turns'),
   effectType:effect,effectValue:number('effect_value'),priority:number('priority')||0,description:String(row.description||''),effects:[]};
  skills[id]=skill;byNode[nodeId]=skill;
 }
 for(const row of effectRows){
  const id=String(row.effect_id||'').trim(),skillId=String(row.skill_id||'').trim();
  const trigger=String(row.trigger||''),type=String(row.effect_type||''),target=String(row.target||'');
  const number=k=>Number(row[k]||0);
  const value=number('value'),perRank=number('per_rank_value'),durationMs=number('duration_ms'),durationTurns=number('duration_turns');
  const tickIntervalMs=number('tick_interval_ms'),tickDamageScale=number('tick_damage_scale'),chance=number('chance'),stackLimit=number('stack_limit');
  if(!id||effects[id]||!skills[skillId]||!EFFECT_TRIGGERS.has(trigger)||!EFFECT_KINDS.has(type)||!EFFECT_TARGETS.has(target)||
   !Number.isFinite(value)||value<0||!Number.isFinite(perRank)||perRank<0||
   !Number.isFinite(durationMs)||durationMs<0||!Number.isFinite(durationTurns)||durationTurns<0||
   !Number.isFinite(tickIntervalMs)||tickIntervalMs<0||!Number.isFinite(tickDamageScale)||tickDamageScale<0||
   !Number.isFinite(chance)||chance<0||chance>1||!Number.isSafeInteger(stackLimit)||stackLimit<1||stackLimit>20||!(EFFECT_COMPATIBILITY[type]&&Array.isArray(EFFECT_COMPATIBILITY[type][trigger])&&EFFECT_COMPATIBILITY[type][trigger].includes(target))){
   throw new Error('class_skill_effects.csv 效果資料無效、重複或引用不存在技能：'+(id||'empty'));
  }
  const effect=Object.freeze({id,skillId,trigger,type,target,value,perRankValue:perRank,durationMs,durationTurns,
   tickIntervalMs,tickDamageScale,chance,stackLimit,condition:String(row.condition||''),description:String(row.description||'')});
  effects[id]=effect;skills[skillId].effects.push(effect);
 }
 for(const skill of Object.values(skills)){
  const expectedEffect=LEGACY_EFFECT_KIND[skill.effectType];
  if(expectedEffect&&!skill.effects.some(effect=>effect.type===expectedEffect)){
   throw new Error('class_skill_effects.csv 缺少技能效果定義：'+skill.id+' ('+expectedEffect+')');
  }
  skill.effects=Object.freeze(skill.effects.slice());Object.freeze(skill);
 }
 const expected=Object.values(tree.nodes).filter(n=>TYPES.has(n.type)).length;
 if(Object.keys(skills).length!==expected)throw new Error('class_skills.csv 必須完整定義所有主動、連鎖及終極技能：預期 '+expected+'，實際 '+Object.keys(skills).length);
 for(const node of Object.values(tree.nodes)){
  if(TYPES.has(node.type)&&(!node.skillId||!byNode[node.id]||node.skillId!==byNode[node.id].id))throw new Error('技能樹節點未正確連結職業技能：'+node.id);
  if(!TYPES.has(node.type)&&node.skillId)throw new Error('被動節點不可連結主動技能：'+node.id);
 }
 function select(progress,cooldowns={},turn=0){
  if(!progress||!progress.activeClassId)return null;
  const classId=progress.activeClassId,data=progress.classProgress&&progress.classProgress[classId];
  if(!data||!data.nodeRanks)return null;
  const build=(Array.isArray(data.builds)?data.builds:[]).find(item=>item&&item.buildId===data.activeBuildId);
  const configured=Boolean(build&&build.activeSkillsConfigured);
  const order=build&&Array.isArray(build.activeSkills)?build.activeSkills:[];
  const available=Object.values(byNode).filter(skill=>skill.classId===classId&&skill.type!=='chain'&&(Number(data.nodeRanks[skill.nodeId])||0)>0&&
   (Number(cooldowns[skill.id])||0)<=turn&&(!configured||order.includes(skill.id)));
  available.sort((a,b)=>configured?order.indexOf(a.id)-order.indexOf(b.id):(b.priority-a.priority||a.id.localeCompare(b.id)));
  if(!available.length)return null;
  const skill=available[0],rank=Number(data.nodeRanks[skill.nodeId])||1;
  return Object.freeze({...skill,rank,effectivePower:skill.powerMultiplier+skill.perRankMultiplier*(rank-1)});
 }
 function selectChain(progress,sourceSkillId,cooldowns={},turn=0){
  if(!progress||!progress.activeClassId)return null;
  const source=skills[sourceSkillId];
  if(!source||source.type==='chain')return null;
  const classId=progress.activeClassId,data=progress.classProgress&&progress.classProgress[classId];
  if(!data||!data.nodeRanks)return null;
  const build=(Array.isArray(data.builds)?data.builds:[]).find(item=>item&&item.buildId===data.activeBuildId);
  const configured=Boolean(build&&build.activeSkillsConfigured),order=build&&Array.isArray(build.activeSkills)?build.activeSkills:[];
  const candidates=Object.values(byNode).filter(skill=>{
   const node=tree.nodes[skill.nodeId];
   let triggerNode=node&&node.prerequisiteNodeId?tree.nodes[node.prerequisiteNodeId]:null;
   while(triggerNode&&!triggerNode.skillId&&triggerNode.prerequisiteNodeId)triggerNode=tree.nodes[triggerNode.prerequisiteNodeId];
   return skill.classId===classId&&skill.type==='chain'&&triggerNode&&triggerNode.id===source.nodeId&&
    (Number(data.nodeRanks[skill.nodeId])||0)>0&&(Number(data.nodeRanks[triggerNode.id])||0)>0&&(Number(cooldowns[skill.id])||0)<=turn&&(!configured||order.includes(skill.id));
  });
  candidates.sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
  if(!candidates.length)return null;
  const skill=candidates[0],rank=Number(data.nodeRanks[skill.nodeId])||1;
  return Object.freeze({...skill,rank,effectivePower:skill.powerMultiplier+skill.perRankMultiplier*(rank-1)});
 }
 function commit(skill,cooldowns={},turn=0){
  const next={...cooldowns};if(skill&&skills[skill.id])next[skill.id]=turn+skills[skill.id].cooldownTurns;return next;
 }
 function getSkill(id){return skills[id]||null;}
 function getEffects(id,trigger){const skill=skills[id];if(!skill)return[];return trigger?skill.effects.filter(effect=>effect.trigger===trigger):skill.effects;}
 return Object.freeze({skills:Object.freeze(skills),byNode:Object.freeze(byNode),effects:Object.freeze(effects),select,selectChain,commit,getSkill,getEffects});
}
root.TalesWeaverClassSkillSystem=Object.freeze({create});
})(window);
