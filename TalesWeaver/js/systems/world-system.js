(function(g){'use strict';function create(d){
const {maps,state,safeInt,getCurrentFoe,setCurrentFoe,setCurrentMonsterInstance,setEnemyHp,foeMaxHp,createMonsterInstance,
getAttackRemainder,setAttackRemainder,checkAchievements,pushLog,toast,save,render,setDropLine}=d;
function currentMap(){return maps.find(map=>map.id===state.map)||maps[0];}
function pickFoe(map){
 const inRange=map.foes.filter(foe=>foe.level>=(map.minLevel||1)&&foe.level<=(map.maxLevel||99)),candidates=inRange.filter(foe=>foe.level<=state.level+3),pool=candidates.length?candidates:(inRange.length?inRange:map.foes),selected=pool[Math.floor(Math.random()*pool.length)];
 return{...selected,gold:selected.goldMin+Math.floor(Math.random()*(selected.goldMax-selected.goldMin+1))};
}
function challengeBoss(mapId){
 const map=maps.find(entry=>entry.id===mapId);if(!map||!map.boss||state.level<map.requirement)return;
 const current=getCurrentFoe();if(current&&current.isBoss&&current.id===map.boss.id){toast('首領戰已經開始。');return;}
 const cooldownUntil=safeInt(state.bossCooldowns&&state.bossCooldowns[map.boss.id],0,0,Number.MAX_SAFE_INTEGER);
 if(cooldownUntil>Date.now()){toast('首領尚在冷卻，剩餘 '+Math.ceil((cooldownUntil-Date.now())/3600000)+' 小時。');return;}
 state.map=map.id;if(!state.mapsVisited.includes(map.id))state.mapsVisited.push(map.id);
 const boss={...map.boss,isBoss:true};setCurrentFoe(boss);setCurrentMonsterInstance(null);state.monsterInstance=null;setEnemyHp(foeMaxHp(boss));
 state.bossTurn=0;state.bossPhase=1;state.bossBleedTurns=0;setAttackRemainder(0);
 pushLog('你開始挑戰區域首領「'+boss.name+'」！');toast('首領戰開始！');checkAchievements();save();render();
}
function changeMap(id){
 const map=maps.find(item=>item.id===id);if(!map||state.level<map.requirement)return;
 state.map=id;const foe=pickFoe(map);foe.isBoss=false;setCurrentFoe(foe);setAttackRemainder(0);setCurrentMonsterInstance(createMonsterInstance(foe));setEnemyHp(foeMaxHp(foe));
 state.monsterInstance=null;state.bossTurn=0;state.bossPhase=1;state.bossBleedTurns=0;
 if(!state.mapsVisited.includes(id))state.mapsVisited.push(id);checkAchievements();pushLog('你前往「'+map.name+'」開始探索。');setDropLine('探索中：'+map.name);save();render();
}
return Object.freeze({currentMap,pickFoe,challengeBoss,changeMap});
}g.TalesWeaverWorldSystem=Object.freeze({create});})(window);
