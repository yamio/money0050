'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../js/systems/ui-controller.js','utf8');

class FakeElement {
 constructor(dataset={}) {
  this.dataset=dataset;this.children=[];this.handlers={};this.attributes={};this.style={};
  this.className='';this.textContent='';this.disabled=false;this.hidden=false;this.value='';
  this.classList={toggle:()=>{},add:()=>{},remove:()=>{}};
 }
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=[...nodes];}
 setAttribute(k,v){this.attributes[k]=String(v);}
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
 click(){if(this.disabled)return;for(const fn of this.handlers.click||[])fn({target:this,currentTarget:this,preventDefault(){},stopPropagation(){}});}
 querySelector(selector){
  const match=selector.match(/data-skill-detail-panel="([^"]+)"/);
  if(match)return this.find(node=>node.dataset&&node.dataset.skillDetailPanel===match[1]);
  return null;
 }
 querySelectorAll(){return [];}
 closest(){return this;}
 find(predicate){if(predicate(this))return this;for(const child of this.children){if(child&&typeof child.find==='function'){const found=child.find(predicate);if(found)return found;}}return null;}
}
const ids=['classChoiceList','classMasterySummary','skillBranchTabs','skillNodeList','skillBuildSummary','characterTalentSummary'];
const roots=Object.fromEntries(ids.map(id=>[id,new FakeElement()]));
const classSkillPanel=new FakeElement();
const document={
 createElement:()=>new FakeElement(),
 getElementById:id=>roots[id]||(roots[id]=new FakeElement()),
 querySelector:()=>null,
 querySelectorAll:()=>[]
};
const progress={
 characterId:'boris',activeClassId:null,
 classProgress:{swordsman:{masteryLevel:10,masteryExp:0,skillPoints:3,nodeRanks:{},builds:[{buildId:'build_1',name:'配置一',activeSkills:[],activeSkillsConfigured:false,passiveSkills:[]},{buildId:'build_2',name:'配置二',activeSkills:[],activeSkillsConfigured:false,passiveSkills:[]}],activeBuildId:'build_1'}},
 characterTalentProgress:{points:0}
};
const talentNode={id:'boris_talent_a_01',characterId:'boris',branchId:'a',name:'劍士之魂基礎',maxRank:3,pointCost:1,requiredCharacterLevel:1,prerequisiteTalentId:null,effectId:null,description:'測試角色天賦'};
progress.characterTalentProgress={points:1,earnedPoints:1,nodeRanks:{}};
const node={id:'sw_core_01',name:'基本斬擊',classId:'swordsman',branchId:'core',type:'active',maxRank:5,requiredMasteryLevel:1,pointCost:1,prerequisiteNodeId:null,exclusiveGroup:null,effectId:null};
const passiveNode={id:'sw_passive_01',name:'被動測試',classId:'swordsman',branchId:'core',type:'passive',maxRank:5,requiredMasteryLevel:1,pointCost:1,prerequisiteNodeId:null,exclusiveGroup:null,effectId:'eff_test_passive',description:'被動測試：技能命中時有 5%／Rank 機率施加流血 3 秒。'};
const branchNodeA={id:'sw_a_01',name:'猛攻測試',classId:'swordsman',branchId:'a',type:'active',maxRank:5,requiredMasteryLevel:2,pointCost:1,prerequisiteNodeId:node.id,prerequisiteRank:1,exclusiveGroup:null,effectId:null};
const branchNodeB={id:'sw_b_01',name:'防禦測試',classId:'swordsman',branchId:'b',type:'passive',maxRank:5,requiredMasteryLevel:2,pointCost:1,prerequisiteNodeId:node.id,prerequisiteRank:1,exclusiveGroup:null,effectId:null};
const calls=[];
const classes={swordsman:{id:'swordsman',name:'劍士',role:'近戰輸出',masteryCap:100,branchAName:'猛攻',branchBName:'防禦'}};
const skillTreeSystem={
 classes,nodes:{[node.id]:node,[passiveNode.id]:passiveNode,[branchNodeA.id]:branchNodeA,[branchNodeB.id]:branchNodeB},nodesByClass:{swordsman:[node,passiveNode,branchNodeA,branchNodeB]},talents:{[talentNode.id]:talentNode},talentsByCharacter:{boris:[talentNode]},
 masteryExpRequired:()=>100,
 canInvest:(p,c,n)=>({ok:true,reason:''}),canInvestTalent:(p,l,id)=>({ok:true,reason:''})
};
const testSkill={id:'slash_1',classId:'swordsman',nodeId:node.id,name:'基本斬擊',type:'active',resourceType:'SP',resourceCost:2,cooldownTurns:1,hitCount:1,powerMultiplier:1.5,perRankMultiplier:.2,intScaling:0,effectValue:0,effectType:'damage',priority:10,effects:[{id:'slash_execute',type:'execute_bonus',trigger:'before_damage',target:'enemy',value:.2,perRankValue:.05,chance:1,condition:'target_hp_pct_lte:30',description:'斬殺增傷 20%'},{id:'slash_burn',type:'apply_status',trigger:'after_damage',target:'enemy',value:.2,perRankValue:.05,durationMs:2500,chance:.25,stackLimit:2,condition:'always',description:'附加灼傷 2.5 秒'}]};
const classSkillSystem={skills:{slash_1:testSkill},byNode:{[node.id]:testSkill}};
const skillEffectSystem={effects:{eff_test_passive:{id:'eff_test_passive',type:'apply_status',target:'enemy',baseValue:0,perRankValue:.005,maxValue:.025,trigger:'on_skill_hit',chance:0,chancePerRank:.05,condition:'always',cooldownTurns:1,statusType:'bleed_dot',durationMs:3000,durationTurns:0}}};
classSkillPanel.append(...Object.values(roots));
const ctx={window:{},document,Math,Number,Object,String,Set};
vm.createContext(ctx);vm.runInContext(source,ctx);
const ui=ctx.window.TalesWeaverUIController.create({
 document,$:id=>document.getElementById(id),skillSelectElement:new FakeElement(),skillsById:{},characters:{},equipmentRoot:new FakeElement(),inventoryRoot:new FakeElement(),craftingRoot:new FakeElement(),questRoot:new FakeElement(),questTabs:new FakeElement(),achievementRoot:new FakeElement(),achievementTabs:new FakeElement(),mapRoot:new FakeElement(),bossButton:new FakeElement(),
 classSkillPanel,skillTreeSystem,skillEffectSystem,classSkillSystem,
 selectClass:id=>calls.push(['selectClass',id]),investClassNode:id=>calls.push(['invest',id]),toggleBuildPassive:id=>calls.push(['toggleBuildPassive',id]),resetClassTree:()=>calls.push(['reset']),
 restoreClassProgress:()=>calls.push(['restore']),discardClassRecovery:()=>calls.push(['discard']),investCharacterTalent:id=>calls.push(['talentInvest',id]),resetCharacterTalentTree:()=>calls.push(['talentReset']),
 state:{character:'boris',skillProgressByCharacter:{boris:progress}},
 equipmentSlots:[],getEquipmentInstance:()=>null,getEquipmentDefinition:()=>null,equipmentQualityName:x=>x,equipmentAffixDefinitions:{},formatEquipmentStats:()=>'',equipmentInstanceStats:()=>({}),itemDefinitions:{},getCurrentHp:()=>1,setCurrentHp:()=>{},maxHp:()=>1,safeInt:(v,d)=>d,equipItem:()=>false,unequipItem:()=>false,save:()=>{},render:()=>{},toast:reason=>calls.push(['toast',reason]),pushLog:()=>{},addInventoryItem:()=>false,setInventoryNeedsRender:()=>{},craftingRecipes:[],questDefinitions:[],achievementDefinitions:[],maps:[],currentMap:()=>({}),changeMapHandler:()=>{},craftItem:()=>{},acceptQuest:()=>{},refreshDailyQuestDay:()=>{},dailyQuestCount:()=>0,updateBossButtonText:()=>{},level:()=>1,startFor:()=>({}),maxSp:()=>1,maxMp:()=>1,expNeeded:()=>1,equipmentBonuses:()=>({}),effectiveStat:()=>1,magicDefense:()=>1,attackPower:()=>1,defense:()=>1,getCurrentSp:()=>1,getCurrentMp:()=>1,getCurrentFoe:()=>null,getEnemyHp:()=>1,foeMaxHp:()=>1,monsterAffixDisplayData:()=>[],monsterRuntimeFlag:()=>false,expPenaltyLabel:()=>''
});

