(function(root){
'use strict';
const TARGETS=new Set(['hp','sp','mp','atk','matk','def','mdef','stab','hack','int','dex','agi','mr','critPct','evasionPct','accuracyPct','attackSpeedPct','damageReductionPct']);
function create(config={}){
 const rows=Array.isArray(config.effects)?config.effects:[],tree=config.skillTreeSystem;
 if(!tree||!tree.nodes||!tree.talents)throw new Error('技能效果系統缺少技能樹定義。');
 const effects=Object.create(null);
 for(const row of rows){
  const id=String(row.effect_id||'').trim(),type=String(row.effect_type||'').trim(),target=String(row.target||'').trim();
  const base=Number(row.base_value),per=Number(row.per_rank_value),cap=Number(row.max_value);
  if(!id||effects[id]||type!=='stat_flat'||!TARGETS.has(target)||!Number.isFinite(base)||!Number.isFinite(per)||per<0||!Number.isFinite(cap)||cap<0)throw new Error('skill_effects.csv 效果定義無效或重複：'+(id||'empty'));
  effects[id]=Object.freeze({id,type,target,baseValue:base,perRankValue:per,maxValue:cap});
 }
 for(const n of Object.values(tree.nodes))if(n.effectId&&!effects[n.effectId])throw new Error('技能節點引用不存在效果：'+n.id);
 for(const t of Object.values(tree.talents))if(t.effectId&&!effects[t.effectId])throw new Error('角色天賦引用不存在效果：'+t.id);
 function add(out,id,rank){const e=effects[id];if(!e||rank<=0)return;out[e.target]=(out[e.target]||0)+Math.min(e.maxValue,e.baseValue+e.perRankValue*rank);}
 function getBonuses(progress){
  const out=Object.create(null);if(!progress||typeof progress!=='object')return out;
  const classId=progress.activeClassId,data=classId&&progress.classProgress&&progress.classProgress[classId];
  const activeBuild=data&&Array.isArray(data.builds)?data.builds.find(build=>build&&build.buildId===data.activeBuildId):null;
  const enabledPassives=new Set(activeBuild&&Array.isArray(activeBuild.passiveSkills)?activeBuild.passiveSkills:[]);
  if(data&&data.nodeRanks)for(const [id,rank] of Object.entries(data.nodeRanks)){const n=tree.nodes[id];if(n&&n.classId===classId&&n.type==='passive'&&enabledPassives.has(id))add(out,n.effectId,Number(rank)||0);}
  const tp=progress.characterTalentProgress;
  if(tp&&tp.characterId===progress.characterId&&tp.nodeRanks)for(const [id,rank] of Object.entries(tp.nodeRanks)){const t=tree.talents[id];if(t&&t.characterId===progress.characterId)add(out,t.effectId,Number(rank)||0);}
  return out;
 }
 return Object.freeze({effects:Object.freeze(effects),getBonuses});
}
root.TalesWeaverSkillEffectSystem=Object.freeze({create});
})(window);
