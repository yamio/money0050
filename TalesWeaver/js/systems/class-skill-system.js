(function(root){
'use strict';
const TYPES=new Set(['active','chain','ultimate']);
const EFFECTS=new Set(['damage','multi_hit','execute','drain_strike','heal_strike','guard_strike','apply_status']);
function create(config={}){
 const rows=Array.isArray(config.skills)?config.skills:[],tree=config.skillTreeSystem,skills=Object.create(null),byNode=Object.create(null);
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
   !Number.isFinite(number('effect_value'))||number('effect_value')<0||number('effect_value')>1||(effect==='apply_status'&&(!String(row.status_type||'').trim()||!Number.isFinite(number('status_duration_ms'))||number('status_duration_ms')<=0))){
   throw new Error('class_skills.csv 技能資料無效或重複：'+(id||'empty'));
  }
  const skill=Object.freeze({id,classId,nodeId,name:String(row.name||id),type:row.skill_type,resourceType:resource,
   resourceCost:number('resource_cost'),powerMultiplier:number('power_multiplier'),perRankMultiplier:number('per_rank_multiplier'),
   intScaling:number('int_scaling')||0,hitCount:number('hit_count'),cooldownTurns:number('cooldown_turns'),
   effectType:effect,effectValue:number('effect_value'),statusType:String(row.status_type||'').trim(),statusDurationMs:number('status_duration_ms')||0,priority:number('priority')||0,description:String(row.description||'')});
  skills[id]=skill;byNode[nodeId]=skill;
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
 return Object.freeze({skills:Object.freeze(skills),byNode:Object.freeze(byNode),select,selectChain,commit,getSkill});
}
root.TalesWeaverClassSkillSystem=Object.freeze({create});
})(window);