ui.renderSkillTree();
ui.bindGameEvents({toggleBuildSkill:id=>calls.push(['build',id]),switchBuild:id=>calls.push(['switchBuild',id]),moveBuildSkill:(id,direction)=>calls.push(['move',id,direction])});
assert.equal(roots.classChoiceList.children.length,1,'unselected character should see class choices');
const classButton=roots.classChoiceList.children[0];
assert.equal(classButton.disabled,false,'class choice must be enabled before selection');
classButton.click();
assert.deepEqual(calls.shift(),['selectClass','swordsman'],'real class button click must invoke selection callback');

progress.activeClassId='swordsman';
ui.renderSkillTree();
assert.equal(roots.classChoiceList.children.length,1,'selected character should only see the locked class');
assert.equal(roots.classChoiceList.children[0].disabled,true,'selected class button must be locked');
const invest=roots.skillNodeList.find(el=>el.dataset&&el.dataset.nodeInvest===node.id);
assert.ok(invest,'skill investment button should render');
assert.equal(invest.disabled,false);
invest.click();
assert.deepEqual(calls.shift(),['invest',node.id],'real investment button click must invoke investment callback');

const detailButton=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetail===node.id);
assert.ok(detailButton,'skill detail button should render');
const detailPanel=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetailPanel==='sw_core_01');
assert.ok(detailPanel,'skill detail panel should exist');
assert.equal(detailPanel.hidden,true);
classSkillPanel.handlers.click.at(-1)({target:detailButton});
assert.equal(detailPanel.hidden,false,'delegated skill detail click must expand details');
assert.equal(detailButton.attributes['aria-expanded'],'true');
const activeDetailLines=detailPanel.children.map(line=>line.children?.map(child=>child.textContent).join(':')||'');
assert.ok(activeDetailLines.some(line=>line.includes('觸發時機:造成傷害前')),'active skill details must show normalized effect trigger');
assert.ok(activeDetailLines.some(line=>line.includes('效果數值:20%')),'active skill details must show normalized effect multiplier');
assert.ok(activeDetailLines.some(line=>line.includes('每階成長:+5%')),'active skill details must show normalized effect Rank growth');
assert.ok(activeDetailLines.some(line=>line.includes('觸發條件:目標 HP ≤ 30%')),'active skill details must translate effect conditions');
assert.ok(activeDetailLines.some(line=>line.includes('觸發機率:25%')),'active skill details must show proc chance');
assert.ok(activeDetailLines.some(line=>line.includes('持續時間:2.5 秒')),'active skill details must show effect duration');
assert.ok(activeDetailLines.some(line=>line.includes('最大疊加:2 層')),'active skill details must show stack limit');
classSkillPanel.handlers.click.at(-1)({target:detailButton});
assert.equal(detailPanel.hidden,true,'second detail click must collapse details');

