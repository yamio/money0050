'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const mainSource = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
const loaderSource = fs.readFileSync(path.join(root, 'js/data-loader.js'), 'utf8');
const uiControllerSource = fs.readFileSync(path.join(root, 'js/systems/ui-controller.js'), 'utf8');
const shopControllerSource = fs.readFileSync(path.join(root, 'js/systems/shop-controller.js'), 'utf8');
const shopSysSource = fs.readFileSync(path.join(root, 'js/systems/shop-system.js'), 'utf8');
const combatSource = fs.readFileSync(path.join(root, 'js/systems/combat-system.js'), 'utf8');
const statusSource = fs.readFileSync(path.join(root, 'js/systems/equipment-affix-target-status-system.js'), 'utf8');
assert.match(uiControllerSource, /data-inventory-tab/, 'inventory must expose category tab controls');
assert.match(uiControllerSource, /activeInventoryTab='all'/, 'inventory must default to the all-items tab');
assert.match(uiControllerSource, /categories=\[\{id:'all',label:'全部'\},\{id:'gear',label:'裝備'\},\{id:'consumable',label:'消耗品'\},\{id:'material',label:'素材'\},\{id:'other',label:'其他'\}\]/, 'inventory must provide all five categories');
assert.match(uiControllerSource, /entry\.category===activeInventoryTab/, 'inventory tab selection must filter displayed entries');
assert.match(uiControllerSource, /data-inventory-tab/,'inventory category buttons must be wired to click handling');
assert.match(uiControllerSource,/data-map-band/,'map explorer must expose custom level-page tabs');
assert.match(uiControllerSource,/const MAP_BANDS=\[/,'map explorer must use explicit level-page definitions');
assert.match(uiControllerSource,/selectedBand\.mapIds\.includes\(map\.id\)/,'each map page must render only its assigned three maps');
assert.match(uiControllerSource,/地圖分佈：.*map\.foes\.map\(foe=>foe\.name\+' Lv\.'\+foe\.level\)/,'map cards must list each monster name and level');
assert.match(uiControllerSource,/data-inventory-sort/,'inventory must expose sort controls');
assert.match(uiControllerSource,/equipment-comparison/,'inventory gear entries must compare stats against equipped gear');
assert.match(uiControllerSource,/achievement-progress-bar/,'achievements must display progress bars');
assert.match(uiControllerSource,/questLocationLabel/,'targeted quests must display their destination map');
assert.match(uiControllerSource,/實際生效的額外加成/,'Build summary must show active passive and talent bonuses');
assert.match(uiControllerSource,/renderStatusBadges/,'battle UI must render player and enemy status badges');
assert.match(uiControllerSource,/getEnemyStatusEffects/,'battle UI must receive active enemy status effects');
assert.match(shopControllerSource,/shop-equipment-comparison/,'merchant equipment cards must preview base stat differences');
assert.match(mainSource,/combatStats: \{ damageDealt: 0, dpsDamageDealt: 0, damageTaken: 0, healing: 0, combatTimeMs: 0/,'save defaults must include lifetime combat and DPS metrics');
assert.match(mainSource,/function recordCombatMetric\(key,amount\)/,'main must persist combat metric updates');
assert.match(mainSource,/normalized\.combatStats = \{ \.\.\.defaults\.combatStats \};[\s\S]*normalized\.currentCombatStats = \{ \.\.\.defaults\.currentCombatStats \};[\s\S]*normalized\.combatEncounterSerial = 0;[\s\S]*normalized\.currentCombatTargetKey = null/,'combat statistics must reset at the start of each game session');
assert.match(shopSysSource,/stat_reset/,'shop system must accept the attribute reset NPC role');
assert.match(shopControllerSource,/data-stat-reset/,'attribute reset service must expose a confirmation action');
assert.match(mainSource,/function resetAttributes\(\)/,'main must implement paid attribute reset');
assert.match(mainSource,/state\.stats=\{\.\.\.preview\.baseStats\}/,'attribute reset must restore character base stats');
assert.match(mainSource,/state\.statPoints=Math\.min\(1000000,safeInt\(state\.statPoints,0,0,1000000\)\+preview\.totalAllocated\)/,'attribute reset must refund all invested stat points');
assert.match(combatSource,/enemyActionStunned=true/,'stun must mark the whole enemy response as skipped');
assert.match(combatSource,/if\(enemyActionStunned\|\|!target/,'stun must prevent bonus attacks');
assert.match(statusSource,/clearAll/,'enemy status runtime must support clearing all transient states');
assert.match(mainSource,/state\.combatEncounterSerial=safeInt\(state\.combatEncounterSerial/,'each new encounter must receive a distinct statistics identity');
assert.match(mainSource,/state\.currentCombatTargetKey!==targetKey/,'single-encounter metrics reset on the first event for a new target');
assert.match(mainSource,/targetMonsterId:/,'quest definitions must preserve target monster identifiers');
assert.match(mainSource,/currentValue: metric/,'achievement definitions must expose current progress values');


const equipmentAffixEffectSource = fs.readFileSync(path.join(root, 'js/systems/equipment-affix-effect-system.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(root, 'TalesWeaver.html'), 'utf8');
assert.ok(htmlSource.includes('id="mapLevelTabs"'),'map level tab container must exist');
assert.match(uiControllerSource,/\{label:'Lv\.1–17'[\s\S]*?mapIds:\['crandia1','crandia12','crandia13'\]\}/,'first map page must contain three starting maps');
assert.match(uiControllerSource,/\{label:'Lv\.171–200'[\s\S]*?mapIds:\['primordial_cradle','eternal_spire','shattered_rift'\]\}/,'final map page must contain three endgame maps');
const mapBandBlock=uiControllerSource.match(/const MAP_BANDS=\[([\s\S]*?)\n\];/);
assert.ok(mapBandBlock,'map page configuration must be readable');
const mapPageIds=[...mapBandBlock[1].matchAll(/mapIds:\[([^\]]*)\]/g)].map(match=>match[1].split(',').map(id=>id.replace(/'/g,'')));
assert.equal(mapPageIds.length,6,'map explorer must contain six level pages');
mapPageIds.forEach((ids,index)=>assert.equal(ids.length,3,'each map page must contain exactly three maps: page '+(index+1)));
const flattenedMapIds=mapPageIds.flat();
assert.equal(new Set(flattenedMapIds).size,18,'a map may appear on only one page');
const mapPageRanges=[...mapBandBlock[1].matchAll(/label:'Lv\.(\d+)–(\d+)'/g)].map(match=>[Number(match[1]),Number(match[2])]);
assert.deepEqual(mapPageRanges,[[1,17],[18,40],[41,82],[83,125],[126,170],[171,200]],'map page ranges must be contiguous and cover Lv.1–200');
assert.match(htmlSource, /#playerBattleImage[\s\S]*?transform: translateY\(-50px\) scaleX\(-1\)/, 'battle player sprite must be positioned 15px lower than the previous offset');
const questSource = fs.readFileSync(path.join(root, 'js/systems/quest-system.js'), 'utf8');
const achievementSource = fs.readFileSync(path.join(root, 'js/systems/achievement-system.js'), 'utf8');
const rewardSource = fs.readFileSync(path.join(root, 'js/systems/reward-system.js'), 'utf8');
assert.match(combatSource,/function setEnemyHp\(value\)/,'combat system must count actual damage dealt');
assert.match(combatSource,/function setCurrentHp\(value\)/,'combat system must count damage taken and healing');
assert.match(uiControllerSource,/renderCombatStats/,'battle UI must render encounter and lifetime metrics');
assert.match(htmlSource,/combatCurrent-damageDealt/,'battle panel must show encounter damage');
assert.match(htmlSource,/combatTotal-healing/,'battle panel must show lifetime healing');
assert.doesNotMatch(mainSource, /\bconst\s+skillSelect\b/, 'main must not retain a lexical skillSelect binding');
assert.match(mainSource, /skillSelectElement:\s*\$\('skillSelect'\)/, 'UI controller receives the selector through a uniquely named binding');
assert.doesNotMatch(uiControllerSource, /\bskillSelect\b/, 'UI controller must not retain the ambiguous skillSelect binding');
assert.match(uiControllerSource, /skillSelectElement\.addEventListener\('change'/, 'UI controller must bind events to the injected skill selector element');
assert.doesNotMatch(uiControllerSource, /getElementById\('skillSelectElement'\)/, 'skillSelectElement is a JavaScript binding, not a DOM id');
assert.match(uiControllerSource, /skillSelectElement\.value\s*=\s*state\.skill/, 'renderGame must use the injected skill selector element');
const htmlIds = new Set([...htmlSource.matchAll(/id="([^"]+)"/g)].map(match => match[1]));
for (const match of uiControllerSource.matchAll(/\$\('([^']+)'\)/g)) {
  assert.ok(htmlIds.has(match[1]), `UI controller references missing HTML element #${match[1]}`);
}
for (const match of uiControllerSource.matchAll(/getElementById\('([^']+)'\)/g)) {
  assert.ok(htmlIds.has(match[1]), `UI controller directly references missing HTML element #${match[1]}`);
}
assert.doesNotMatch(mainSource, /\bconst\s+changeMap\b/, 'main must not retain a lexical changeMap binding');
assert.match(mainSource, /changeMapHandler:\s*id\s*=>\s*\{state\.inTown=false;state\.autoBattle=true;shopNeedsRender=true;const result=worldSystem\.changeMap\(id\);renderShop\(\);save\(\);return result;\}/, 'map change handler must leave the old safe hub and refresh town-bound NPC services after travel');
assert.doesNotMatch(uiControllerSource, /\bchangeMap\b/, 'UI controller must use the uniquely named map handler');
assert.match(mainSource, /\$\('skillSelect'\)\.replaceChildren\(\)/, 'skill list is populated through a fresh DOM lookup');
function read(name) { return fs.readFileSync(path.join(root, 'database', name), 'utf8').replace(/^\uFEFF/, ''); }
function csv(name) {
  const source = read(name).trim(), rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(value); value = ''; }
    else if (c === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
    else if (c !== '\r') value += c;
  }
  row.push(value); rows.push(row);
  const headers = rows.shift();
  return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
}
const monsters = csv('monsters.csv'), maps = csv('maps.csv'), items = csv('items.csv');
assert.deepEqual([...flattenedMapIds].sort(),maps.map(row=>row.map_id).sort(),'all world maps must be assigned to a page');
const materialTypes = new Set(['魔物素材','植物素材','礦物素材','魔力素材','遺跡素材','首領素材']);
const potionHealing = items.filter(row => Number(row.heal_percent) > 0).map(row => Number(row.heal_percent)).sort((a,b)=>a-b);
assert.deepEqual(potionHealing,[15,35,60],'healing potions must provide three distinct recovery tiers');
for (const item of items.filter(row => row.category === '素材')) assert.ok(materialTypes.has(item.material_type), 'material must have a valid subcategory: ' + item.item_id);
assert.match(mainSource, /materialType: row\.material_type/, 'main must pass material subcategories to NPC shop rendering');
assert.match(shopControllerSource, /EQUIPMENT_STAT_LABELS/, 'weapon merchant must show equipment stat labels');
assert.match(shopControllerSource, /npc.id==='general_merchant'/, 'general merchant must use potion-only category tabs');
assert.match(mainSource, /healPercent: Math.max/, 'main must load potion healing percentages');
assert.match(uiControllerSource, /btn\.dataset\.action=item\.potionType\?'use-potion'/, 'inventory must allow HP, MP and SP potions to be used');
assert.match(mainSource,/beforeRetaliation: autoUsePotions/,'combat action completion must trigger automatic potion checks');
assert.match(mainSource,/potionSettings/,'potion thresholds must persist in save data');
assert.match(mainSource,/townTravelButton/,'towns must expose an explicit safe-hub entry/exit action');
assert.match(mainSource,/if\(state\.inTown\)\{toast\('城鎮內無法戰鬥/,'manual combat must be blocked while in town');
assert.match(uiControllerSource,/state\.inTown \? '安全城鎮：'/,'town UI must distinguish safe hubs from nearby settlements');
assert.match(mainSource,/towns: townRows/,'shop system must load town definitions');
assert.match(shopControllerSource, /data-shop-category/, 'NPC shop must expose category tab controls');
assert.match(shopControllerSource, /MATERIAL_CATEGORIES=\['魔物素材','植物素材','礦物素材','魔力素材','遺跡素材','首領素材'\]/, 'material buyer must provide all explicit material categories');
assert.match(shopControllerSource, /SLOT_LABELS=\{weapon:'武器',head:'頭部',body:'身體',hands:'手部',feet:'腳部',accessory:'飾品'\}/, 'blacksmith must categorize by equipment slot');
const equipmentAffixRows=csv('equipment_affixes.csv'),equipmentAffixPools=csv('equipment_affix_pools.csv');
assert.equal(new Set(equipmentAffixRows.map(row=>row.family_id)).size,250,'equipment affix database must contain 250 base families');
assert.equal(new Set(equipmentAffixRows.map(row=>row.name.replace(/ (I|II|III|IV|V)$/,''))).size,250,'all 250 affix family names must be unique');
assert.equal(new Set(equipmentAffixRows.filter(row=>row.family_id.startsWith('legacy_')).map(row=>row.family_id)).size,23,'all legacy affix families must remain distinct');
assert.equal(equipmentAffixRows.length,1212,'equipment affix catalog must contain 77 legacy rows and 227 five-tier families');
for(const family of new Set(equipmentAffixRows.map(row=>row.family_id).filter(id=>!id.startsWith('legacy_'))))assert.equal(equipmentAffixRows.filter(row=>row.family_id===family).length,5,'new affix family must have exactly five tiers: '+family);
assert.ok(equipmentAffixRows.length>=1200,'equipment affix database must include tier rows');
assert.ok(equipmentAffixPools.length>10000,'equipment affix pool mappings must cover all six slots');
for(const row of equipmentAffixPools)assert.ok(equipmentAffixRows.some(affix=>affix.affix_id===row.affix_id),'orphan equipment affix pool '+row.affix_id);
const equipment = csv('equipment.csv'), recipes = csv('recipes.csv'), quests = csv('quests.csv');
assert.ok(equipment.filter(row=>Number(row.required_level)>10).every(row=>['stab','hack','int','def','agi','dex','mr'].some(stat=>Number(row['required_'+stat])>0)),'progression equipment must have at least one stat requirement');
const achievements = csv('achievements.csv'), affixes = csv('monster_affixes.csv');
const effects = csv('monster_affix_effects.csv'), rules = csv('monster_affix_rules.csv');
const lifeRegenAffix=affixes.find(row=>row.affix_id==='life_regen'),lifeRegenEffect=effects.find(row=>row.affix_id==='life_regen');
assert.ok(lifeRegenAffix&&lifeRegenEffect&&Number(lifeRegenAffix.effect_value)<=.0005&&Number(lifeRegenEffect.effect_value)<=.0005,'life regeneration affix must remain a slow recovery effect');
const compatibility = csv('monster_affix_compatibility.csv'), progression = csv('level_progression.csv');
const npcs = csv('npcs.csv'), stock = csv('shop_inventory.csv'), towns = csv('towns.csv');
assert.equal(towns.length,10,'world must contain four main cities and six small towns');
assert.equal(towns.filter(row=>row.town_type==='main_city').length,4);
assert.equal(towns.filter(row=>row.town_type==='small_town').length,6);
const townIds=new Set(towns.map(row=>row.town_id));
assert.ok(npcs.every(row=>townIds.has(row.town_id)),'every NPC must belong to a town');
assert.ok(csv('maps.csv').every(row=>townIds.has(row.town_id)),'every map must belong to a town');
assert.ok(items.filter(row=>row.potion_type==='SP').every(row=>row.name.includes('黃金')),'SP potion names must identify the yellow/golden resource potion');
assert.ok(items.some(row=>row.potion_type==='MP')&&items.some(row=>row.potion_type==='HP'),'HP/MP/SP recovery potion families must exist');

const equipmentDropPools = csv('equipment_drop_pools.csv');
assert.ok(loaderSource.includes("'equipment_affix_pools.csv'"), 'data loader must require equipment affix pools');
assert.ok(mainSource.includes("loadCSV('equipment_affix_pools.csv')"), 'main must load equipment affix pools');
assert.ok(loaderSource.includes("'equipment_drop_pools.csv'"), 'data loader must require map-specific equipment drop pools');
assert.ok(mainSource.includes("loadCSV('equipment_drop_pools.csv')"), 'main must load map-specific equipment drop pools');
assert.match(rewardSource, /row\.mapId===map\.id/, 'equipment drops must be scoped to the active map');
assert.equal(maps.length, 18, 'world map must contain 18 maps grouped into six pages');
for(const row of maps){const count=row.monster_ids.split(';').filter(Boolean).length;assert.ok(count>=6&&count<=8,'every map must contain 6–8 normal monsters: '+row.map_id);}
const endgameMaps = maps.filter(row => Number(row.min_level) >= 96 && row.map_id !== 'shattered_rift').sort((a,b)=>Number(a.min_level)-Number(b.min_level));
assert.equal(endgameMaps.length, 7, 'endgame must contain seven maps from level 96 to 200');
assert.equal(Number(endgameMaps[0].min_level), 96);
assert.equal(Number(endgameMaps[endgameMaps.length-1].max_level), 200);
endgameMaps.forEach((row,index)=> {
  assert.ok(row.monster_ids.split(';').filter(Boolean).length>=6, 'each mainline endgame map must contain at least six normal monsters');
  assert.ok(monsters.some(monster => monster.monster_id === row.boss_id && String(monster.monster_type).toUpperCase() === 'BOSS'), 'endgame map must reference its regional boss');
  if(index) assert.equal(Number(row.min_level), Number(endgameMaps[index-1].max_level)+1, 'endgame map level ranges must be continuous');
});
assert.equal(monsters.filter(row => Number(row.level) >= 96).length, 57, 'endgame must include expanded mainline rosters, the optional Shattered Rift and all bosses');
assert.ok(equipment.every(item => equipmentDropPools.some(pool => pool.item_id === item.item_id)), 'every equipment item must have at least one map-specific drop pool entry');
const equipmentById = new Map(equipment.map(row => [row.item_id,row]));
const equipmentPoolPairs = new Set();
for(const pool of equipmentDropPools) {
  const map = maps.find(row => row.map_id === pool.map_id), item = equipmentById.get(pool.item_id), pair = pool.map_id + ':' + pool.item_id;
  assert.ok(map && item, 'equipment drop pool must reference a valid map and equipment item');
  assert.ok(!equipmentPoolPairs.has(pair), 'equipment drop pool must not duplicate a map/item pair: ' + pair);
  equipmentPoolPairs.add(pair);
  assert.equal(Number(pool.required_level), Number(item.required_level), 'equipment drop level must match its equipment definition');
  assert.ok(Number(pool.drop_weight)>0, 'equipment drop weight must be positive');
  assert.ok(Number(pool.required_level)>=Number(map.min_level)-9 && Number(pool.required_level)<=Number(map.max_level), 'equipment must be assigned to a map whose monsters can drop it');
}
for(const map of maps) {
  const mapPool = equipmentDropPools.filter(pool => pool.map_id === map.map_id);
  assert.ok(mapPool.length > 0, 'every map must have an equipment drop pool: ' + map.map_id);
  const normalMonsters = map.monster_ids.split(';').filter(Boolean).map(monsterId => {
    const monster = monsters.find(row => row.monster_id === monsterId);
    assert.ok(monster, 'map equipment pool check requires a valid monster: ' + monsterId);
    return monster;
  });
  const highestNormal = normalMonsters.reduce((highest, monster) => Number(monster.level) > Number(highest.level) ? monster : highest);
  const targets = [highestNormal, ...(map.boss_id ? [monsters.find(row => row.monster_id === map.boss_id)] : [])].filter(Boolean);
  for(const monster of targets) {
    const candidates = mapPool.filter(pool => Number(pool.required_level) <= Number(monster.level));
    assert.ok(candidates.length > 0, 'map must provide an eligible equipment drop candidate for its highest-level monster and boss: ' + map.map_id + '/' + monster.monster_id);
  }
}
const unique = (rows, key) => {
  const values = rows.map(r => r[key]);
  assert.ok(values.every(Boolean), key + ' contains blank IDs');
  assert.equal(new Set(values).size, values.length, key + ' contains duplicate IDs');
  return new Set(values);
};
const equipmentIds = new Set(equipment.map(row => row.item_id));
const merchantGearStock = stock.filter(row => row.npc_id === 'weapon_merchant' && equipmentIds.has(row.item_id));
assert.equal(merchantGearStock.length, equipment.length, 'weapon merchant must stock every equipment base item');
for(const gear of equipment) {
  const listing = merchantGearStock.find(row => row.item_id === gear.item_id);
  assert.ok(listing, 'weapon merchant missing equipment ' + gear.item_id);
  assert.equal(Number(listing.required_level), Number(gear.required_level), 'merchant gear unlock must match equipment level ' + gear.item_id);
  assert.ok(Number(listing.buy_price)>0, 'merchant gear must have a positive purchase price ' + gear.item_id);
}
const highEquipmentIds = new Set(equipment.filter(row => Number(row.required_level)>=96).map(row => row.item_id));
const highCraftedIds = new Set(recipes.filter(row => highEquipmentIds.has(row.result_item_id)).map(row => row.result_item_id));
assert.equal(highCraftedIds.size, highEquipmentIds.size, 'every level 96-200 equipment item must have a crafting recipe');
assert.match(shopControllerSource, /stab:'STAB',hack:'HACK',int:'INT',dex:'DEX',agi:'AGI',mr:'MR'/, 'NPC merchant must label all six primary equipment bonus stats');
assert.match(shopControllerSource, /formatEquipmentStats\(equipmentInstanceStats\(inst\)\)/, 'NPC equipment service and buyback views must display complete calculated stats');
assert.equal(equipmentPoolPairs.size, equipmentDropPools.length, 'map/item drop pool pairs must be unique');
const classMastery = csv('class_mastery.csv'), masteryProgression = csv('class_mastery_progression.csv'), skillTree = csv('skill_tree.csv'), characterTalents = csv('character_talents.csv'), talentProgression = csv('character_talent_progression.csv'), skillEffects = csv('skill_effects.csv');
const classSkills = csv('class_skills.csv'), classSkillEffects = csv('class_skill_effects.csv');
const classIds = unique(classMastery, 'class_id'), skillNodeIds = unique(skillTree, 'node_id');
const talentIds = unique(characterTalents, 'talent_id'), effectIds = unique(skillEffects, 'effect_id'), classSkillIds = unique(classSkills, 'skill_id');
const characterIds = new Set(csv('characters.csv').map(row => row.character_id));
assert.equal(classMastery.length, 8, 'expected eight class definitions');
assert.equal(masteryProgression.length, 100, 'expected 100 class mastery progression rows');
assert.equal(Number(masteryProgression[0].exp_required), 20);
assert.equal(Number(masteryProgression[99].exp_required), 0);
let masteryCumulative = 0;
masteryProgression.forEach((row,index)=>{assert.equal(Number(row.mastery_level),index+1);assert.equal(Number(row.cumulative_exp),masteryCumulative);masteryCumulative+=Number(row.exp_required);});
assert.equal(masteryCumulative,26235,'class mastery curve cumulative EXP must match its data table');
assert.ok(loaderSource.includes("'class_mastery_progression.csv'"),'loader must require class mastery progression data');
assert.ok(mainSource.includes("loadCSV('class_mastery_progression.csv')"),'main must load class mastery progression');
assert.ok(mainSource.includes('masteryProgression: masteryProgressionRows'),'main must inject class mastery progression');
assert.ok(rewardSource.includes('grantClassMasteryExp(Math.max(1,Math.floor(expAward*.05)),foe)'),'normal monster kills must award class mastery EXP');
assert.ok(rewardSource.includes('grantClassMasteryExp(Math.max(1,Math.floor(expAward*.025)),foe)'),'boss kills must award reduced class mastery EXP');
assert.ok(htmlSource.includes('href="#classSkillPanel"'),'HTML must provide a visible jump link to class selection');
assert.ok(htmlSource.includes('id="classSkillPanel"'),'class skill panel must be available');
assert.ok(uiControllerSource.includes('masteryExpRequired(data.masteryLevel)'),'skill UI must show mastery EXP progress');
assert.ok(uiControllerSource.includes('state.level >= 200'),'character level UI must use the level 200 cap');
assert.ok(!uiControllerSource.includes('state.level >= 99'),'character level UI must not display MAX at level 99');
assert.ok(htmlSource.indexOf('id="classSkillPanel"') > htmlSource.indexOf('<div class="left-col">') && htmlSource.indexOf('id="classSkillPanel"') < htmlSource.indexOf('<summary>裝備欄</summary>'),'class skill tree must remain in the left sidebar between character status and equipment');
assert.ok(htmlSource.includes('<summary>職業&技能樹</summary>'),'class panel must use the requested concise label');
assert.ok(htmlSource.includes('職業&技能樹</a>'),'navigation link must use the concise class label');
assert.ok(!htmlSource.includes('id="characterSelect"'),'game UI must not expose character switching after initial selection');
assert.ok(mainSource.includes('characterSelectionLocked: false'),'new saves must begin with character selection unlocked');
assert.ok(mainSource.includes('normalized.characterSelectionLocked = true'),'legacy saves must migrate to locked character selection');
assert.ok(mainSource.includes('state.characterSelectionLocked = true'),'character and starting type must lock after confirmation');
assert.match(mainSource,/gameStarted = true; lastTick = Date\.now\(\); showScreen\('game'\)/,'returning players must resume the game after the locked selection screen');
assert.ok(mainSource.includes("typeof imported.characterSelectionLocked !== 'boolean') normalized.characterSelectionLocked = true"),'legacy imported saves must also migrate to locked selection');
assert.match(mainSource,/if\s*\(state\.characterSelectionLocked\)\s*return false/,'character build changes must be blocked after initial confirmation');
assert.match(uiControllerSource,/button\.disabled=Boolean\(progress\.activeClassId\)/,'class choices must be disabled after one class is selected');
assert.match(uiControllerSource,/button\.addEventListener\('click',event=>\{event\.preventDefault\(\);event\.stopPropagation\(\);if\(!progress\.activeClassId\)selectClass\(cls\.id\);\}\)/,'each available class choice must invoke the injected selection callback directly');
assert.match(mainSource,/職業已選定，無法更改/,'main must reject attempts to change an already selected class');

assert.equal(skillTree.length, 208, 'expected 208 class skill nodes');
assert.equal(characterTalents.length, 64, 'expected 64 character talent nodes');
assert.equal(skillEffects.length, skillTree.filter(n => n.node_type === 'passive').length + characterTalents.length, 'effects must cover all passive nodes and character talents');
const passiveNodes=skillTree.filter(node=>node.node_type==='passive');
assert.equal(passiveNodes.length,112,'all 112 class passive nodes must be explicitly covered');
assert.ok(passiveNodes.every(node=>node.description&&/Rank 5/.test(node.description)&&!node.description.includes('被動效果已資料化')),'all class passive nodes must show concrete Rank scaling and mechanics');
const effectById=new Map(skillEffects.map(effect=>[effect.effect_id,effect]));
const dynamicPassiveEffects=passiveNodes.map(node=>effectById.get(node.effect_id));
assert.equal(dynamicPassiveEffects.filter(effect=>effect.effect_type!=='stat_flat').length,48,'48 class passives must use event-driven mechanics');
assert.ok(new Set(dynamicPassiveEffects.map(effect=>effect.effect_type)).size>=7,'passive system must support diverse effect types');
const passiveTriggers=new Set(['always','before_skill_damage','before_damage_taken','on_skill_hit','on_critical','on_kill','on_damage_taken','on_dodge','on_status_applied','on_trap_trigger','before_heal','on_heal','on_counter','on_shield_gain']);
for(const effect of dynamicPassiveEffects){
 assert.ok(effect&&passiveTriggers.has(effect.trigger),'passive must declare a supported trigger: '+(effect&&effect.effect_id));
 assert.ok(Number.isFinite(Number(effect.per_rank_value))&&Number(effect.per_rank_value)>=0,'passive Rank growth must be numeric: '+effect.effect_id);
 assert.ok(Number(effect.chance)>=0&&Number(effect.chance)<=1&&Number(effect.chance_per_rank)>=0&&Number(effect.chance_per_rank)<=1,'passive proc chance must be bounded: '+effect.effect_id);
}
for(const cls of classMastery){
 const branchSignature=branch=>passiveNodes.filter(node=>node.class_id===cls.class_id&&node.branch_id===branch).map(node=>{const e=effectById.get(node.effect_id);return [e.effect_type,e.trigger,e.condition,e.target].join(':');}).sort().join('|');
 assert.notEqual(branchSignature('a'),branchSignature('b'),'A/B passive mechanics must differ for '+cls.class_id);
}

assert.equal(classSkills.length, 96, 'expected 96 class-specific active, chain and ultimate skills');
assert.equal(classSkillEffects.length, 108, 'expected 108 normalized class skill effect definitions');
assert.ok(classSkills.every(skill => skill.description && !/待效果模組完成|實際數值效果待/.test(skill.description)), 'all class skills must have concrete descriptions instead of placeholders');
for (const effect of classSkillEffects) { assert.ok(classSkillIds.has(effect.skill_id), 'class skill effect references unknown skill ' + effect.skill_id); assert.ok(['before_damage','on_cast','after_damage','on_trap_trigger'].includes(effect.trigger)); assert.ok(['execute_bonus','guard_reduction','heal_max_hp','lifesteal','deploy_trap','apply_status','shield_absorb','cleanse_status','evade_chance','counter_damage','reflect_damage','restore_resource','charge_next_attack','combo_hit_bonus'].includes(effect.effect_type)); assert.ok(Number(effect.chance) >= 0 && Number(effect.chance) <= 1); }
const playerStatusTypes = new Set(['poison','slow','freeze','stun','weaken_atk','weaken_def','silence']);
const monsterStatusTypes = new Set(['bleed_dot','burn_dot','poison_dot','stun','bind','silence','fear']);
for (const effect of classSkillEffects.filter(row => ['apply_status','cleanse_status'].includes(row.effect_type) && /^status:/.test(row.condition))) {
 const status = effect.condition.slice(7), allowed = effect.target === 'enemy' ? monsterStatusTypes : playerStatusTypes;
 assert.ok(allowed.has(status), 'class skill effect targets unsupported status ' + status + ' on ' + effect.target);
}

const classSkillByNode = new Map(classSkills.map(skill => [skill.node_id, skill]));
for (const node of skillTree) if (node.skill_id) assert.equal(node.description, classSkillByNode.get(node.node_id).description, 'skill tree description must match class skill definition ' + node.node_id);
for (const node of skillTree) { if (['active','chain','ultimate'].includes(node.node_type)) { assert.ok(classSkillIds.has(node.skill_id), 'active node missing class skill ' + node.node_id); assert.equal(classSkillByNode.get(node.node_id).class_id, node.class_id); } else assert.equal(node.skill_id, '', 'passive node must not reference an active skill'); }
for (const skill of classSkills) { assert.ok(['active','chain','ultimate'].includes(skill.skill_type)); assert.ok(['damage','multi_hit','execute','drain_strike','heal_strike','guard_strike','shield_strike','freeze_strike','trap_deploy','trap_poison'].includes(skill.effect_type)); assert.ok(Number(skill.resource_cost) >= 0 && Number(skill.power_multiplier) > 0 && Number(skill.cooldown_turns) >= 1); }
assert.ok(loaderSource.includes("'skill_effects.csv','class_skills.csv','class_skill_effects.csv'"), 'loader must require normalized class skill effect data');
assert.ok(mainSource.includes("loadCSV('class_skill_effects.csv')"), 'main must load normalized class skill effects');
assert.ok(mainSource.includes('TalesWeaverClassSkillSystem.create'), 'main must initialize class skill runtime');
assert.ok(combatSource.includes('getClassSkill()') && !combatSource.includes('skillsById[state.skill]'), 'combat must use class skill runtime instead of legacy four-skill selection');
assert.ok(htmlSource.includes('systems/class-skill-system.js?v=20261214-7'), 'HTML must load updated class skill runtime');
const passiveEffectTypes=new Set(['stat_flat','damage_bonus','damage_reduction','next_skill_bonus','resource_restore','apply_status','counter_damage','heal','heal_bonus','shield_absorb']);
for(const effect of skillEffects){
 assert.ok(passiveEffectTypes.has(effect.effect_type),'unsupported passive effect type '+effect.effect_type);
 if(effect.effect_type==='stat_flat')assert.ok(['hp','sp','mp','atk','matk','def','mdef','stab','hack','int','dex','agi','mr','critPct','evasionPct','accuracyPct','attackSpeedPct','damageReductionPct'].includes(effect.target));
 else assert.ok(passiveTriggers.has(effect.trigger),'dynamic passive must declare a supported trigger: '+effect.effect_id);
 assert.ok(Number(effect.per_rank_value)>=0&&Number(effect.max_value)>=0,'passive effect values must be nonnegative: '+effect.effect_id);
}
assert.ok(loaderSource.includes("'class_mastery.csv','class_mastery_progression.csv','skill_tree.csv','character_talents.csv','character_talent_progression.csv','skill_effects.csv'"), 'data loader must require class and talent tables');
assert.equal(talentProgression.length,200,'character talent progression must cover levels 1–200');
let talentPointTotal=0;talentProgression.forEach((row,index)=>{assert.equal(Number(row.character_level),index+1);assert.equal(Number(row.points_awarded),index%10===9?1:0);talentPointTotal+=Number(row.points_awarded);assert.equal(Number(row.cumulative_points),talentPointTotal);});
assert.equal(talentPointTotal,20,'character level milestones must grant 20 total talent points');
assert.ok(mainSource.includes("loadCSV('character_talent_progression.csv')"),'main must load independent talent progression');
assert.ok(mainSource.includes('talentProgression: talentProgressionRows'),'main must inject independent talent progression');
assert.ok(rewardSource.includes('grantCharacterTalentPoints(state.level)'),'character level-ups must award character talent points');
assert.ok(uiControllerSource.includes('data-talent-invest') || uiControllerSource.includes('talentInvest'),'talent UI must expose investment controls');
assert.ok(uiControllerSource.includes('resetCharacterTalentTree'),'talent UI must expose reset action');
assert.ok(mainSource.includes('TalesWeaverSkillTreeSystem.create'), 'main must validate skill tree tables during initialization');
assert.ok(mainSource.includes('TalesWeaverSkillEffectSystem.create'), 'main must initialize skill effect system');
assert.ok(mainSource.includes('skillEffectSystem.getBonuses(progress)'), 'passive skill bonuses must be merged into character stats');
assert.ok(htmlSource.includes('systems/skill-effect-system.js?v=20261214-5'), 'HTML must load skill effect system before main');
assert.ok(htmlSource.includes('systems/combat-system.js?v=20261214-8'), 'HTML must load updated passive combat integration');
assert.ok(htmlSource.includes('systems/ui-controller.js?v=20261214-3'), 'HTML must load complete skill effect detail UI');
assert.ok(htmlSource.includes('systems/skill-tree-system.js?v=20261213-46'), 'HTML must load skill tree system before main');
for (const id of ['classSkillPanel','classChoiceList','classMasterySummary','skillBranchTabs','skillNodeList','skillBuildSummary','characterTalentSummary']) assert.ok(htmlSource.includes('id="'+id+'"'), 'skill tree UI missing #' + id);
assert.match(uiControllerSource, /function renderSkillTree\(/, 'UI controller must render class and skill tree progress');
assert.match(uiControllerSource, /Object\.values\(skillTreeSystem\.classes\)\.filter\(cls=>!progress\.activeClassId\|\|cls\.id===progress\.activeClassId\)/, 'after class selection, only the permanently selected class should remain visible');
assert.match(uiControllerSource, /button\.dataset\.classId=cls\.id/, 'class choices must expose their class ID for delegated click handling');
assert.match(uiControllerSource, /skillNavLink\.addEventListener\('click'/, 'Skill navigation link must explicitly open and scroll to the class panel');
assert.match(uiControllerSource, /dataset\.nodeInvest/, 'skill tree UI must expose node investment actions');
assert.match(uiControllerSource, /invest\.disabled=rank>=node\.maxRank/, 'investment controls must remain clickable when requirements are unmet so the user receives a reason');
assert.match(uiControllerSource, /invest\.addEventListener\('click'/, 'skill investment must use a direct button click handler');
assert.match(uiControllerSource, /investClassNode\(node\.id\)/, 'direct investment handler must invoke the investment callback');
assert.match(uiControllerSource, /invest\.addEventListener\('click'/, 'investment clicks must be bound directly to each investment button');
assert.match(uiControllerSource, /investClassNode\(node\.id\)/, 'investment buttons must invoke the class node investment callback');
assert.match(uiControllerSource, /classSkillPanel,skillTreeSystem,skillEffectSystem,classSkillSystem,selectClass,investClassNode,resetClassTree,/, 'UI controller must receive the reset callback');
assert.match(uiControllerSource, /else if\(target\.dataset\.skillReset\)resetClassTree\(\)/, 'reset button must invoke the injected reset callback directly');
assert.doesNotMatch(uiControllerSource, /h\.resetClassTree\(\)/, 'reset button must not call a callback absent from the event-handler object');
assert.match(uiControllerSource, /restoreClassProgress,discardClassRecovery/, 'UI controller must receive both recovery callbacks');
assert.match(uiControllerSource, /saveRecoveryNotice/, 'skill UI must display preserved save recovery information');
assert.match(uiControllerSource, /target\.dataset\.saveRecovery==='restore'/, 'recovery restore control must invoke the validated restore callback');
assert.match(uiControllerSource, /target\.dataset\.saveRecovery==='discard'/, 'recovery discard control must invoke the discard callback');
assert.match(mainSource, /skillTreeSystem\.restoreRecovery\(current, state\.character, state\.level\)/, 'main must validate original progress before restoring it');
assert.match(mainSource, /skillTreeSystem\.discardRecovery\(current\)/, 'main must use the recovery discard API');

assert.doesNotMatch(uiControllerSource, /target\.dataset\.nodeInvest/, 'investment must not depend on the removed delegated click handler');
assert.match(uiControllerSource, /function createSkillDetail\(/, 'skill tree must provide expandable detailed descriptions for every node');
assert.match(uiControllerSource, /dataset\.skillDetail=node\.id/, 'every skill node must expose a details control');
assert.match(uiControllerSource, /data-skill-detail-panel/, 'skill details must be rendered in an accessible expandable panel');
assert.match(uiControllerSource, /skillEffectSystem\.effects\[node\.effectId\]/, 'passive skill details must read the real effect data');
assert.match(uiControllerSource, /skill\.powerMultiplier\+skill\.perRankMultiplier/, 'active skill details must calculate rank-specific power');
assert.match(uiControllerSource, /effect\.type==='charge_next_attack'/, 'skill details must explain charge-only skills');
assert.match(uiControllerSource, /effect\.type==='deploy_trap'/, 'skill details must explain trap deployment');
assert.match(uiControllerSource, /effect\.type==='combo_hit_bonus'/, 'skill details must explain additional combo hits');
assert.match(uiControllerSource, /skill\.description\|\|node\.description/, 'skill details must display the authored skill description');
assert.match(uiControllerSource, /前置路徑中的主動技能成功命中後自動觸發/, 'chain skill details must explain its prerequisite hit trigger');
assert.match(uiControllerSource, /skill\.resourceCost\+' '\+skill\.resourceType/, 'skill details must show resource cost and type');
assert.match(uiControllerSource, /skill\.resourceType==='MP'\?'魔法攻擊/, 'skill details must distinguish physical and magical attack scaling');
assert.match(uiControllerSource, /skill\.cooldownTurns\+' 回合'/, 'skill details must show cooldown');
assert.match(uiControllerSource, /node\.requiredMasteryLevel/, 'skill details must show mastery unlock requirement');
assert.match(uiControllerSource, /node\.prerequisiteNodeId/, 'skill details must show prerequisite nodes');
assert.match(mainSource, /classSkillPanel: \$\('classSkillPanel'\), skillTreeSystem, skillEffectSystem, classSkillSystem/, 'UI must receive actual passive effect data');
assert.ok(htmlSource.includes('.skill-detail-panel[hidden]'), 'skill detail panels must support collapsed state');
assert.match(htmlSource, /systems\/ui-controller\.js\?v=20261214-\d+/, 'HTML must load the detailed skill UI version with a dated cache key');
assert.match(uiControllerSource, /dataset\.buildSkill/, 'skill tree UI must expose Build rotation actions');
assert.match(mainSource, /investClassNode:/, 'main must connect skill node investment');
assert.match(mainSource, /selectClass:/, 'main must connect class selection');
assert.match(mainSource, /toggleBuildSkill:/, 'main must connect Build rotation controls');
assert.match(fs.readFileSync(path.join(root, 'js/systems/class-skill-system.js'), 'utf8'), /activeSkillsConfigured/, 'class skill runtime must honor configured Build rotation');
for (const row of skillTree) {
  if (row.node_type === 'passive') assert.ok(effectIds.has(row.effect_id), 'passive node missing effect ' + row.node_id);
  else assert.equal(row.effect_id, '', 'non-passive nodes must not apply passive stats ' + row.node_id);
  assert.ok(classIds.has(row.class_id), 'skill node references unknown class ' + row.node_id);
  assert.ok(['core','a','b'].includes(row.branch_id), 'invalid skill branch ' + row.node_id);
  assert.ok(['active','passive','chain','support','ultimate'].includes(row.node_type), 'invalid skill node type ' + row.node_id);
  assert.ok(Number(row.max_rank) >= 1 && Number(row.max_rank) <= 5, 'invalid skill max rank ' + row.node_id);
  assert.ok(Number(row.required_mastery_level) >= 1 && Number(row.required_mastery_level) <= 100, 'invalid mastery gate ' + row.node_id);
  if (row.prerequisite_node_id) {
    const parent = skillTree.find(node => node.node_id === row.prerequisite_node_id);
    assert.ok(parent, 'missing skill prerequisite ' + row.node_id);
    assert.equal(parent.class_id, row.class_id, 'cross-class skill prerequisite ' + row.node_id);
    assert.ok(Number(row.prerequisite_rank) >= 1 && Number(row.prerequisite_rank) <= Number(parent.max_rank), 'invalid prerequisite rank ' + row.node_id);
  }
}
const classPrefixes = { swordsman: 'sw', guardian: 'gd', berserker: 'bz', duelist: 'du', martial_artist: 'ma', scout: 'sc', elementalist: 'el', cleric: 'cl' };
const ultimateNames = {
  swordsman: ['無雙劍舞','天崩斬'], guardian: ['絕對壁壘','王者反擊'],
  berserker: ['血色終焉','深淵魔劍'], duelist: ['絕命突刺','無懈決鬥'],
  martial_artist: ['百裂奧義','崩山擊'], scout: ['暗影處刑','絕境獵場'],
  elementalist: ['元素風暴','原初元素'], cleric: ['神聖救贖','天罰降臨']
};
for (const classId of classIds) {
  const rows = skillTree.filter(row => row.class_id === classId);
  assert.ok(rows.every(row => row.node_id.startsWith(classPrefixes[classId] + '_')), 'node ID prefix must match class ' + classId);
  assert.equal(rows.filter(row => row.branch_id === 'core').length, 8, 'core node count ' + classId);
  assert.equal(rows.filter(row => row.branch_id === 'a').length, 9, 'branch A node count including ultimate ' + classId);
  assert.equal(rows.filter(row => row.branch_id === 'b').length, 9, 'branch B node count including ultimate ' + classId);
  const ultimates = rows.filter(row => row.node_type === 'ultimate').sort((a,b) => a.branch_id.localeCompare(b.branch_id));
  assert.equal(ultimates.length, 2, 'two ultimate nodes per class ' + classId);
  assert.deepEqual(ultimates.map(row => row.node_name), ultimateNames[classId], 'ultimate names must match class design ' + classId);
  assert.ok(ultimates[0].exclusive_group && ultimates[0].exclusive_group === ultimates[1].exclusive_group, 'ultimate nodes must share exclusive group ' + classId);
}
for (const row of characterTalents) {
  assert.ok(effectIds.has(row.effect_id), 'character talent missing effect ' + row.talent_id);
  assert.ok(characterIds.has(row.character_id), 'talent references unknown character ' + row.talent_id);
  assert.ok(['a','b'].includes(row.branch_id), 'invalid talent branch ' + row.talent_id);
  if (row.prerequisite_talent_id) {
    const parent = characterTalents.find(talent => talent.talent_id === row.prerequisite_talent_id);
    assert.ok(parent, 'missing talent prerequisite ' + row.talent_id);
    assert.equal(parent.character_id, row.character_id, 'cross-character talent prerequisite ' + row.talent_id);
    assert.equal(parent.branch_id, row.branch_id, 'cross-branch talent prerequisite ' + row.talent_id);
  }
}
const monsterIds = unique(monsters, 'monster_id'), itemIds = unique(items, 'item_id');
assert.ok(equipment.every(row => itemIds.has(row.item_id)), 'all equipment bases must have item definitions');
const affixIds = unique(affixes, 'affix_id'), npcIds = unique(npcs, 'npc_id');
unique(maps, 'map_id'); unique(equipment, 'item_id'); unique(recipes, 'recipe_id');
assert.equal(equipment.length, 270, 'equipment catalog must contain 270 base items');
for (const slot of ['weapon','head','body','hands','feet','accessory']) assert.equal(equipment.filter(row => row.slot === slot).length, 45, 'each equipment slot must contain 45 base items: ' + slot);
assert.equal(Math.min(...equipment.map(row => Number(row.required_level))), 1);
assert.equal(Math.max(...equipment.map(row => Number(row.required_level))), 200);
for (const row of equipment) for (const stat of ['atk','matk','def','mdef','hp','sp','mp','stab','hack','int','dex','agi','mr']) assert.ok(Number.isFinite(Number(row[stat])), 'equipment stat missing: ' + row.item_id + ':' + stat);
unique(quests, 'quest_id'); unique(achievements, 'achievement_id');
assert.equal(affixes.length, 60);
assert.equal(effects.length, affixes.length);
for (const row of effects) assert.ok(affixIds.has(row.affix_id), 'orphan effect ' + row.affix_id);
for (const row of affixes) assert.ok(effects.some(e => e.affix_id === row.affix_id), 'affix missing effect ' + row.affix_id);
for (const row of maps) {
  for (const id of row.monster_ids.split(';').filter(Boolean)) assert.ok(monsterIds.has(id), 'map missing monster ' + id);
  if (row.boss_id) assert.ok(monsterIds.has(row.boss_id), 'map missing boss ' + row.boss_id);
}
for (const row of monsters) {
  const drops = row.drop_item_ids.split(';').filter(Boolean), rates = row.drop_rates.split(';').filter(Boolean);
  assert.equal(drops.length, rates.length, 'drop/rate mismatch ' + row.monster_id);
  for (const id of drops) assert.ok(itemIds.has(id), 'monster missing item ' + id);
}
for (const row of equipment) assert.ok(itemIds.has(row.item_id), 'equipment missing item ' + row.item_id);
for (const row of recipes) {
  assert.ok(itemIds.has(row.result_item_id), 'recipe missing output ' + row.recipe_id);
  for (const key of ['material_1_id','material_2_id','material_3_id']) if (row[key]) assert.ok(itemIds.has(row[key]), 'recipe missing material ' + row[key]);
}
for (const row of compatibility) assert.ok(affixIds.has(row.affix_a_id) && affixIds.has(row.affix_b_id), 'invalid compatibility ' + row.rule_id);
for (const row of stock) assert.ok(npcIds.has(row.npc_id) && itemIds.has(row.item_id), 'invalid shop stock ' + row.npc_id + ':' + row.item_id);
const metrics = new Set(['kills','level','maps_visited','crafted_count','boss_kills','boss_clears','completed_quests']);
const bossIds = [...new Set(maps.map(row => row.boss_id).filter(Boolean))];
assert.match(questSource, /if\s*\(q\.rewardItemId\)/, 'quest item rewards must be granted');
assert.match(rewardSource, /state\.bossCooldowns\[foe\.id\]=Date\.now\(\)\+24\*60\*60\*1000/, 'boss win starts 24h cooldown');
assert.match(questSource, /q\.target==='any_boss'/, 'repeatable bounty supports any boss');
assert.match(questSource, /timeZone:'Asia\/Taipei'/, 'daily quests reset in Taiwan timezone');
assert.match(questSource, /state\.dailyQuestCompletions\[q\.id\]/, 'daily completion counts persist');
assert.match(achievementSource, /if\(a\.rewardItemId\)/, 'achievement item rewards must be granted');
for (const row of quests) {
  assert.equal(Object.keys(row).length, 12, 'quest row must contain 12 columns: ' + row.quest_id);
  if (row.quest_type === 'repeatable') {
    assert.ok(Number(row.daily_limit) >= 1 && Number(row.daily_limit) <= 10, 'invalid repeatable quest daily limit ' + row.quest_id);
    assert.ok(Number(row.reward_exp) > 0 && Number(row.reward_gold) > 0, 'repeatable quest must reward EXP and gold ' + row.quest_id);
  }
  if (row.target_type === 'boss' && row.target_id === 'any_boss') {
    assert.equal(row.quest_type, 'repeatable', 'any_boss only valid for repeatable quest');
  } else if (row.target_type === 'boss') {
    assert.ok(monsterIds.has(row.target_id), 'quest missing boss target ' + row.quest_id);
    assert.ok(monsters.some(m => m.monster_id === row.target_id && String(m.monster_type).toUpperCase() === 'BOSS'), 'quest target is not a boss ' + row.quest_id);
  } else if (row.target_type === 'kill_name') {
    assert.ok(monsterIds.has(row.target_id), 'quest missing monster target ' + row.quest_id);
  }
}
for (const row of achievements) {
  assert.ok(metrics.has(row.condition_type), 'unsupported achievement metric ' + row.condition_type);
  assert.ok(Number.isFinite(Number(row.condition_value)), 'invalid achievement threshold ' + row.achievement_id);
  const threshold = Number(row.condition_value);
  if (row.condition_type === 'level') assert.ok(threshold <= 200, 'unreachable level achievement ' + row.achievement_id);
  if (row.condition_type === 'maps_visited') assert.ok(threshold <= maps.length, 'unreachable map achievement ' + row.achievement_id);
  if (row.condition_type === 'boss_kills' || row.condition_type === 'boss_clears') assert.ok(threshold <= bossIds.length, 'unreachable boss achievement ' + row.achievement_id);
  if (row.condition_type === 'completed_quests') assert.ok(threshold <= quests.filter(q => q.quest_type !== 'repeatable').length, 'unreachable unique quest achievement ' + row.achievement_id);
}
const allBosses = achievements.find(a => a.achievement_id === 'boss_all');
assert.ok(Number(allBosses.condition_value) <= bossIds.length, 'unique boss achievement is unreachable');
assert.match(rewardSource, /Progression\.applyExperience\(state\.level,state\.exp,amount,Progression\.TABLE_MAX_LEVEL\)/, 'gameplay EXP must use the level 200 cap');
const normalizerSource = fs.readFileSync(path.join(root, 'js/core/save-normalizer.js'), 'utf8');
assert.match(normalizerSource, /characterSelectionLocked:\s*saved\.characterSelectionLocked\s*===\s*true/,'save normalization must persist the one-time character selection lock');
assert.match(normalizerSource, /safeInt\(saved\.level, defaults\.level, 1, 200\)/, 'save normalization must preserve levels through 200');
assert.match(normalizerSource, /normalizedLevel >= 200 \? 0 :/, 'only level 200 should clear remaining EXP');
assert.equal((combatSource.match(/monsterAffixEffect\(target, 'proc_poison'\)/g) || []).length, 1, 'poison proc must be evaluated once per enemy attack');
for (const code of ['proc_slow','proc_weaken_atk','proc_weaken_def','proc_stagger','proc_freeze']) {
  assert.equal(combatSource.split("monsterAffixEffect(target, '" + code + "')").length - 1, 1, code + ' must be evaluated once per enemy attack');
}
assert.equal(progression.length, 200);
assert.deepEqual(progression.map(r => Number(r.level)), Array.from({length:200}, (_,i)=>i+1));
console.log('Game data integrity checks passed: ' + [monsters,maps,items,equipment,recipes,quests,achievements,affixes,effects,rules,compatibility,progression,npcs,stock].map(x=>x.length).join('/') + ' rows.');

assert.ok(mainSource.includes('TalesWeaverEquipmentAffixEffectSystem.create'),'main must initialize equipment affix runtime');
assert.ok(htmlSource.includes('equipment-affix-effect-system.js?v=20261214-1'),'HTML must load equipment affix runtime');
assert.ok(combatSource.includes("triggerEquipmentAffixes('on_hit'"),'combat must execute offensive equipment affixes');
assert.ok(combatSource.includes("triggerEquipmentAffixes('on_damage_taken'"),'combat must execute defensive equipment affixes');
assert.ok(combatSource.includes("triggerEquipmentAffixes('on_lethal'"),'combat must execute lethal protection affixes');
assert.ok(rewardSource.includes("triggerEquipmentAffixes('on_kill'"),'rewards must execute kill-triggered affixes');
assert.ok(equipmentAffixEffectSource.includes("case 'lifesteal'"),'affix runtime must implement life-steal');
assert.ok(equipmentAffixEffectSource.includes("case 'revive'"),'affix runtime must implement revive');


const crystalCaveIndex = maps.findIndex(map => map.map_id === 'crystalcave');
assert.notEqual(crystalCaveIndex, -1, 'Crystal Cave must exist in map data');
const reducedMonsterIds = new Set(maps.slice(crystalCaveIndex).flatMap(map => [
  ...String(map.monster_ids || '').split(';').filter(Boolean),
  map.boss_id
].filter(Boolean)));
const monsterById = new Map(monsters.map(monster => [monster.monster_id, monster]));
const reducedCombatStats = ['hp', 'atk', 'def', 'matk', 'mdef', 'dex', 'agi'];
assert.equal(reducedMonsterIds.size, 98, 'Crystal Cave onward must cover 98 unique monsters and regional bosses');
for (const id of reducedMonsterIds) {
  const monster = monsterById.get(id);
  assert.ok(monster, 'missing Crystal Cave onward monster: ' + id);
  for (const stat of reducedCombatStats) {
    assert.ok(Number.isFinite(Number(monster[stat])) && Number(monster[stat]) >= 0,
      id + ' must have a valid reduced ' + stat);
  }
}
assert.deepEqual(reducedCombatStats.map(stat => Number(monsterById.get('mon_crystal_bug')[stat])),
  [2800, 35, 3, 0, 2, 16, 13], 'Crystal Cave regular monster stats must be reduced by 20%');
assert.deepEqual(reducedCombatStats.map(stat => Number(monsterById.get('crystal_colossus')[stat])),
  [38688, 62, 8, 0, 3, 26, 26], 'Crystal Cave boss stats must include the undergeared TTK recalibration');
assert.deepEqual(reducedCombatStats.map(stat => Number(monsterById.get('eternal_core')[stat])),
  [472270, 147, 41, 170, 33, 160, 160], 'final-map boss stats must include the undergeared TTK recalibration');
assert.equal(Number(monsterById.get('mon_crystal_bug').exp), 290, 'monster EXP must remain unchanged');
assert.equal(Number(monsterById.get('mon_crystal_bug').gold_min), 55, 'monster gold must remain unchanged');
assert.equal(Number(monsterById.get('mon_jelly_chicken').hp), 110, 'monsters before Crystal Cave must remain unchanged');
