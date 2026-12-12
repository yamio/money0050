(function(g){
'use strict';
function create(d){
const {
 document,$,skillSelectElement,skillsById,characters,equipmentRoot,inventoryRoot,craftingRoot,questRoot,questTabs,achievementRoot,achievementTabs,mapRoot,bossButton,
 state,equipmentSlots,getEquipmentInstance,getEquipmentDefinition,equipmentQualityName,equipmentAffixDefinitions,
 formatEquipmentStats,equipmentInstanceStats,itemDefinitions,getCurrentHp,setCurrentHp,maxHp,safeInt,equipItem,
 unequipItem,save,render,toast,pushLog,addInventoryItem,setInventoryNeedsRender,
 craftingRecipes,questDefinitions,achievementDefinitions,maps,currentMap,changeMapHandler,craftItem,acceptQuest,
 refreshDailyQuestDay,dailyQuestCount,updateBossButtonText,level,
 startFor,maxSp,maxMp,expNeeded,equipmentBonuses,effectiveStat,magicDefense,attackPower,defense,
 getCurrentSp,getCurrentMp,getCurrentFoe,getEnemyHp,foeMaxHp,monsterAffixDisplayData,monsterRuntimeFlag,expPenaltyLabel
}=d;
let activeQuestTab='inProgress';
let activeAchievementTab='incomplete';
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
function renderGame(){
 const currentFoe=getCurrentFoe(),enemyHp=getEnemyHp(),currentHp=getCurrentHp(),currentSp=getCurrentSp(),currentMp=getCurrentMp();
        Array.from(skillSelectElement.options).forEach(option => { const skill = skillsById[option.value]; option.disabled = !skill || state.level < skill.requiredLevel; });
        const character = characters[state.character] || characters.boris;
        const map = currentMap();
        const hp = maxHp();
        $('levelValue').textContent = 'Lv. ' + state.level;
        $('xpValue').textContent = state.level >= 99 ? 'MAX' : state.exp.toLocaleString() + ' / ' + expNeeded().toLocaleString();
        $('xpFill').style.width = (state.level >= 99 ? 100 : Math.min(100, state.exp / expNeeded() * 100)) + '%';
        $('goldValue').textContent = state.gold.toLocaleString() + ' G';
        $('killsValue').textContent = state.kills.toLocaleString();
        $('heroName').textContent = character.name;
        const startingBuild = startFor(state.character, state.startingType);
        $('heroClass').textContent = startingBuild.weapon + '｜' + startingBuild.type + ' · Lv. ' + state.level;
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
        $('locationName').textContent = map.name;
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
        $('characterSelect').value = state.character;
        $('skillSelectElement').value = state.skill;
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
 const entries=[['health_potion',state.potions],...Object.entries(state.inventory).filter(([,n])=>n>0)];
 entries.forEach(([itemId,count])=>{
  const item=itemDefinitions[itemId]||{name:itemId,category:'物品',description:'',sellable:false};
  const row=document.createElement('div');row.className='inventory-item';
  const info=document.createElement('div'),name=document.createElement('div');name.className='item-name';name.textContent=item.name+' ×'+count;
  const meta=document.createElement('div');meta.className='item-meta';meta.textContent=item.category+'｜'+item.description;info.append(name,meta);
  const actions=document.createElement('div');actions.className='item-actions';
  if(itemId==='health_potion'||item.equipSlot){const btn=document.createElement('button');btn.type='button';btn.dataset.action=itemId==='health_potion'?'use-potion':'convert-equipment';btn.dataset.itemId=itemId;btn.textContent=itemId==='health_potion'?'使用':'轉換為裝備個體';btn.disabled=itemId==='health_potion'?(count<1||getCurrentHp()>=maxHp()):state.equipmentInstances.length>=5000;actions.append(btn);}
  row.append(info);if(actions.children.length)row.append(actions);inventoryRoot.append(row);
 });
 const equipped=new Set(Object.values(state.equipment).filter(Boolean));
 state.equipmentInstances.filter(inst=>!equipped.has(inst.instanceId)).forEach(inst=>{
  const item=getEquipmentDefinition(inst);if(!item)return;
  const row=document.createElement('div');row.className='inventory-item';
  const info=document.createElement('div'),name=document.createElement('div');name.className='item-name';name.textContent=item.name+' +'+inst.upgradeLevel+'｜'+equipmentQualityName(inst.quality);
  const meta=document.createElement('div');meta.className='item-meta';meta.textContent=(inst.affixes.map(id=>equipmentAffixDefinitions[id]?.name||id).join('、')||'無詞綴')+'｜耐久 '+inst.durability+'/'+inst.maxDurability+'｜'+formatEquipmentStats(equipmentInstanceStats(inst))+(inst.durability<=0?'｜已損壞':'');info.append(name,meta);
  const actions=document.createElement('div');actions.className='item-actions';const btn=document.createElement('button');btn.type='button';btn.dataset.gearAction='equip';btn.dataset.instanceId=inst.instanceId;btn.textContent='裝備';btn.disabled=inst.durability<=0;actions.append(btn);row.append(info,actions);inventoryRoot.append(row);
 });
 if(!inventoryRoot.children.length){const empty=document.createElement('span');empty.className='empty';empty.textContent='尚無物品。';inventoryRoot.append(empty);}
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
  card.append(title,meta);questRoot.append(card);
 }
 if(!visible.length){const empty=document.createElement('div');empty.className='feature-empty';empty.textContent=activeQuestTab==='complete'?'尚無已完成或今日額度已用盡的任務。':'目前沒有可接受的任務。';questRoot.append(empty);return;}
 visible.forEach(quest=>{
  if(activeQuestTab==='inProgress'&&active&&quest.id===active.id)return;
  const card=document.createElement('div');card.className='feature-card';
  const title=document.createElement('div');title.className='feature-title';title.textContent=quest.name;
  const meta=document.createElement('div');meta.className='feature-meta';
  const daily=quest.repeatable?dailyQuestCount(quest.id):0;
  meta.textContent=quest.description+' 獎勵：'+quest.exp+' EXP、'+quest.gold+' G。'+(quest.repeatable?' 今日完成：'+daily+'/'+quest.dailyLimit+'（台灣時間每日重置）':'');
  const actions=document.createElement('div');actions.className='feature-actions';const button=document.createElement('button');button.type='button';button.dataset.questId=quest.id;
  if(activeQuestTab==='complete'){button.textContent=quest.repeatable?(daily>=quest.dailyLimit?'今日額度已用盡':'今日完成 '+daily+'/'+quest.dailyLimit+' 次'):'已完成';button.disabled=true;}
  else {button.textContent=state.activeQuestId?'先完成目前任務':(quest.repeatable?'接受委託':'接受任務');button.disabled=Boolean(state.activeQuestId)||level()<(quest.requiredLevel||1);if(level()<(quest.requiredLevel||1)){button.textContent='需要 Lv.'+quest.requiredLevel;}}
  actions.append(button);card.append(title,meta,actions);questRoot.append(card);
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
 visible.forEach(a=>{const done=unlocked.has(a.id),card=document.createElement('div');card.className='feature-card';const title=document.createElement('div');title.className='feature-title'+(done?' achievement-done':'');title.textContent=(done?'✓ ':'◇ ')+a.name;const meta=document.createElement('div');meta.className='feature-meta';meta.textContent=a.description+' 獎勵：'+a.reward+' G'+(done?'｜已領取':'｜尚未解鎖');card.append(title,meta);achievementRoot.append(card);});
}
function renderMaps(){
 mapRoot.replaceChildren();
 maps.forEach(map=>{
  const locked=level()<map.requirement,button=document.createElement('button');button.type='button';button.dataset.mapId=map.id;button.className='map-option'+(state.map===map.id?' selected':'');button.disabled=locked;
  const title=document.createElement('span');title.className='map-title';const name=document.createElement('b');name.textContent=map.name;const tag=document.createElement('span');tag.className='map-status'+(locked?' lock':'');tag.textContent=locked?'Lv.'+map.requirement+' 開放':'可探索';title.append(name,tag);
  const meta=document.createElement('div');meta.className='map-meta';const levels=map.foes.map(foe=>foe.level);meta.textContent=map.foes.length+' 種魔物 · Lv.'+Math.min(...levels)+'–'+Math.max(...levels);button.append(title,meta);mapRoot.append(button);
 });
}
function updateMapListState(){
 mapRoot.querySelectorAll('[data-map-id]').forEach(button=>{const map=maps.find(item=>item.id===button.dataset.mapId);if(!map)return;const locked=level()<map.requirement;button.disabled=locked;button.classList.toggle('selected',state.map===map.id);const tag=button.querySelector('.map-status');if(tag){tag.textContent=locked?'Lv.'+map.requirement+' 開放':'可探索';tag.classList.toggle('lock',locked);}});
}
function updateBossButton(){const map=currentMap(),boss=map.boss,foe=getCurrentFoe(),inBossFight=Boolean(foe&&foe.isBoss&&foe.id===(boss&&boss.id));updateBossButtonText(boss,inBossFight);}
function bindEvents(){
 inventoryRoot.addEventListener('click',event=>{const gear=event.target.closest('button[data-gear-action]');if(gear&&!gear.disabled){if(gear.dataset.gearAction==='equip')equipItem(gear.dataset.instanceId);save();render();return;}const button=event.target.closest('button[data-action]');if(!button||button.disabled)return;const action=button.dataset.action,itemId=button.dataset.itemId;if(action==='convert-equipment'){if(safeInt(state.inventory[itemId],0,0,1000000)>0&&addInventoryItem(itemId,1)){state.inventory[itemId]--;if(!state.inventory[itemId])delete state.inventory[itemId];save();render();}return;}if(action==='use-potion'&&itemId==='health_potion'){if(state.potions<1){toast('沒有生命藥水。');return;}const hp=getCurrentHp(),maximum=maxHp();if(hp>=maximum){toast('HP 已滿，無須使用藥水。');return;}const actual=Math.min(Math.max(1,Math.round(maximum*.35)),maximum-hp);setCurrentHp(hp+actual);state.potions--;setInventoryNeedsRender(true);toast('生命藥水生效，恢復 '+Math.floor(actual)+' HP。');pushLog('使用生命藥水，恢復 '+Math.floor(actual)+' HP。');}save();render();});
 equipmentRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-equip-action]');if(!button||button.disabled)return;if(button.dataset.equipAction==='unequip')unequipItem(button.dataset.slot);save();render();});
 questTabs.addEventListener('click',event=>{const button=event.target.closest('[data-quest-tab]');if(!button)return;activeQuestTab=button.dataset.questTab;renderQuests();});
 questRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-quest-id]');if(button&&!button.disabled)acceptQuest(button.dataset.questId);});
 achievementTabs.addEventListener('click',event=>{const button=event.target.closest('[data-achievement-tab]');if(!button)return;activeAchievementTab=button.dataset.achievementTab;renderAchievements();});
 craftingRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-craft-id]');if(button&&!button.disabled)craftItem(button.dataset.craftId);});
 mapRoot.addEventListener('click',event=>{const button=event.target.closest('button[data-map-id]');if(button&&!button.disabled)changeMapHandler(button.dataset.mapId);});
}
function bindGameEvents(h){
 document.getElementById('enterCharacterSelection').addEventListener('click',h.enterCharacterSelection);
 document.getElementById('backToStart').addEventListener('click',h.backToStart);
 document.getElementById('startingTypeChoice').addEventListener('change',event=>h.startingTypeChange(Number(event.target.value)));
 document.getElementById('confirmCharacter').addEventListener('click',h.confirmCharacter);
 document.getElementById('exportSaveButton').addEventListener('click',h.exportSave);
 document.getElementById('importSaveButton').addEventListener('click',()=>document.getElementById('importSaveInput').click());
 document.getElementById('importSaveInput').addEventListener('change',h.importSave);
 document.getElementById('toggleBattle').addEventListener('click',h.toggleBattle);
 document.getElementById('manualAttack').addEventListener('click',h.manualAttack);
 document.getElementById('characterSelect').addEventListener('change',event=>h.characterChange(event.target.value));
 document.getElementById('skillSelectElement').addEventListener('change',event=>h.skillChange(event.target.value));
 document.querySelectorAll('[data-stat]').forEach(button=>button.addEventListener('click',()=>h.allocateStat(button.dataset.stat)));
}
return Object.freeze({showScreen,renderCharacterChoices,renderStartingPreview,renderGame,renderEquipment,renderInventory,renderCrafting,renderQuests,renderAchievements,renderMaps,updateMapListState,updateBossButton,bindEvents,bindGameEvents});
}
g.TalesWeaverUIController=Object.freeze({create});
})(window);