const branchGrid=roots.skillNodeList.find(el=>el.className==='skill-tree-branches');
assert.ok(branchGrid,'class skill tree should render a visible A/B branch fork');
const branchLaneA=branchGrid.children.find(el=>el.className.includes('skill-tree-branch-a'));
const branchLaneB=branchGrid.children.find(el=>el.className.includes('skill-tree-branch-b'));
assert.ok(branchLaneA.find(el=>el.dataset&&el.dataset.nodeId===branchNodeA.id),'A branch nodes should be visible without switching tabs');
assert.ok(branchLaneB.find(el=>el.dataset&&el.dataset.nodeId===branchNodeB.id),'B branch nodes should be visible without switching tabs');
assert.equal(roots.skillNodeList.children.length,3,'tree should contain core, fork and parallel specialization lanes');
const chargeSkill={id:'charge_test',classId:'swordsman',nodeId:branchNodeA.id,name:'蓄力測試',type:'active',resourceType:'SP',resourceCost:28,cooldownTurns:3,hitCount:1,powerMultiplier:1.85,perRankMultiplier:.15,intScaling:0,effectValue:0,effectType:'damage',priority:17,description:'蓄力測試說明',effects:[{type:'charge_next_attack',value:.1,perRankValue:.025,description:'下一次職業技能傷害提高 10%。'}]};
classSkillSystem.byNode[branchNodeA.id]=chargeSkill;
branchNodeA.description=chargeSkill.description;
progress.classProgress.swordsman.nodeRanks[branchNodeA.id]=1;
ui.renderSkillTree();
const chargeButton=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetail===branchNodeA.id);
const chargePanel=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetailPanel===branchNodeA.id);
classSkillPanel.handlers.click.at(-1)({target:chargeButton});
const chargeLines=chargePanel.children.map(line=>line.children?.map(child=>child.textContent).join(':')||'');
assert.ok(chargeLines.some(line=>line.includes('技能型態:蓄力（不直接造成傷害）')),'charge skills must not be presented as direct-damage skills');
assert.ok(chargeLines.some(line=>line.includes('蓄力效果:下一次施放的職業技能傷害提高 10%')),'charge skill preview must show its next-skill multiplier');
assert.ok(chargeLines.some(line=>line.includes('技能說明:蓄力測試說明')),'skill detail must display its concrete description');
assert.ok(chargeLines.some(line=>line.includes('專精限制:A 專精；A／B 擇一')),'skill details must disclose mutually exclusive A/B specialization');
const trapSkill={...chargeSkill,id:'trap_test',name:'陷阱測試',description:'陷阱測試說明',effects:[{type:'deploy_trap',value:0,description:'部署陷阱。'},{type:'apply_status',trigger:'on_trap_trigger',description:'觸發時束縛。'}]};
classSkillSystem.byNode[branchNodeA.id]=trapSkill;
branchNodeA.description=trapSkill.description;
ui.renderSkillTree();
const trapButton=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetail===branchNodeA.id);
const trapPanel=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetailPanel===branchNodeA.id);
classSkillPanel.handlers.click.at(-1)({target:trapButton});
const trapLines=trapPanel.children.map(line=>line.children?.map(child=>child.textContent).join(':')||'');
assert.ok(trapLines.some(line=>line.includes('技能型態:陷阱部署（不直接造成傷害）')),'trap skills must be presented as deployments, not attacks');
assert.ok(trapLines.some(line=>line.includes('陷阱倍率:1.85 倍')),'trap details must show the actual trap multiplier');


progress.classProgress.swordsman.nodeRanks[node.id]=1;
ui.renderSkillTree();
const buildButton=roots.skillNodeList.find(el=>el.dataset&&el.dataset.buildSkill==='slash_1');
assert.ok(buildButton,'learned active skill should expose Build rotation control');
assert.equal(buildButton.textContent,'加入技能','unconfigured active skill must use the simplified add label');
progress.classProgress.swordsman.builds[0].activeSkills=['slash_1'];
progress.classProgress.swordsman.builds[0].activeSkillsConfigured=true;
ui.renderSkillTree();
const rotationSummary=roots.skillBuildSummary.children.find(el=>String(el.textContent).startsWith('目前技能輪替：'));
assert.ok(rotationSummary,'active skill rotation summary should render');
assert.equal(rotationSummary.textContent,'目前技能輪替：基本斬擊','rotation summary must display configured active skill names');
const configuredBuildButton=roots.skillNodeList.find(el=>el.dataset&&el.dataset.buildSkill==='slash_1');
assert.equal(configuredBuildButton.textContent,'移除技能','configured active skill must use the simplified remove label');

classSkillPanel.handlers.click.at(-1)({target:buildButton});
assert.deepEqual(calls.shift(),['build','slash_1'],'Build rotation click must invoke its callback');
const buildTwo=roots.skillBuildSummary.find(el=>el.dataset&&el.dataset.buildSelect==='build_2');
assert.ok(buildTwo,'second Build switch control should render');
classSkillPanel.handlers.click.at(-1)({target:buildTwo});
assert.deepEqual(calls.shift(),['switchBuild','build_2'],'Build switch must invoke its callback');
progress.classProgress.swordsman.nodeRanks[passiveNode.id]=1;
ui.renderSkillTree();
const passiveToggle=roots.skillNodeList.find(el=>el.dataset&&el.dataset.buildPassive===passiveNode.id);
assert.ok(passiveToggle,'invested passive should expose active Build toggle');
assert.equal(passiveToggle.textContent,'OFF','inactive passive toggle must use the requested label');
passiveToggle.click();
assert.deepEqual(calls.shift(),['toggleBuildPassive',passiveNode.id],'delegated passive button click must invoke its callback');
progress.classProgress.swordsman.builds[0].passiveSkills.push(passiveNode.id);
ui.renderSkillTree();
const enabledPassiveToggle=roots.skillNodeList.find(el=>el.dataset&&el.dataset.buildPassive===passiveNode.id);
assert.equal(enabledPassiveToggle.textContent,'ON','enabled passive toggle must use the requested label');
const passiveSummary=roots.skillBuildSummary.children.find(el=>String(el.textContent).startsWith('職業被動：'));
assert.ok(passiveSummary,'passive summary must render');

assert.equal(passiveSummary.textContent,'職業被動：已學會 1 項｜目前配置啟用 1 項','passive summary must reflect enabled count for active Build');
const passiveDetailButton=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetail===passiveNode.id);
const passiveDetailPanel=roots.skillNodeList.find(el=>el.dataset&&el.dataset.skillDetailPanel===passiveNode.id);
assert.ok(passiveDetailPanel,'passive detail panel must render');
classSkillPanel.handlers.click.at(-1)({target:passiveDetailButton});
const passiveDetailLines=passiveDetailPanel.children.map(line=>line.children?.map(child=>child.textContent).join(':')||'');
assert.ok(passiveDetailLines.some(line=>line.includes('觸發時機:職業技能命中時')),'passive details must show event trigger');
assert.ok(passiveDetailLines.some(line=>line.includes('效果數值:施加流血（強度係數 0.005）')),'passive details must show its actual mechanic and value');
assert.ok(passiveDetailLines.some(line=>line.includes('觸發機率:5%')),'passive details must show Rank-scaled proc chance');
assert.ok(passiveDetailLines.some(line=>line.includes('機率成長:每階 +5%')),'passive details must show per-Rank proc chance growth');
assert.ok(passiveDetailLines.some(line=>line.includes('持續時間:3 秒')),'passive details must show status duration');
assert.ok(passiveDetailLines.some(line=>line.includes('觸發冷卻:每個玩家行動最多觸發 1 次')),'passive details must show per-action cooldown');
assert.ok(passiveDetailLines.some(line=>line.includes('目前配置:已啟用')),'passive details must indicate whether it is enabled in the active Build');
enabledPassiveToggle.click();
assert.deepEqual(calls.shift(),['toggleBuildPassive',passiveNode.id],'enabled passive button must remain switchable');
const resetButton=roots.classMasterySummary.children.find(el=>el.dataset.skillReset==='true');
assert.ok(resetButton,'reset control should render when invested ranks exist');
classSkillPanel.handlers.click.at(-1)({target:resetButton});
assert.deepEqual(calls.shift(),['reset'],'reset click must invoke reset callback');

progress.recovery={reason:'測試異常',originalProgress:{}};
ui.renderSkillTree();
const restoreButton=roots.classMasterySummary.find(el=>el.dataset.saveRecovery==='restore');
const discardButton=roots.classMasterySummary.find(el=>el.dataset.saveRecovery==='discard');
assert.ok(restoreButton&&discardButton,'recovery controls must render');
classSkillPanel.handlers.click.at(-1)({target:restoreButton});
classSkillPanel.handlers.click.at(-1)({target:discardButton});
assert.deepEqual(calls.splice(0),[['restore'],['discard']],'recovery controls must invoke their callbacks');

const talentButton=roots.characterTalentSummary.find(el=>el.dataset&&el.dataset.talentInvest===talentNode.id);
assert.ok(talentButton,'character talent investment button should render');
talentButton.click();
assert.deepEqual(calls.shift(),['talentInvest',talentNode.id],'talent investment click must invoke its callback');
const talentBranchB=roots.characterTalentSummary.find(el=>el.dataset&&el.dataset.talentBranch==='b');
classSkillPanel.handlers.click.at(-1)({target:talentBranchB});
assert.equal(roots.characterTalentSummary.find(el=>el.dataset&&el.dataset.talentInvest===talentNode.id),null,'talent branch switch must filter nodes');
const talentBranchA=roots.characterTalentSummary.find(el=>el.dataset&&el.dataset.talentBranch==='a');
classSkillPanel.handlers.click.at(-1)({target:talentBranchA});
progress.characterTalentProgress.nodeRanks[talentNode.id]=1;
ui.renderSkillTree();
const talentReset=roots.characterTalentSummary.find(el=>el.dataset&&el.dataset.talentReset==='true');
assert.ok(talentReset&&!talentReset.disabled,'talent reset must enable after investment');
classSkillPanel.handlers.click.at(-1)({target:talentReset});
assert.deepEqual(calls.shift(),['talentReset'],'talent reset click must invoke its callback');

console.log('UI interaction tests passed: class selection/lock, skill investment, skill details, branch navigation, reset and save recovery.');
