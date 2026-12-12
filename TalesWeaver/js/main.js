// TalesWeaver - extracted game logic from TalesWeaver_第二階段_擴充版.html
// Equipment instances are persisted by instanceId; legacy item stacks migrate without deletion.
// Phase 0: behavior-preserving extraction. Logic is intentionally kept together
// until each subsystem can be separated and regression-tested safely.

(async function () {
      'use strict';
      const SAVE_KEY = 'talesweaver_idle_prototype_v1';
      const SAVE_BACKUP_KEY = SAVE_KEY + '_backup';
      const SAVE_VERSION = 3;
      const MAX_OFFLINE_MS = 8 * 60 * 60 * 1000;
      const { parseCSV, loadCSV } = window.TalesWeaverData;
      const CombatRules = window.TalesWeaverCombatRules;
      const { isRecord, safeInt } = window.TalesWeaverCore;
      const { parseBossAbilities } = window.TalesWeaverDataParsers;
      const { validateImport } = window.TalesWeaverSaveValidator;
      const Progression = window.TalesWeaverProgression;
      async function loadCharacters() {
        const rows = await loadCSV('characters.csv');
        const result = {};
        rows.forEach(row => {
          const id = String(row.character_id || '').trim();
          if (!id) return;
          if (!result[id]) result[id] = {
            name: row.name,
            bonus: Number(row.bonus) || 0,
            portrait: row.portrait,
            fullBody: row.full_body,
            starts: []
          };
          result[id].starts.push({
            weapon: row.weapon,
            type: row.type,
            hp: Number(row.hp), mp: Number(row.mp), sp: Number(row.sp),
            stab: Number(row.stab), hack: Number(row.hack), int: Number(row.int),
            def: Number(row.def), mr: Number(row.mr), dex: Number(row.dex), agi: Number(row.agi)
          });
        });
        if (Object.keys(result).length !== 8 || Object.values(result).some(character => character.starts.length !== 3)) {
          throw new Error('characters.csv 資料驗證失敗：預期 8 名角色、每名角色 3 種型態');
        }
        return result;
      }
      const [characters, monsterRows, mapRows, skillRows, economyRows, questRows, recipeRows, achievementRows, itemRows, equipmentRows, levelProgressionRows, monsterAffixRows, monsterAffixEffectRows, monsterAffixRuleRows, monsterAffixCompatibilityRows, equipmentQualityRows, equipmentAffixRows, upgradeRateRows, upgradeProtectionRows, durabilityRows, equipmentUpgradeCostRows, equipmentRepairRows, npcRows, shopInventoryRows] = await Promise.all([
        loadCharacters(),
        loadCSV('monsters.csv'),
        loadCSV('maps.csv'),
        loadCSV('skills.csv'),
        loadCSV('economy.csv'),
        loadCSV('quests.csv'),
        loadCSV('recipes.csv'),
        loadCSV('achievements.csv'),
        loadCSV('items.csv'),
        loadCSV('equipment.csv'),
        loadCSV('level_progression.csv'),
        loadCSV('monster_affixes.csv'),
        loadCSV('monster_affix_effects.csv'),
        loadCSV('monster_affix_rules.csv'),
        loadCSV('monster_affix_compatibility.csv'), loadCSV('equipment_quality.csv'), loadCSV('equipment_affixes.csv'), loadCSV('upgrade_rates.csv'), loadCSV('upgrade_protection.csv'), loadCSV('durability.csv'), loadCSV('equipment_upgrade_costs.csv'), loadCSV('equipment_repair.csv'), loadCSV('npcs.csv'), loadCSV('shop_inventory.csv')
      ]);
      Progression.loadTable(levelProgressionRows);
      const monsterAffixGenerator = window.TalesWeaverMonsterAffixSystem.create({
        affixes: monsterAffixRows,
        effects: monsterAffixEffectRows,
        rules: monsterAffixRuleRows,
        compatibility: monsterAffixCompatibilityRows
      });
      const monsterAffixDefinitions = Object.fromEntries(monsterAffixRows.map(row => [String(row.affix_id).trim(), row]));
      const economyConfig = Object.fromEntries(economyRows.map(row => [String(row.parameter || '').trim(), Number(row.value)]));
      const economyDefaults = { battle_fee_rate: .08, recovery_fee_rate: .015, boss_clear_bonus: 0, weapon_upgrade_cap: 30, weapon_upgrade_base_cost: 45, weapon_upgrade_cost_exponent: 1.45 };
      Object.entries(economyDefaults).forEach(([key, fallback]) => {
        if (!Number.isFinite(economyConfig[key])) economyConfig[key] = fallback;
      });
      if (economyConfig.battle_fee_rate < 0 || economyConfig.battle_fee_rate > .5 ||
          economyConfig.recovery_fee_rate < 0 || economyConfig.recovery_fee_rate > .5 || economyConfig.boss_clear_bonus < 0 ||
          economyConfig.weapon_upgrade_cap < 1 || economyConfig.weapon_upgrade_cap > 100 ||
          economyConfig.weapon_upgrade_base_cost < 1 || economyConfig.weapon_upgrade_cost_exponent < 1) {
        throw new Error('economy.csv 經濟參數超出安全範圍');
      }
      const skillsById = Object.fromEntries(skillRows.map(row => {
        const id = String(row.skill_id || '').trim();
        const number = key => Number(row[key]);
        if (!id || !Number.isFinite(number('resource_cost')) || number('resource_cost') < 0 ||
            !Number.isFinite(number('power_multiplier')) || number('power_multiplier') < 0 ||
            !['SP', 'MP'].includes(String(row.resource_type || '').toUpperCase()) ||
            !['damage', 'exp_bonus'].includes(String(row.effect_type || 'damage')) ||
            (Number(row.hit_count) || 1) < 1 || (Number(row.hit_count) || 1) > 10) {
          throw new Error('skills.csv 技能設定無效：' + (id || '空白 ID'));
        }
        return [id, { id, name: String(row.name || id), type: String(row.skill_type || '物理'),
          resourceType: String(row.resource_type || 'SP').toUpperCase(), resourceCost: number('resource_cost'),
          powerMultiplier: number('power_multiplier'), intScaling: Number(row.int_scaling) || 0,
          duration: Math.max(0, Number(row.duration) || 0), cooldown: Math.max(0, Number(row.cooldown) || 0),
          effectType: String(row.effect_type || 'damage'), effectValue: Number(row.effect_value) || 0,
          hitCount: Math.max(1, Math.floor(Number(row.hit_count) || 1)),
          targetType: String(row.target_type || '單體'), description: String(row.description || ''),
          requiredLevel: Math.max(1, number('required_level') || 1) }];
      }));
      if (!Object.keys(skillsById).length || new Set(skillRows.map(row => row.skill_id)).size !== skillRows.length) throw new Error('skills.csv 沒有技能或存在重複 skill_id');
      const monsterIdSet = new Set(monsterRows.map(row => String(row.monster_id || '').trim()).filter(Boolean));
      if (monsterIdSet.size !== monsterRows.length) throw new Error('monsters.csv 存在空白或重複 monster_id');
      const monstersById = Object.fromEntries(monsterRows.map(row => {
        const id = String(row.monster_id || '').trim();
        const number = (key, fallback = 0) => {
          const value = Number(row[key]);
          return Number.isFinite(value) ? value : fallback;
        };
        const dropIds = String(row.drop_item_ids || '').split(';').map(value => value.trim()).filter(Boolean);
        const dropRates = String(row.drop_rates || '').split(';').map(value => {
          const rate = Number(value);
          return Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : 0;
        });
        return [id, {
          id, name: String(row.name || id), level: Math.max(1, number('level', 1)),
          hp: Math.max(1, number('hp', 1)), atk: Math.max(0, number('atk')),
          def: Math.max(0, number('def')), matk: Math.max(0, number('matk')),
          mdef: Math.max(0, number('mdef')), dex: Math.max(0, number('dex', number('level', 1))),
          agi: Math.max(0, number('agi', number('level', 1))),
          exp: Math.max(0, number('exp')), goldMin: Math.max(0, number('gold_min')),
          goldMax: Math.max(number('gold_min'), number('gold_max')),
          gold: Math.max(0, number('gold_min')),
          monsterType: String(row.monster_type || '普通'),
          dropItemIds: dropIds, dropRates,
          dropItemId: dropIds[0] || null, dropRate: dropRates[0] || 0,
          bossPhase: Math.max(1, number('boss_phase', 1)),
          specialAbilities: parseBossAbilities(row.special_abilities),
          image: String(row.image || '')
        }];
      }));
      const maps = mapRows.map(row => {
        const id = String(row.map_id || '').trim();
        const monsterIds = String(row.monster_ids || '').split(';').map(value => value.trim()).filter(Boolean);
        if (!id || !monsterIds.length) throw new Error('maps.csv 地圖 ID 或 monster_ids 不可空白');
        const foes = monsterIds.map(monsterId => {
          const monster = monstersById[monsterId];
          if (!monster) throw new Error('maps.csv 引用不存在的魔物：' + id + ' / ' + monsterId);
          if (String(monster.monsterType).toUpperCase() === 'BOSS') throw new Error('maps.csv 一般魔物清單不可放入 BOSS：' + monsterId);
          return { ...monster, gold: monster.goldMin + Math.floor(Math.random() * (monster.goldMax - monster.goldMin + 1)), isBoss: false };
        });
        const bossId = String(row.boss_id || '').trim();
        const bossData = bossId ? monstersById[bossId] : null;
        if (bossId && (!bossData || String(bossData.monsterType).toUpperCase() !== 'BOSS')) {
          throw new Error('maps.csv 首領 ID 無效或不是 BOSS：' + id + ' / ' + bossId);
        }
        const levels = foes.map(foe => foe.level);
        return {
          id, name: String(row.name || id), description: String(row.description || ''),
          minLevel: Math.max(1, Number(row.min_level) || Math.min(...levels)),
          maxLevel: Math.max(1, Number(row.max_level) || Math.max(...levels)),
          requirement: Math.max(1, Number(row.required_level) || 1),
          image: String(row.background || '').replace('assets/', ''),
          unlockCondition: String(row.unlock_condition || ''),
          foes,
          boss: bossData ? {
            ...bossData,
            gold: bossData.goldMin + Math.floor(Math.random() * (bossData.goldMax - bossData.goldMin + 1)),
            isBoss: true
          } : null
        };
      });
      if (!maps.length || new Set(maps.map(map => map.id)).size !== maps.length) {
        throw new Error('maps.csv 沒有有效地圖或存在重複 map_id');
      }
      // maps.csv 定義地圖與魔物配置；monsters.csv 定義所有一般魔物及首領數值。
      // 物品與裝備資料以 items.csv、equipment.csv 為唯一執行時來源。
      const equipmentByItemId = Object.fromEntries(equipmentRows.map(row => [row.item_id, row]));
      const equipmentStatFields = {
        atk: 'atk', matk: 'matk', def: 'def', mdef: 'mdef',
        hp: 'hp', sp: 'sp', mp: 'mp'
      };
      const itemDefinitions = Object.fromEntries(itemRows.map(row => {
        const id = String(row.item_id || '').trim();
        if (!id) throw new Error('items.csv 存在空白 item_id');
        const equipment = equipmentByItemId[id];
        const stats = {};
        if (equipment) {
          Object.entries(equipmentStatFields).forEach(([field, stat]) => {
            const value = Number(equipment[field]) || 0;
            if (value) stats[stat] = value;
          });
        }
        const item = {
          name: row.name,
          category: row.category,
          description: row.description,
          sellPrice: Math.max(0, Number(row.sell_price) || 0),
          buyPrice: Math.max(0, Number(row.buy_price) || 0),
          sellable: String(row.sellable).toLowerCase() === 'true',
          usable: String(row.usable).toLowerCase() === 'true',
          maxStack: Math.max(1, Number(row.max_stack) || 1),
          icon: row.icon || '',
          equipSlot: equipment ? equipment.slot : null,
          requiredLevel: equipment ? Math.max(1, Number(equipment.required_level) || 1) : 1,
          requiredStats: equipment ? {
            stab: Number(equipment.required_stab) || 0,
            hack: Number(equipment.required_hack) || 0,
            int: Number(equipment.required_int) || 0,
            def: Number(equipment.required_def) || 0,
            agi: Number(equipment.required_agi) || 0,
            dex: Number(equipment.required_dex) || 0,
            mr: Number(equipment.required_mr) || 0
          } : {},
          stats
        };
        if (equipment && !['weapon','head','body','hands','feet','accessory'].includes(equipment.slot)) {
          throw new Error('equipment.csv 裝備部位無效：' + id);
        }
        return [id, item];
      }));
      const missingEquipmentItems = equipmentRows.filter(row => !Object.prototype.hasOwnProperty.call(itemDefinitions, row.item_id));
      if (missingEquipmentItems.length) throw new Error('equipment.csv 引用了不存在的物品：' + missingEquipmentItems.map(row => row.item_id).join(', '));
      const shopSystem = window.TalesWeaverShopSystem.create({ npcs: npcRows, inventory: shopInventoryRows, items: itemDefinitions });
      if (new Set(itemRows.map(row => row.item_id)).size !== itemRows.length) throw new Error('items.csv 存在重複 item_id');
      const itemIdByName = Object.create(null);
      Object.entries(itemDefinitions).forEach(([id, item]) => { itemIdByName[item.name] = id; });
      const equipmentSlots = [
        ['weapon', '武器'], ['head', '頭部'], ['body', '身體'],
        ['hands', '手部'], ['feet', '腳部'], ['accessory', '飾品']
      ];
      const equipmentDropPools = [
        { maxFoeLevel: 7, ids: ['gear_training_blade','gear_cloth_band','gear_leather_armor','gear_cloth_gloves','gear_traveler_boots','gear_copper_ring'] },
        { maxFoeLevel: 12, ids: ['gear_iron_sword','gear_leather_cap','gear_chain_armor','gear_hunter_gloves','gear_wind_boots','gear_mana_pendant'] },
        { maxFoeLevel: 17, ids: ['gear_mage_staff','gear_scout_hood','gear_scale_armor','gear_precision_gauntlets','gear_swift_boots','gear_guard_amulet'] },
        { maxFoeLevel: 24, ids: ['gear_forest_blade'] },
        { maxFoeLevel: 30, ids: ['gear_crystal_hood'] },
        { maxFoeLevel: 40, ids: ['gear_ember_armor'] },
        { maxFoeLevel: 54, ids: ['gear_frost_boots'] },
        { maxFoeLevel: 66, ids: ['gear_ancient_staff'] },
        { maxFoeLevel: 82, ids: ['gear_rift_gauntlets'] },
        { maxFoeLevel: 99, ids: ['gear_dragon_circlet'] }
      ];
      if (equipmentDropPools.some(pool => !pool.ids.length || pool.ids.some(id => !itemDefinitions[id] || !itemDefinitions[id].equipSlot))) {
        throw new Error('裝備掉落池引用不存在或非裝備物品');
      }
      const craftingRecipes = recipeRows.map(row => {
        const ingredients = {};
        [1, 2, 3].forEach(index => {
          const id = String(row['material_' + index + '_id'] || '').trim();
          const count = Number(row['material_' + index + '_count']) || 0;
          if (id && count > 0) ingredients[id] = count;
        });
        return {
          id: row.recipe_id,
          output: row.result_item_id,
          level: Number(row.required_level),
          gold: Number(row.gold_cost),
          ingredients
        };
      });
      if (!craftingRecipes.length || craftingRecipes.some(recipe =>
        !recipe.id || !recipe.output || !Number.isFinite(recipe.level) ||
        !Number.isFinite(recipe.gold) || recipe.gold < 0 ||
        !Object.keys(recipe.ingredients).length
      )) throw new Error('recipes.csv 資料驗證失敗');
      const questDefinitions = questRows.map(row => ({
        id: row.quest_id,
        name: row.name,
        description: row.description,
        questType: String(row.quest_type || '支線'), repeatable: String(row.quest_type || '').toLowerCase() === 'repeatable', dailyLimit: Math.max(1, Math.min(10, Number(row.daily_limit) || 1)),
        type: row.target_type === 'kill_any' ? 'kill_any' : (row.target_type === 'boss' ? 'boss' : 'kill_name'),
        target: row.target_type === 'kill_name'
          ? ((monstersById[row.target_id] && monstersById[row.target_id].name) || row.target_id)
          : row.target_id,
        amount: Number(row.target_count),
        exp: Number(row.reward_exp),
        gold: Number(row.reward_gold),
        rewardItemId: row.reward_item_id || null,
        requiredLevel: Number(row.required_level) || 1
      }));
      if (!questDefinitions.length || questDefinitions.some(quest =>
        !quest.id || !Number.isFinite(quest.amount) || quest.amount < 1 ||
        !Number.isFinite(quest.exp) || !Number.isFinite(quest.gold) ||
        !Number.isFinite(quest.requiredLevel)
      )) throw new Error('quests.csv 資料驗證失敗');
      const achievementMetric = {
        kills: st => st.kills,
        level: st => st.level,
        maps_visited: st => st.mapsVisited.length,
        crafted_count: st => st.craftedCount,
        boss_kills: st => st.bossKills,
        boss_clears: st => st.bossClears.length,
        completed_quests: st => Array.isArray(st.completedQuestIds) ? st.completedQuestIds.length : 0
      };
      const achievementDefinitions = achievementRows.map(row => {
        const metric = achievementMetric[row.condition_type];
        const threshold = Number(row.condition_value);
        if (!metric || !Number.isFinite(threshold) || threshold < 0) {
          throw new Error('achievements.csv 條件設定無效：' + row.achievement_id);
        }
        return {
          id: row.achievement_id,
          name: row.name,
          description: row.description,
          reward: Number(row.reward_gold) || 0,
          rewardItemId: row.reward_item_id || null,
          test: state => metric(state) >= threshold
        };
      });
      if (!achievementDefinitions.length) throw new Error('achievements.csv 沒有成就資料');
      const validItemIds = new Set(Object.keys(itemDefinitions));
      monsterRows.forEach(row => {
        const ids = String(row.drop_item_ids || '').split(';').map(value => value.trim()).filter(Boolean);
        const rates = String(row.drop_rates || '').split(';').map(value => value.trim()).filter(Boolean);
        if (ids.length !== rates.length) throw new Error('魔物掉落物與掉落率數量不一致：' + row.monster_id);
        ids.forEach(id => { if (!validItemIds.has(id)) throw new Error('魔物掉落不存在的物品：' + row.monster_id + ' / ' + id); });
      });
      craftingRecipes.forEach(recipe => {
        if (!validItemIds.has(recipe.output)) throw new Error('配方成品不存在：' + recipe.id);
        Object.keys(recipe.ingredients).forEach(id => { if (!validItemIds.has(id)) throw new Error('配方素材不存在：' + recipe.id + ' / ' + id); });
      });
      questDefinitions.forEach(quest => { if (quest.rewardItemId && !validItemIds.has(quest.rewardItemId)) throw new Error('任務獎勵物品不存在：' + quest.id); });
      achievementDefinitions.forEach(achievement => { if (achievement.rewardItemId && !validItemIds.has(achievement.rewardItemId)) throw new Error('成就獎勵物品不存在：' + achievement.id); });

      const emptyEquipment = () => Object.fromEntries(equipmentSlots.map(([slot]) => [slot, null]));
      const defaults = {
        character: 'boris', startingType: 0, level: 1, exp: 0, gold: 50, kills: 0, statPoints: 0,
        stats: { stab: 3, hack: 4, dex: 1, agi: 1, int: 1, mr: 2, def: 3 },
        weapon: 0, potions: 5, map: 'crandia1', skill: 'slash', autoBattle: true,
        inventory: {}, equipment: emptyEquipment(), equipmentInstances: null, focusKillsRemaining: 0, playerStatusEffects: [], lastSeen: Date.now(), currentHp: null, currentSp: null, currentMp: null,
        foeIndex: null, enemyHp: null, monsterInstance: null, attackRemainder: 0, currentEnemyKind: 'normal', bossId: null, bossTurn: 0, bossPhase: 1, bossBleedTurns: 0,
        bossClears: [], bossCooldowns: {}, mapsVisited: ['crandia1'], activeQuestId: null, questProgress: 0, completedQuests: 0, completedQuestIds: [], dailyQuestCompletions: {}, dailyQuestDay: '', craftedCount: 0, bossKills: 0, achievementsUnlocked: []
      };
      const equipmentSystem=window.TalesWeaverEquipmentSystem.create({qualities:equipmentQualityRows,affixes:equipmentAffixRows,upgrades:upgradeRateRows,protection:upgradeProtectionRows,durability:durabilityRows});
      const equipmentUpgradeCosts=Object.fromEntries(equipmentUpgradeCostRows.map(row=>[String(row.upgrade_level),row]));
      const equipmentRepairConfig=equipmentRepairRows.find(row=>row.repair_id==='standard')||equipmentRepairRows[0];
      const equipmentAffixDefinitions=Object.fromEntries(equipmentAffixRows.map(row=>[row.affix_id,row]));
      const equipmentQualityDefinitions=Object.fromEntries(equipmentQualityRows.map(row=>[row.quality_id,row]));
      function equipmentQualityName(id){return equipmentQualityDefinitions[id]?.name||id;}
      const $ = (id) => document.getElementById(id);
      const saveManager = window.TalesWeaverSaveManager.createSaveManager(localStorage, SAVE_KEY, SAVE_BACKUP_KEY);
      let attemptedBackupRestore = false;
      const saveNormalizer = window.TalesWeaverSaveNormalizer.createSaveNormalizer({
        SAVE_VERSION, defaults, characters, statsFromStart, safeInt, isRecord,
        maps, itemDefinitions, itemIdByName, equipmentSlots, emptyEquipment,
        economyConfig, skillsById, questDefinitions, achievementDefinitions,
        monsterDefinitions: monstersById, monsterAffixDefinitions,
        monsterAffixRuleDefinitions: Object.fromEntries(monsterAffixRuleRows.map(row => [String(row.rank_id).trim(), row]))
      });
      const stateStore = window.TalesWeaverGameState.createStore(loadState());
      let state=stateStore.getState(),equipmentInstanceSequence=0;
      function newEquipmentInstanceId(){return 'gear-'+Date.now().toString(36)+'-'+(++equipmentInstanceSequence).toString(36)+'-'+Math.floor(Math.random()*0x7fffffff).toString(36);}
      function makeEquipmentInstance(itemId,legacy=false){const item=itemDefinitions[itemId];if(!item||!item.equipSlot)return null;const def={item_id:itemId,...item.stats};return legacy?equipmentSystem.createInstance(def,{instanceId:newEquipmentInstanceId(),quality:'common',affixes:[],durability:100,maxDurability:100}):equipmentSystem.generateInstance(def,{instanceId:newEquipmentInstanceId(),level:state.level});}
      if(!Array.isArray(state.equipmentInstances)){state.equipmentInstances=[];const oldSlots={...state.equipment};Object.entries(state.inventory||{}).forEach(([id,count])=>{if(!itemDefinitions[id]?.equipSlot)return;const quantity=safeInt(count,0,0,100000),reserved=Object.values(oldSlots).filter(Boolean).length,room=Math.max(0,5000-state.equipmentInstances.length-reserved),converted=Math.min(quantity,room);for(let i=0;i<converted;i++){const inst=makeEquipmentInstance(id,true);if(inst)state.equipmentInstances.push(inst);}if(converted>=quantity)delete state.inventory[id];else state.inventory[id]=quantity-converted;});state.equipment=emptyEquipment();equipmentSlots.forEach(([slot])=>{const id=oldSlots[slot];if(itemDefinitions[id]?.equipSlot===slot){const inst=makeEquipmentInstance(id,true);if(inst){state.equipmentInstances.push(inst);state.equipment[slot]=inst.instanceId;}}});}
      else{state.equipmentInstances=state.equipmentInstances.filter(inst=>equipmentSystem.validateInstance(inst,itemDefinitions));equipmentSlots.forEach(([slot])=>{const id=state.equipment[slot];if(id&&!state.equipmentInstances.some(inst=>inst.instanceId===id))state.equipment[slot]=null;});}
      let pendingCharacter = state.character;
      let pendingType = state.startingType;
      let gameStarted = false;
      let currentHp = Number.isFinite(state.currentHp)
        ? Math.max(1, Math.min(maxHp(), state.currentHp))
        : maxHp();
      let currentSp = Number.isFinite(state.currentSp)
        ? Math.max(0, Math.min(maxSp(), state.currentSp))
        : maxSp();
      let currentMp = Number.isFinite(state.currentMp)
        ? Math.max(0, Math.min(maxMp(), state.currentMp))
        : maxMp();
      const restoredFoe = Number.isInteger(state.foeIndex) ? currentMap().foes[state.foeIndex] : null;
      const restoredBoss = state.currentEnemyKind === 'boss' && currentMap().boss && currentMap().boss.id === state.bossId ? currentMap().boss : null;
      let currentFoe = restoredBoss || restoredFoe || pickFoe(currentMap());
      if (currentFoe.isBoss !== Boolean(restoredBoss)) currentFoe = { ...currentFoe, isBoss: Boolean(restoredBoss) };
      let monsterInstanceSequence = 0;
      function createMonsterInstance(foe, savedInstance = null) {
        if (!foe || foe.isBoss || String(foe.monsterType || '').toUpperCase() === 'BOSS') return null;
        const definition = monstersById[foe.id];
        if (!definition) throw new Error('無法建立怪物個體：找不到原始怪物 ' + foe.id);
        if (savedInstance && savedInstance.monsterId === foe.id) {
          try { return window.TalesWeaverMonsterInstance.restore(savedInstance, monstersById, monsterAffixDefinitions); }
          catch (_) { /* 舊版或損壞的個體資料不覆蓋整份玩家存檔；改建新個體。 */ }
        }
        const seed = Math.floor(Math.random() * 0x7fffffff);
        const generated = monsterAffixGenerator.generate(definition, {
          seed,
          mapLevel: Math.max(1, Number(currentMap().minLevel) || Number(definition.level) || 1)
        });
        monsterInstanceSequence += 1;
        const goldMin = Math.max(0, Number(generated.stats.goldMin) || 0);
        const goldMax = Math.max(goldMin, Number(generated.stats.goldMax) || goldMin);
        const rewardGold = goldMin + Math.floor(Math.random() * (goldMax - goldMin + 1));
        return window.TalesWeaverMonsterInstance.create(definition, generated, {
          instanceId: 'mi-' + seed.toString(36) + '-' + monsterInstanceSequence.toString(36),
          seed,
          currentHp: generated.stats.hp,
          rewardGold
        });
      }
      let currentMonsterInstance = createMonsterInstance(currentFoe, state.monsterInstance);
      function effectiveFoeStats(foe = currentFoe) {
        if (!foe || foe.isBoss || String(foe.monsterType || '').toUpperCase() === 'BOSS') return foe || {};
        return currentMonsterInstance && currentMonsterInstance.monsterId === foe.id
          ? { ...foe, ...currentMonsterInstance.stats }
          : foe;
      }
      function monsterAffixEffect(foe, effectCode) {
        if (!foe || foe.isBoss || !currentMonsterInstance || currentMonsterInstance.monsterId !== foe.id) return null;
        for (const affixId of currentMonsterInstance.affixIds) {
          const effect = monsterAffixEffectRows.find(row => row.affix_id === affixId && row.effect_code === effectCode);
          if (effect) return effect;
        }
        return null;
      }
      function monsterRuntimeFlag(type) {
        if (!currentMonsterInstance) return null;
        return currentMonsterInstance.runtimeEffects.find(effect => effect && effect.type === type) || null;
      }
      function setMonsterRuntimeFlag(type, values = {}) {
        if (!currentMonsterInstance) return;
        const existing = monsterRuntimeFlag(type);
        if (existing) Object.assign(existing, values);
        else if (currentMonsterInstance.runtimeEffects.length < 20) currentMonsterInstance.runtimeEffects.push({ type, ...values });
      }
      function monsterEffectValue(foe, code, fallback = 0) {
        const effect = monsterAffixEffect(foe, code);
        const value = effect ? Number(effect.effect_value) : fallback;
        return Number.isFinite(value) ? Math.max(0, value) : fallback;
      }
      function monsterFlagValue(type, key, fallback = 0) {
        const flag = monsterRuntimeFlag(type);
        const value = flag && Number(flag[key]);
        return Number.isFinite(value) ? value : fallback;
      }
      function triggerMonsterThresholdEffects(foe) {
        if (!foe || foe.isBoss || !currentMonsterInstance || currentMonsterInstance.monsterId !== foe.id || enemyHp <= 0) return;
        const ratio = enemyHp / foeMaxHp(foe);
        const single = monsterEffectValue(foe, 'proc_summon_minion');
        if (ratio <= .7 && single > 0 && !monsterRuntimeFlag('summoner_triggered')) {
          setMonsterRuntimeFlag('summoner_triggered', { used: true });
          const existing = monsterRuntimeFlag('summons_triggered');
          const count = Math.min(3, (existing ? existing.count : 0) + 1);
          setMonsterRuntimeFlag('summons_triggered', { count, turn: existing ? existing.turn : 0 });
          pushLog('魔物「' + foe.name + '」召喚 1 隻支援單位！');
        }
        const apocalypse = monsterEffectValue(foe, 'proc_apocalypse_summon');
        if (ratio <= .4 && apocalypse > 0 && !monsterRuntimeFlag('apocalypse_triggered')) {
          setMonsterRuntimeFlag('apocalypse_triggered', { used: true });
          const existing = monsterRuntimeFlag('summons_triggered');
          const count = Math.min(3, (existing ? existing.count : 0) + Math.max(1, Math.floor(apocalypse)));
          setMonsterRuntimeFlag('summons_triggered', { count, turn: existing ? existing.turn : 0 });
          pushLog('魔物「' + foe.name + '」發動末日召喚，增援 ' + Math.max(1, Math.floor(apocalypse)) + ' 隻單位！');
        }
        if (ratio <= .5 && !monsterRuntimeFlag('mirror_triggered')) {
          const mirror = monsterEffectValue(foe, 'proc_mirror_clone');
          if (mirror > 0) {
            const shield = Math.max(1, Math.floor(foeMaxHp(foe) * Math.min(.8, mirror)));
            setMonsterRuntimeFlag('mirror_triggered', { active: true, shield, maxShield: shield });
            pushLog('魔物「' + foe.name + '」召喚鏡像分身，形成額外防護！');
          }
        }
        if (ratio <= .5 && !monsterRuntimeFlag('phase_cataclysm')) {
          if (monsterEffectValue(foe, 'proc_phase_cataclysm') > 0) {
            setMonsterRuntimeFlag('phase_cataclysm', { active: true });
            pushLog('魔物「' + foe.name + '」進入災厄階段，攻擊大幅提升！');
          }
        }
        if (ratio <= .5 && !monsterRuntimeFlag('phase_eternal')) {
          if (monsterEffectValue(foe, 'proc_phase_eternal') > 0) {
            setMonsterRuntimeFlag('phase_eternal', { active: true });
            const healed = Math.max(1, Math.floor(foeMaxHp(foe) * .2));
            enemyHp = Math.min(foeMaxHp(foe), enemyHp + healed);
            pushLog('魔物「' + foe.name + '」進入永恆階段，恢復 ' + healed + ' HP 並獲得再生！');
          }
        }
      }
      function applyMonsterDefenses(foe, rawDamage) {
        if (!foe || foe.isBoss || !currentMonsterInstance || currentMonsterInstance.monsterId !== foe.id) return rawDamage;
        const count = monsterFlagValue('player_hit_counter', 'value', 0) + 1;
        setMonsterRuntimeFlag('player_hit_counter', { value: count });
        const periodic = monsterEffectValue(foe, 'proc_shield_periodic');
        if (periodic > 0 && count % 4 === 0 && !monsterRuntimeFlag('periodic_shield')?.shield) {
          const shield = Math.max(1, Math.floor(foeMaxHp(foe) * Math.min(.8, periodic)));
          setMonsterRuntimeFlag('periodic_shield', { shield });
          pushLog('魔物「' + foe.name + '」啟動週期護盾（' + shield + '）。');
        }
        const lowShield = monsterEffectValue(foe, 'proc_shield_low_hp');
        if (lowShield > 0 && enemyHp <= foeMaxHp(foe) * .3 && !monsterRuntimeFlag('low_hp_shield_used')) {
          const shield = Math.max(1, Math.floor(foeMaxHp(foe) * Math.min(.8, lowShield)));
          setMonsterRuntimeFlag('low_hp_shield', { shield });
          setMonsterRuntimeFlag('low_hp_shield_used', { used: true });
          pushLog('魔物「' + foe.name + '」觸發低血量護盾（' + shield + '）。');
        }
        const worldGuard = monsterEffectValue(foe, 'proc_world_guard');
        let damage = Math.max(0, Math.floor(rawDamage));
        if (worldGuard > 0 && count % 5 === 0) {
          const reduced = Math.floor(damage * Math.min(.85, worldGuard + .35));
          const reflected = Math.max(0, Math.floor((damage - reduced) * .5));
          damage = reduced;
          if (reflected > 0) {
            currentHp -= reflected;
            pushLog('魔物「' + foe.name + '」展開世界守護，減免傷害並反擊 ' + reflected + ' 點。');
          }
        }
        const shields = ['low_hp_shield', 'periodic_shield', 'mirror_triggered'];
        for (const type of shields) {
          const flag = monsterRuntimeFlag(type);
          const available = flag ? Math.max(0, Number(flag.shield) || 0) : 0;
          if (available <= 0 || damage <= 0) continue;
          const absorbed = Math.min(available, damage);
          flag.shield = available - absorbed;
          damage -= absorbed;
          if (absorbed > 0) pushLog('魔物防護吸收 ' + absorbed + ' 點傷害。');
        }
        const mirror = monsterRuntimeFlag('mirror_triggered');
        if (mirror && mirror.shield <= 0) mirror.active = false;
        return damage;
      }
      function tryMonsterSplit(foe) {
        if (!foe || foe.isBoss || !currentMonsterInstance || currentMonsterInstance.monsterId !== foe.id || enemyHp > 0) return false;
        const split = monsterEffectValue(foe, 'proc_split_on_death');
        const used = monsterFlagValue('split_phase', 'count', 0);
        if (split <= 0 || used >= 2) return false;
        const cloneHp = Math.max(1, Math.floor(foeMaxHp(foe) * Math.min(.6, Math.max(.15, split))));
        setMonsterRuntimeFlag('split_phase', { count: used + 1, active: true });
        enemyHp = cloneHp;
        pushLog('魔物「' + foe.name + '」分裂成較弱個體（' + (used + 1) + '/2），還剩 ' + cloneHp + ' HP！');
        return true;
      }
      function handlePlayerDefeat() {
        if (currentHp > 0) return false;
        playerDefeatedThisAction = true;
        state.playerStatusEffects = [];
        const recoveryFee = Math.min(state.gold, Math.max(Math.ceil(state.level * .5), Math.floor(state.gold * economyConfig.recovery_fee_rate)));
        state.gold -= recoveryFee;
        currentHp = maxHp();
        if (recoveryFee > 0) {
          craftingNeedsRender = true;
          pushLog('戰敗後支付 ' + recoveryFee + ' G 作為恢復費用。');
        }
        if (currentFoe.isBoss) {
          state.bossPhase = enemyHp <= foeMaxHp(currentFoe) * .5 ? 2 : 1;
        } else {
          enemyHp = foeMaxHp(currentFoe);
          state.bossPhase = 1;
        }
        state.bossTurn = 0; state.bossBleedTurns = 0;
        pushLog(currentFoe.isBoss ? '你暫時撤退並恢復 HP；首領已受傷勢仍保留。' : '你在戰鬥中暫時退開，整理好狀態後再次迎戰。');
        if (!suppressLog) $('battleStatus').textContent = '稍作休息後，你重新回到戰場。';
        return true;
      }
      function foeMaxHp(foe = currentFoe) {
        return Math.max(1, Number(effectiveFoeStats(foe).hp) || Number(foe && foe.hp) || 1);
      }
      function monsterAffixDisplayData() {
        if (currentFoe.isBoss) return { rankName: '區域首領', affixNames: [], rankId: 'boss' };
        const rank = currentMonsterInstance && monsterAffixRuleRows.find(row => row.rank_id === currentMonsterInstance.rankId);
        const rankId = currentMonsterInstance ? currentMonsterInstance.rankId : 'normal';
        const rankName = rank ? String(rank.name || rank.rank_id) : '普通怪物';
        const affixNames = currentMonsterInstance ? currentMonsterInstance.affixIds.map(id => {
          const affix = monsterAffixDefinitions[id];
          return affix ? String(affix.name || id) : id;
        }) : [];
        return { rankName, affixNames, rankId };
      }
      function currentMonsterDropMultiplier(foe = currentFoe) {
        if (!foe || foe.isBoss || !currentMonsterInstance || currentMonsterInstance.monsterId !== foe.id) return 1;
        return Math.max(1, Math.min(3, Number(currentMonsterInstance.stats.dropMultiplier) || 1));
      }
      function currentMonsterRewardGold(foe = currentFoe) {
        if (!foe || foe.isBoss || !currentMonsterInstance || currentMonsterInstance.monsterId !== foe.id) return Math.max(0, Number(foe && foe.gold) || 0);
        return Math.max(0, Number(currentMonsterInstance.rewardGold) || 0);
      }
      const restoredInstanceHp = currentMonsterInstance && currentMonsterInstance.monsterId === currentFoe.id
        ? currentMonsterInstance.currentHp : null;
      let enemyHp = Number.isFinite(restoredInstanceHp)
        ? restoredInstanceHp
        : ((restoredBoss || restoredFoe) && Number.isFinite(state.enemyHp)
          ? Math.max(1, Math.min(foeMaxHp(currentFoe), state.enemyHp))
          : foeMaxHp(currentFoe));
      if (currentMonsterInstance && Number.isFinite(currentMonsterInstance.rewardGold)) {
        currentFoe = { ...currentFoe, gold: currentMonsterInstance.rewardGold };
      }
      let attackRemainder = Number.isFinite(state.attackRemainder)
        ? Math.max(0, Math.min(attackInterval() - 1, state.attackRemainder))
        : 0;
      let lastTick = Date.now();
      let lastSaveAt = 0;
      let inventoryNeedsRender = true;
      let shopNeedsRender = true;
      let selectedNpcId = 'general_merchant';
      let equipmentNeedsRender = true;
      let craftingNeedsRender = true;
      let questNeedsRender = true;
      let achievementNeedsRender = true;
      let activeAchievementTab = 'incomplete';
      let toastTimer;
      let suppressLog = true;
      let lastResourceFallbackMessage = '';
      let playerDefeatedThisAction = false;

      function loadState() {
        try {
          const raw = saveManager.readPrimary();
          if (!raw) return saveNormalizer.cloneDefaults();
          const saved = JSON.parse(raw);
          return saveNormalizer.normalize(saved);
        } catch (_) {
          if (!attemptedBackupRestore) {
            attemptedBackupRestore = true;
            try {
              const backup = saveManager.restoreBackup();
              if (backup) return loadState();
            } catch (_) { /* 備份也無法讀取時保留預設狀態，不覆寫備份。 */ }
          }
          return saveNormalizer.cloneDefaults();
        }
      }
      function startFor(characterId, typeIndex) {
        const character = characters[characterId] || characters.boris;
        return character.starts[typeIndex] || character.starts[0];
      }
      function statsFromStart(start) {
        return { stab: start.stab, hack: start.hack, dex: start.dex, agi: start.agi, int: start.int, mr: start.mr, def: start.def };
      }
      function applyBuild(characterId, typeIndex) {
        characterId = characters[characterId] ? characterId : state.character;
        typeIndex = Number.isInteger(typeIndex) && characters[characterId].starts[typeIndex] ? typeIndex : 0;
        const hpRatio = currentHp / Math.max(1, maxHp());
        const spRatio = currentSp / Math.max(1, maxSp());
        const mpRatio = currentMp / Math.max(1, maxMp());
        const oldBase = statsFromStart(startFor(state.character, state.startingType));
        const newStart = startFor(characterId, typeIndex);
        const newBase = statsFromStart(newStart);
        const invested = Object.fromEntries(Object.keys(newBase).map((key) => [key, Math.max(0, state.stats[key] - oldBase[key])]));
        state.character = characterId;
        state.startingType = typeIndex;
        state.stats = Object.fromEntries(Object.keys(newBase).map((key) => [key, newBase[key] + invested[key]]));
        currentHp = Math.max(1, Math.min(maxHp(), maxHp() * hpRatio));
        currentSp = Math.max(0, Math.min(maxSp(), maxSp() * spRatio));
        currentMp = Math.max(0, Math.min(maxMp(), maxMp() * mpRatio));
      }
      function getEquipmentInstance(id){return state.equipmentInstances.find(x=>x.instanceId===id)||null;}
      function getEquipmentDefinition(inst){return inst?itemDefinitions[inst.equipmentId]||null:null;}
      function equipmentInstanceStats(inst){const item=getEquipmentDefinition(inst);return item?equipmentSystem.calculateStats({...item.stats},inst):{};}
      function equipmentBonuses(){const bonuses={stab:0,hack:0,dex:0,agi:0,int:0,mr:0,def:0,hp:0,mp:0,sp:0,atk:0,matk:0,mdef:0,critPct:0,evasionPct:0,accuracyPct:0,attackSpeedPct:0,damageReductionPct:0};equipmentSlots.forEach(([slot])=>{const inst=getEquipmentInstance(state.equipment[slot]);if(!inst||inst.durability<=0)return;Object.entries(equipmentInstanceStats(inst)).forEach(([key,value])=>{if(Object.prototype.hasOwnProperty.call(bonuses,key)&&Number.isFinite(value))bonuses[key]+=value;});});return bonuses;}
      function effectiveStat(key) {
        const bonus = equipmentBonuses()[key] || 0;
        return (state.stats[key] || 0) + bonus;
      }
      function currentMap() { return maps.find((m) => m.id === state.map) || maps[0]; }
      function pickFoe(map) {
        const inRange = map.foes.filter((foe) => foe.level >= (map.minLevel || 1) && foe.level <= (map.maxLevel || 99));
        const candidates = inRange.filter((foe) => foe.level <= state.level + 3);
        const pool = candidates.length ? candidates : (inRange.length ? inRange : map.foes);
        const selected = pool[Math.floor(Math.random() * pool.length)];
        return { ...selected, gold: selected.goldMin + Math.floor(Math.random() * (selected.goldMax - selected.goldMin + 1)) };
      }
      function expMultiplierFor(foeLevel) {
        return Progression.expMultiplier(state.level, foeLevel);
      }
      function expPenaltyLabel(foe) {
        const rate = expMultiplierFor(foe.level);
        return rate === 0 ? '等級差距過大：無法獲得一般經驗值。' : '等級差距經驗倍率：' + Math.round(rate * 100) + '%';
      }
      function maxHp() { return startFor(state.character, state.startingType).hp + (state.level - 1) * 10 + effectiveStat('def') * 4 + equipmentBonuses().hp; }
      function maxSp() { return startFor(state.character, state.startingType).sp + effectiveStat('int') * 20 + equipmentBonuses().sp; }
      function maxMp() { return startFor(state.character, state.startingType).mp + effectiveStat('int') * 10 + equipmentBonuses().mp; }
      function attackPower() { return Math.max(1, (6 + state.level * 2 + (effectiveStat('stab') + effectiveStat('hack')) * 2 + characters[state.character].bonus + equipmentBonuses().atk) * (1 - playerStatusMagnitude('weaken_atk'))); }
      function magicAttackPower(intScaling = 4) { return (8 + state.level * 2 + effectiveStat('int') * intScaling + equipmentBonuses().matk) * (1 - playerStatusMagnitude('weaken_atk')); }
      function defense() { return Math.max(0, Math.floor((1 + Math.floor(effectiveStat('def') / 3) + equipmentBonuses().def) * (1 - playerStatusMagnitude('weaken_def')))); }
      function magicDefense() { return Math.max(0, Math.floor((1 + Math.floor(effectiveStat('mr') / 3) + equipmentBonuses().mdef) * (1 - playerStatusMagnitude('weaken_def')))); }
      function applyPlayerStatus(type, durationMs, magnitude = 0) {
        const allowed = ['poison', 'slow', 'freeze', 'weaken_atk', 'weaken_def', 'silence'];
        if (!allowed.includes(type)) return;
        if (!Array.isArray(state.playerStatusEffects)) state.playerStatusEffects = [];
        const existing = state.playerStatusEffects.find(effect => effect && effect.type === type);
        if (existing) {
          existing.remainingMs = Math.max(existing.remainingMs, durationMs);
          existing.magnitude = Math.max(existing.magnitude, magnitude);
        } else if (state.playerStatusEffects.length < 6) {
          state.playerStatusEffects.push({ type, remainingMs: durationMs, magnitude, carryMs: 0 });
        }
        pushLog('你受到狀態效果：' + ({ poison: '中毒', slow: '緩速', freeze: '凍結', weaken_atk: '攻擊弱化', weaken_def: '防禦弱化', silence: '沉默（無法施放技能）' }[type]) + '。');
      }
      function playerStatusMagnitude(type) {
        const effect = (state.playerStatusEffects || []).find(entry => entry && entry.type === type && entry.remainingMs > 0);
        return effect ? Math.max(0, Math.min(.8, Number(effect.magnitude) || 0)) : 0;
      }
      function advancePlayerStatusEffects(ms) {
        if (!Array.isArray(state.playerStatusEffects) || !state.playerStatusEffects.length) return;
        const remaining = [];
        for (const effect of state.playerStatusEffects) {
          if (!effect || !Number.isFinite(effect.remainingMs) || effect.remainingMs <= 0) continue;
          const elapsed = Math.min(ms, effect.remainingMs);
          if (effect.type === 'poison') {
            const total = Math.max(0, Number(effect.carryMs) || 0) + elapsed;
            const ticks = Math.floor(total / 1000);
            effect.carryMs = total % 1000;
            if (ticks > 0 && currentHp > 0) {
              const damage = Math.max(1, Math.floor(maxHp() * .01)) * ticks;
              currentHp = Math.max(0, currentHp - damage);
              if (!suppressLog) pushLog('中毒持續造成 ' + damage + ' 點傷害。');
              if (currentHp <= 0) { handlePlayerDefeat(); state.playerStatusEffects = []; return; }
            }
          }
          effect.remainingMs -= elapsed;
          if (effect.remainingMs > 0) remaining.push(effect);
          else if (!suppressLog) pushLog('狀態效果已解除：' + effect.type + '。');
        }
        state.playerStatusEffects = remaining;
      }
      function advanceResources(ms) {
        if (!Number.isFinite(ms) || ms <= 0) return;
        advancePlayerStatusEffects(ms);
        const seconds = ms / 1000;
        currentSp = Math.min(maxSp(), currentSp + (3 + effectiveStat('mr') * .2) * seconds);
        currentMp = Math.min(maxMp(), currentMp + (1 + effectiveStat('mr') * .1) * seconds);
        const regen = state.autoBattle ? monsterAffixEffect(currentFoe, 'proc_regen_per_second') : null;
        const eternalRegen = state.autoBattle && monsterRuntimeFlag('phase_eternal') ? .02 : 0;
        if ((regen || eternalRegen > 0) && enemyHp > 0) {
          const rate = Math.max(eternalRegen, Math.min(.05, Number(regen && regen.effect_value) || 0));
          const runtime = monsterRuntimeFlag('regen');
          const carry = runtime && Number.isFinite(runtime.carry) ? runtime.carry : 0;
          const total = carry + foeMaxHp() * rate * seconds;
          const restored = Math.floor(total);
          setMonsterRuntimeFlag('regen', { carry: total - restored });
          if (restored > 0) enemyHp = Math.min(foeMaxHp(), enemyHp + restored);
        }
      }
      function expNeeded() { return Progression.expRequired(state.level); }
      function attackInterval() {
        const haste = Math.min(.7, (effectiveStat('agi') + effectiveStat('dex') * .5) * .015 + Math.max(0, equipmentBonuses().attackSpeedPct));
        const slow = playerStatusMagnitude('slow');
        return Math.max(850, 2500 * (1 - haste) * (1 + slow));
      }
      function save() {
        const savedAt = Date.now();
        refreshDailyQuestDay();
        state.lastSeen = savedAt;
        state.currentHp = Number.isFinite(currentHp) ? Math.max(1, Math.min(maxHp(), currentHp)) : maxHp();
        state.currentSp = Number.isFinite(currentSp) ? Math.max(0, Math.min(maxSp(), currentSp)) : maxSp();
        state.currentMp = Number.isFinite(currentMp) ? Math.max(0, Math.min(maxMp(), currentMp)) : maxMp();
        state.playerStatusEffects = Array.isArray(state.playerStatusEffects) ? state.playerStatusEffects.slice(0, 6) : [];
        state.equipmentInstances = Array.isArray(state.equipmentInstances) ? state.equipmentInstances.slice(0, 5000) : [];
        state.focusKillsRemaining = safeInt(state.focusKillsRemaining, 0, 0, Math.max(3, skillsById.focus ? skillsById.focus.duration : 3));
        const currentFoeIndex = currentFoe.isBoss ? -1 : currentMap().foes.findIndex(foe => foe.id === currentFoe.id);
        state.foeIndex = currentFoeIndex >= 0 ? currentFoeIndex : null;
        state.enemyHp = Number.isFinite(enemyHp) ? Math.max(1, Math.min(foeMaxHp(), enemyHp)) : foeMaxHp();
        if (!currentFoe.isBoss && currentMonsterInstance && currentMonsterInstance.monsterId === currentFoe.id) {
          window.TalesWeaverMonsterInstance.setCurrentHp(currentMonsterInstance, enemyHp);
          state.monsterInstance = JSON.parse(JSON.stringify(currentMonsterInstance));
        } else {
          currentMonsterInstance = null;
          state.monsterInstance = null;
        }
        state.attackRemainder = Math.max(0, Math.min(attackInterval() - 1, attackRemainder));
        state.currentEnemyKind = currentFoe.isBoss ? 'boss' : 'normal';
        state.bossId = currentFoe.isBoss ? currentFoe.id : null;
        state.bossTurn = safeInt(state.bossTurn, 0, 0, 1000000);
        state.bossPhase = safeInt(state.bossPhase, 1, 1, 2);
        state.bossBleedTurns = safeInt(state.bossBleedTurns, 0, 0, 3);
        try {
          state.saveVersion = SAVE_VERSION;
          saveManager.write(JSON.stringify(stateStore.snapshot()));
          lastSaveAt = savedAt;
          $('saveState').textContent = '● 本機存檔';
        } catch (_) {
          $('saveState').textContent = '! 存檔失敗（儲存空間或權限不足）';
        }
      }
      function pushLog(message) {
        if (suppressLog) return;
        const row = document.createElement('p');
        const time = document.createElement('time');
        time.textContent = new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
        row.append(time, document.createTextNode(message));
        $('feed').prepend(row);
        while ($('feed').children.length > 35) $('feed').lastElementChild.remove();
      }
      function toast(message) {
        $('toast').textContent = message;
        $('toast').classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2100);
      }
      function showScreen(name) {
        $('startScreen').hidden = name !== 'start';
        $('characterScreen').hidden = name !== 'characters';
        $('gameScreen').hidden = name !== 'game';
      }
      function renderCharacterChoices() {
        const root = $('characterChoices');
        root.replaceChildren();
        Object.entries(characters).forEach(([id, character]) => {
          const selected = pendingCharacter === id;
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'character-card' + (selected ? ' selected' : '');
          button.setAttribute('aria-pressed', String(selected));
          const image = document.createElement('img');
          image.src = 'assets/' + (character.fullBody || character.portrait);
          image.alt = '';
          if (!character.fullBody) image.className = 'portrait';
          const label = document.createElement('span');
          label.textContent = character.name;
          button.append(image, label);
          button.addEventListener('click', () => {
            pendingCharacter = id;
            pendingType = id === state.character ? state.startingType : 0;
            renderCharacterChoices();
          });
          root.append(button);
        });
        renderStartingPreview();
      }
      function renderStartingPreview() {
        const character = characters[pendingCharacter] || characters.boris;
        const select = $('startingTypeChoice');
        select.replaceChildren();
        character.starts.forEach((start, index) => {
          const option = document.createElement('option');
          option.value = String(index);
          option.textContent = start.weapon + '｜' + start.type;
          select.append(option);
        });
        pendingType = Math.max(0, Math.min(character.starts.length - 1, pendingType));
        select.value = String(pendingType);
        const start = character.starts[pendingType];
        const stats = $('startingStats');
        stats.replaceChildren();
        [['HP', 'hp'], ['MP', 'mp'], ['SP', 'sp'], ['STAB', 'stab'], ['HACK', 'hack'], ['INT', 'int'], ['DEF', 'def'], ['MR', 'mr'], ['DEX', 'dex'], ['AGI', 'agi']].forEach(([label, key]) => {
          const item = document.createElement('div');
          item.className = 'starting-stat';
          const name = document.createElement('span'); name.textContent = label;
          const displayedValue = key === 'sp' ? start.sp + start.int * 20 : (key === 'mp' ? start.mp + start.int * 10 : start[key]);
          const value = document.createElement('b'); value.textContent = displayedValue;
          item.append(name, value); stats.append(item);
        });
      }
      function gainExp(amount) {
        const result = Progression.applyExperience(state.level, state.exp, amount, Progression.LEGACY_MAX_LEVEL);
        state.exp = result.exp;
        craftingNeedsRender = true;
        if (!result.levelsGained) return;
        state.level = result.level;
        state.statPoints = Math.min(1_000_000,
          state.statPoints + Progression.ATTRIBUTE_POINTS_PER_LEVEL);
        currentHp = maxHp();
        pushLog('等級提升！現在是 Lv. ' + state.level + '，獲得 3 點素質點數。');
        toast('等級提升！Lv. ' + state.level);
      }
      function itemIdForDrop(name) {
        return itemIdByName[name] || 'legacy:' + String(name).slice(0, 60);
      }
      function addInventoryItem(itemId,quantity){const item=itemDefinitions[itemId];if(!item||!Number.isInteger(quantity)||quantity<1)return false;if(item.equipSlot){if(state.equipmentInstances.length+quantity>5000)return false;for(let i=0;i<quantity;i++){const inst=makeEquipmentInstance(itemId);if(!inst)return false;state.equipmentInstances.push(inst);}}else{const owned=safeInt(state.inventory[itemId],0,0,1000000),max=Number.isInteger(item.maxStack)?item.maxStack:1000000;if(owned+quantity>max)return false;state.inventory[itemId]=owned+quantity;}inventoryNeedsRender=true;craftingNeedsRender=true;equipmentNeedsRender=true;return true;}
      function formatEquipmentStats(stats) {
        const labels = { stab: 'STAB', hack: 'HACK', dex: 'DEX', agi: 'AGI', int: 'INT', mr: 'MR', def: 'DEF', hp: 'HP', mp: 'MP', sp: 'SP', atk: 'ATK', matk: 'MATK', mdef: 'MDEF', critPct: '暴擊', evasionPct: '閃避', accuracyPct: '命中', attackSpeedPct: '攻速', damageReductionPct: '減傷' };
        return Object.entries(stats || {}).filter(([, value]) => Number.isFinite(value) && value !== 0)
          .map(([key, value]) => labels[key] + ' +' + (['critPct','evasionPct','accuracyPct','attackSpeedPct','damageReductionPct'].includes(key) ? (Math.round(value * 10000) / 100) + '%' : value)).join('／');
      }
      function preserveResources(action) {
        const ratios = {
          hp: currentHp / Math.max(1, maxHp()),
          sp: currentSp / Math.max(1, maxSp()),
          mp: currentMp / Math.max(1, maxMp())
        };
        action();
        currentHp = Math.max(1, Math.min(maxHp(), maxHp() * ratios.hp));
        currentSp = Math.max(0, Math.min(maxSp(), maxSp() * ratios.sp));
        currentMp = Math.max(0, Math.min(maxMp(), maxMp() * ratios.mp));
      }
      function equipItem(id){const inst=getEquipmentInstance(id),item=getEquipmentDefinition(inst);if(!inst||!item||!item.equipSlot||inst.durability<=0)return false;if(state.level<item.requiredLevel){toast('需要 Lv.'+item.requiredLevel+' 才能裝備。');return false;}const unmet=Object.entries(item.requiredStats||{}).find(([k,n])=>n>0&&(state.stats[k]||0)<n);if(unmet){toast('裝備需求不足：'+unmet[0].toUpperCase()+' '+unmet[1]);return false;}preserveResources(()=>{state.equipment[item.equipSlot]=id;});inventoryNeedsRender=true;equipmentNeedsRender=true;toast('已裝備「'+item.name+'」。');return true;}
      function unequipItem(slot){if(!equipmentSlots.some(([s])=>s===slot)||!state.equipment[slot])return false;preserveResources(()=>{state.equipment[slot]=null;});inventoryNeedsRender=true;equipmentNeedsRender=true;return true;}
      function upgradeEquipment(id,useProtection=false){const inst=getEquipmentInstance(id);if(!inst)return false;const row=equipmentUpgradeCosts[String(inst.upgradeLevel+1)];if(!row){toast('已達強化上限。');return false;}const mat=row.material_id,n=safeInt(row.material_count,0,0,999),gold=safeInt(row.gold_cost,0,0,1e9);if(state.gold<gold||safeInt(state.inventory[mat],0,0,1e6)<n){toast('強化所需銀幣或素材不足。');return false;}if(useProtection&&safeInt(state.inventory.basic_protection_seal,0,0,999)<1){toast('沒有普通保護符。');return false;}state.gold-=gold;state.inventory[mat]-=n;if(!state.inventory[mat])delete state.inventory[mat];if(useProtection){state.inventory.basic_protection_seal--;if(!state.inventory.basic_protection_seal)delete state.inventory.basic_protection_seal;}const result=equipmentSystem.attemptUpgrade(inst,{protectionId:useProtection?'basic_seal':null});const ix=state.equipmentInstances.findIndex(x=>x.instanceId===id);if(result.destroyed){state.equipmentInstances.splice(ix,1);for(const [slot] of equipmentSlots)if(state.equipment[slot]===id)state.equipment[slot]=null;}else state.equipmentInstances[ix]=result.instance;toast(result.success?'強化成功：+'+result.instance.upgradeLevel:(result.destroyed?'強化失敗，裝備破壞。':'強化失敗。'));inventoryNeedsRender=true;equipmentNeedsRender=true;save();render();return true;}
      function repairEquipment(id){const inst=getEquipmentInstance(id);if(!inst||inst.durability>=inst.maxDurability)return false;const missing=inst.maxDurability-inst.durability,gold=Math.ceil(Number(equipmentRepairConfig.gold_base)+missing*Number(equipmentRepairConfig.gold_per_missing_durability)),mat=equipmentRepairConfig.material_id,n=Math.ceil(missing/20)*Number(equipmentRepairConfig.material_per_20_missing);if(state.gold<gold||safeInt(state.inventory[mat],0,0,1e6)<n){toast('修理所需銀幣或素材不足。');return false;}state.gold-=gold;state.inventory[mat]-=n;if(!state.inventory[mat])delete state.inventory[mat];const ix=state.equipmentInstances.findIndex(x=>x.instanceId===id);state.equipmentInstances[ix]=equipmentSystem.repair(inst);toast('裝備已修復。');inventoryNeedsRender=true;equipmentNeedsRender=true;save();render();return true;}
      function rollEquipmentDrop(foe){const guaranteed=state.kills%100===0,base=foe.level>=13?.015:(foe.level>=8?.01:.005);if(!guaranteed&&Math.random()>=Math.min(1,base*currentMonsterDropMultiplier(foe)))return;const pool=equipmentDropPools.find(x=>foe.level<=x.maxFoeLevel)||equipmentDropPools[equipmentDropPools.length-1],id=pool.ids[Math.floor(Math.random()*pool.ids.length)],item=itemDefinitions[id];if(addInventoryItem(id,1)){const inst=state.equipmentInstances[state.equipmentInstances.length-1];$('dropLine').textContent='取得裝備：「'+item.name+'」';pushLog('取得裝備：'+item.name+'（'+inst.quality+'）。');}}
      function trackQuestKill(foe) {
        if (!state.activeQuestId) return;
        const quest = questDefinitions.find((q) => q.id === state.activeQuestId);
        if (!quest) { state.activeQuestId = null; state.questProgress = 0; return; }
        let matched = false;
        if (quest.type === 'kill_any' && !foe.isBoss) matched = true;
        if (quest.type === 'kill_name' && !foe.isBoss && (foe.id === quest.target || foe.name === quest.target)) matched = true;
        if (quest.type === 'boss' && foe.isBoss && (quest.target === 'any_boss' || foe.id === quest.target)) matched = true;
        if (!matched) return;
        state.questProgress = Math.min(quest.amount, state.questProgress + 1);
        questNeedsRender = true;
        if (state.questProgress >= quest.amount) {
          state.gold = Math.min(1_000_000_000_000, state.gold + quest.gold);
          if (quest.rewardItemId) {
            const rewardItem = itemDefinitions[quest.rewardItemId];
            if (addInventoryItem(quest.rewardItemId, 1)) pushLog('任務額外獎勵：' + rewardItem.name + '。');
            else pushLog('任務物品獎勵未能放入背包：' + rewardItem.name + '。');
          }
          craftingNeedsRender = true; questNeedsRender = true;
          const questExp = quest.repeatable ? Math.floor(quest.exp * Math.min(5, Math.max(1, state.level / 20))) : quest.exp;
          gainExp(questExp);
          state.completedQuests += 1;
          if (quest.repeatable) state.dailyQuestCompletions[quest.id] = dailyQuestCount(quest.id) + 1;
          else if (!state.completedQuestIds.includes(quest.id)) state.completedQuestIds.push(quest.id);
          pushLog('任務完成：「' + quest.name + '」，獲得 ' + questExp + ' EXP、' + quest.gold + ' G。');
          toast('任務完成：' + quest.name);
          state.activeQuestId = null;
          state.questProgress = 0;
          questNeedsRender = true;
          checkAchievements();
        }
      }
      function checkAchievements() {
        achievementDefinitions.forEach((achievement) => {
          if (state.achievementsUnlocked.includes(achievement.id)) return;
          if (!achievement.test(state)) return;
          state.achievementsUnlocked.push(achievement.id);
          achievementNeedsRender = true; craftingNeedsRender = true;
          state.gold = Math.min(1_000_000_000_000, state.gold + achievement.reward);
          if (achievement.rewardItemId) {
            const rewardItem = itemDefinitions[achievement.rewardItemId];
            if (addInventoryItem(achievement.rewardItemId, 1)) pushLog('成就額外獎勵：' + rewardItem.name + '。');
            else pushLog('成就物品獎勵未能放入背包：' + rewardItem.name + '。');
          }
          pushLog('解鎖成就「' + achievement.name + '」，獲得 ' + achievement.reward + ' G。');
          toast('成就解鎖：' + achievement.name);
        });
      }
      function awardMonsterDrops(foe) {
        const ids = Array.isArray(foe.dropItemIds) ? foe.dropItemIds : (foe.dropItemId ? [foe.dropItemId] : []);
        const rates = Array.isArray(foe.dropRates) ? foe.dropRates : [foe.dropRate || 0];
        const acquired = [];
        ids.forEach((itemId, index) => {
          const baseRate = Math.max(0, Math.min(1, Number(rates[index] ?? rates[0]) || 0));
          const rate = Math.min(1, baseRate * currentMonsterDropMultiplier(foe));
          if (!itemId || Math.random() >= rate) return;
          const itemMeta = itemDefinitions[itemId];
          if (!itemMeta) {
            pushLog('掉落資料錯誤：找不到物品 ' + itemId + '。');
            return;
          }
          if (addInventoryItem(itemId, 1)) {
            acquired.push(itemMeta.name);
            $('dropLine').textContent = '拾獲了「' + itemMeta.name + '」';
            pushLog('拾獲道具：' + itemMeta.name + '。');
          } else {
            pushLog('「' + itemMeta.name + '」已達堆疊上限，未能拾取。');
          }
        });
        return acquired;
      }
      function defeatBoss(foe) {
        const map = currentMap();
        const expRate = expMultiplierFor(foe.level);
        const focusSkill = skillsById.focus;
        const expBonus = state.focusKillsRemaining > 0 && expRate > 0 ? 1 + Math.max(0, focusSkill && focusSkill.effectType === 'exp_bonus' ? focusSkill.effectValue : .2) : 1;
        const expAward = Math.floor(foe.exp * expRate * expBonus);
        if (expRate > 0 && state.focusKillsRemaining > 0) state.focusKillsRemaining -= 1;
        state.gold = Math.min(1_000_000_000_000, state.gold + foe.gold);
        const battleFee = Math.min(state.gold, Math.ceil(foe.gold * economyConfig.battle_fee_rate));
        state.gold -= battleFee;
        craftingNeedsRender = true;
        if (expAward > 0) gainExp(expAward);
        state.bossKills += 1;
        if (!state.bossClears.includes(foe.id)) state.bossClears.push(foe.id);
        state.bossCooldowns = isRecord(state.bossCooldowns) ? state.bossCooldowns : {};
        state.bossCooldowns[foe.id] = Date.now() + 24 * 60 * 60 * 1000;
        state.equipmentInstances.forEach(instance => { if (Object.values(state.equipment).includes(instance.instanceId)) instance.durability = Math.max(0, instance.durability - 5); });
        const bossDrops = awardMonsterDrops(foe);
        state.gold = Math.min(1_000_000_000_000, state.gold + economyConfig.boss_clear_bonus);
        state.bossTurn = 0; state.bossPhase = 1; state.bossBleedTurns = 0;
        pushLog('首領「' + foe.name + '」已被擊敗，' + (bossDrops.length ? '取得 ' + bossDrops.join('、') : '未取得掉落物') + '，獲得首領獎勵 ' + economyConfig.boss_clear_bonus + ' G（戰鬥維護費 ' + battleFee + ' G）。');
        toast('首領討伐成功！');
        trackQuestKill(foe);
        checkAchievements();
        currentFoe = pickFoe(map);
        currentMonsterInstance = createMonsterInstance(currentFoe);
        enemyHp = foeMaxHp(currentFoe);
        return expAward;
      }
      function defeatEnemy(foe) {
        if (foe.isBoss) return defeatBoss(foe);
        const map = currentMap();
        state.kills += 1;
        const rewardGold = currentMonsterRewardGold(foe);
        state.gold = Math.min(1_000_000_000_000, state.gold + rewardGold);
        const battleFee = Math.min(state.gold, Math.ceil(rewardGold * economyConfig.battle_fee_rate));
        state.gold -= battleFee;
        craftingNeedsRender = true;
        const expRate = expMultiplierFor(foe.level);
        const focusSkill = skillsById.focus;
        const expBonus = state.focusKillsRemaining > 0 && expRate > 0 ? 1 + Math.max(0, focusSkill && focusSkill.effectType === 'exp_bonus' ? focusSkill.effectValue : .2) : 1;
        if (expRate > 0 && state.focusKillsRemaining > 0) state.focusKillsRemaining -= 1;
        const foeStats = effectiveFoeStats(foe);
        const expAward = Math.floor((Number(foeStats.exp) || 0) * expRate * expBonus);
        if (expAward > 0) gainExp(expAward);
        else if (!suppressLog) toast('等級差距過大，沒有獲得經驗值。');
        awardMonsterDrops(foe);
        rollEquipmentDrop(foe);
        trackQuestKill(foe);
        checkAchievements();
        currentFoe = pickFoe(map);
        currentMonsterInstance = createMonsterInstance(currentFoe);
        enemyHp = foeMaxHp(currentFoe);
        return expAward;
      }
      function strike(multiplier, isMagic, intScaling = 4) {
        const foe = currentFoe;
        const foeStats = effectiveFoeStats(foe);
        let accuracy = Math.min(.99, CombatRules.playerAccuracy(effectiveStat('dex'), state.level,
          Number(foeStats.agi) || 0, Number(foeStats.evasionPct) || 0) * (1 + equipmentBonuses().accuracyPct));
        const mirrorState = monsterRuntimeFlag('mirror_triggered');
        if (mirrorState && mirrorState.active && mirrorState.shield > 0) accuracy *= .6;
        if (!CombatRules.hit(accuracy)) {
          if (!suppressLog) $('battleStatus').textContent = '你未能命中 ' + foe.name + '。';
          return { defeated: false, target: foe, missed: true, damage: 0 };
        }
        const basePower = isMagic ? magicAttackPower(intScaling) : attackPower();
        const targetDefense = isMagic ? (Number(foeStats.mdef) || 0) : (Number(foeStats.def) || 0);
        const critChance = Math.min(.75, CombatRules.playerCriticalChance(effectiveStat('dex'), effectiveStat('agi')) + equipmentBonuses().critPct);
        const critical = CombatRules.hit(critChance);
        let damage = CombatRules.damage(basePower, multiplier, .9 + Math.random() * .2, critical ? 1.5 : 1, targetDefense);
        const shield = foe.specialAbilities && foe.specialAbilities.shield;
        if (foe.isBoss && shield && state.bossTurn > 0 && state.bossTurn % 4 === 3) {
          damage = Math.max(1, Math.floor(damage * (1 - Math.max(0, Math.min(.8, shield[0])))));
          if (!suppressLog) $('battleStatus').textContent = '首領護盾減免傷害，你造成 ' + damage + ' 點傷害。';
        }
        if (foe.isBoss && foe.specialAbilities && foe.specialAbilities.counter && Math.random() < foe.specialAbilities.counter[0]) {
          const reflected = Math.max(1, Math.floor(damage * (foe.specialAbilities.counter[1] || .15)));
          currentHp -= reflected;
          if (!suppressLog) pushLog('首領反擊，造成 ' + reflected + ' 點反射傷害。');
        }
        damage = Math.max(1, Math.floor(damage * (1 - Math.max(0, Math.min(.8, Number(foeStats.damageReductionPct) || 0)))));
        const guard = monsterAffixEffect(foe, 'proc_guard_low_hp');
        if (guard && enemyHp <= foeMaxHp(foe) * .3) {
          damage = Math.max(1, Math.floor(damage * (1 - Math.min(.8, Math.max(0, Number(guard.effect_value) || 0)))));
        }
        triggerMonsterThresholdEffects(foe);
        damage = applyMonsterDefenses(foe, damage);
        enemyHp -= damage;
        if (currentHp <= 0) handlePlayerDefeat();
        triggerMonsterThresholdEffects(foe);
        const unyielding = monsterAffixEffect(foe, 'proc_survive_lethal');
        if (enemyHp <= 0 && unyielding && !monsterRuntimeFlag('unyielding_used')) {
          enemyHp = Math.max(1, Math.floor(foeMaxHp(foe) * Math.min(.5, Math.max(.01, Number(unyielding.effect_value) || .15))));
          setMonsterRuntimeFlag('unyielding_used', { used: true });
          pushLog('魔物「' + foe.name + '」觸發不屈效果，保留 ' + enemyHp + ' HP！');
        }
        if (foe.isBoss && state.bossPhase === 1 && enemyHp <= foeMaxHp(foe) * ((foe.specialAbilities.enrage && foe.specialAbilities.enrage[0]) || .5)) {
          state.bossPhase = 2;
          pushLog('首領「' + foe.name + '」進入狂暴階段！攻擊力提升。');
          if (!suppressLog) toast('首領進入第二階段！');
        }
        if (!suppressLog) $('battleStatus').textContent = (critical ? '暴擊！' : '') + '你對 ' + foe.name + ' 造成 ' + damage + ' 點' + (isMagic ? '魔法' : '物理') + '傷害。';
        if (enemyHp <= 0 && tryMonsterSplit(foe)) {
          return { defeated: false, target: foe, damage, split: true };
        }
        if (enemyHp <= 0) {
          const rewardGold = currentMonsterRewardGold(foe);
          const expAward = defeatEnemy(foe);
          pushLog((foe.isBoss ? '擊敗首領 ' : '擊退 ') + foe.name + '，獲得 ' + expAward + ' EXP、' + rewardGold + ' G。');
          if (!suppressLog) $('battleStatus').textContent = (foe.isBoss ? '首領 ' : '') + foe.name + ' 已被擊敗！';
          return { defeated: true, target: foe, expAward };
        }
        const reflect = monsterAffixEffect(foe, 'proc_reflect');
        if (reflect && damage > 0) {
          const reflected = Math.max(0, Math.floor(damage * Math.min(.5, Math.max(0, Number(reflect.effect_value) || 0))));
          if (reflected > 0) {
            currentHp -= reflected;
            if (!suppressLog) pushLog('魔物「' + foe.name + '」的荊棘甲反射 ' + reflected + ' 點傷害。');
            handlePlayerDefeat();
          }
        }
        return { defeated: false, target: foe, damage };
      }
      function enemyRetaliates(target) {
        // 一般魔物使用普通攻擊；首領另有階段、重擊與持續流血機制。
        let incoming;
        if (target.isBoss) {
          state.bossTurn = safeInt(state.bossTurn, 0, 0, 1000000) + 1;
          const abilities = target.specialAbilities || {};
          const enrageMultiplier = state.bossPhase >= 2 && abilities.enrage ? (abilities.enrage[1] || 1.3) : 1;
          const heavy = abilities.heavy || [1.65, 3];
          const heavyInterval = Math.max(1, Math.floor(heavy[1] || 3));
          const useHeavy = state.bossTurn % heavyInterval === 0;
          const heavyMultiplier = useHeavy ? (heavy[0] || 1.65) : 1;
          incoming = Math.max(1, Math.floor((Number(effectiveFoeStats(target).atk) || 0) * enrageMultiplier * heavyMultiplier - defense()));
          if (useHeavy) {
            const bleed = abilities.bleed || [3, .025];
            state.bossBleedTurns = Math.max(state.bossBleedTurns, Math.floor(bleed[0] || 3));
            if (!suppressLog) toast('首領施放重擊！');
            pushLog('首領「' + target.name + '」施放重擊。');
          }
          if (state.bossBleedTurns > 0) {
            const bleedConfig = (target.specialAbilities && target.specialAbilities.bleed) || [3, .025];
            const bleed = Math.max(1, Math.floor(maxHp() * (bleedConfig[1] || .025)));
            currentHp -= bleed;
            state.bossBleedTurns -= 1;
            if (!suppressLog) $('battleStatus').textContent = '受到首領流血效果，額外損失 ' + bleed + ' HP。';
          }
        } else {
          const targetStats = effectiveFoeStats(target);
          const timewarp = monsterEffectValue(target, 'proc_haste_window');
          if (timewarp > 0) {
            const turn = monsterFlagValue('timewarp_turn', 'value', 0) + 1;
            setMonsterRuntimeFlag('timewarp_turn', { value: turn });
            if (turn % 4 === 0) {
              setMonsterRuntimeFlag('haste_window', { active: true, remaining: 2 });
              if (!suppressLog) pushLog('魔物「' + target.name + '」進入時序扭曲，高速行動！');
            }
          }
          const enemyHit = CombatRules.enemyAccuracy(Number(targetStats.dex) || 0, effectiveStat('agi'),
            Number(targetStats.accuracyPct) || 0) * (1 - Math.min(.75, equipmentBonuses().evasionPct));
          if (!CombatRules.hit(enemyHit)) {
            if (!suppressLog) $('battleStatus').textContent = target.name + ' 的攻擊被你閃避。';
            return;
          }
          const armorPen = Number(targetStats.armorPenPct) || 0;
          const damageMultiplier = 1 + Math.max(0, Number(targetStats.damagePct) || 0);
          const critical = CombatRules.hit(CombatRules.enemyCriticalChance(Number(targetStats.critPct) || 0));
          const criticalMultiplier = critical ? 1.5 : 1;
          const phaseMultiplier = monsterRuntimeFlag('phase_cataclysm') ? 1.5 : 1;
          const splitMultiplier = monsterRuntimeFlag('split_phase') ? .75 : 1;
          incoming = Number.isFinite(targetStats.matk) && targetStats.matk > 0
            ? CombatRules.incomingDamage(targetStats.matk * phaseMultiplier * splitMultiplier, magicDefense(), armorPen, damageMultiplier, criticalMultiplier)
            : CombatRules.incomingDamage(targetStats.atk * phaseMultiplier * splitMultiplier, defense(), armorPen, damageMultiplier, criticalMultiplier);
          const executioner = monsterEffectValue(target, 'proc_execute_player');
          if (executioner > 0 && currentHp <= maxHp() * .3) incoming = Math.floor(incoming * (1 + Math.min(.75, executioner)));
          if (critical && !suppressLog) pushLog('魔物「' + target.name + '」發動暴擊！');
          const firstStrike = monsterAffixEffect(target, 'proc_first_strike');
          if (firstStrike && !monsterRuntimeFlag('first_strike_used')) {
            incoming = Math.max(1, Math.floor(incoming * (1 + Math.min(2, Math.max(0, Number(firstStrike.effect_value) || 0)))));
            setMonsterRuntimeFlag('first_strike_used', { used: true });
            if (!suppressLog) pushLog('魔物「' + target.name + '」發動先制重擊！');
          }
        }
        incoming = Math.max(1, Math.floor(incoming * (1 - Math.min(.75, equipmentBonuses().damageReductionPct))));
        const fire = monsterAffixEffect(target, 'proc_element_fire');
        if (fire && Math.random() < Math.max(0, Math.min(.75, Number(fire.effect_value) || 0))) {
          const bonus = Math.max(1, Math.floor(incoming * .15));
          incoming += bonus;
          if (!suppressLog) pushLog('魔物火焰追加 ' + bonus + ' 點傷害。');
        }
        if (!target.isBoss && currentMonsterInstance && currentMonsterInstance.monsterId === target.id) {
          const lightning = monsterEffectValue(target, 'proc_element_lightning');
          const storm = monsterEffectValue(target, 'proc_element_surge');
          const primal = monsterEffectValue(target, 'proc_primal_elements');
          if (lightning > 0 && Math.random() < Math.min(.75, lightning)) {
            const bonus = Math.max(1, Math.floor(incoming * .25)); incoming += bonus;
            if (!suppressLog) pushLog('雷擊追加 ' + bonus + ' 點傷害。');
          }
          if (storm > 0 && Math.random() < Math.min(.75, storm)) {
            const element = Math.floor(Math.random() * 3);
            if (element === 0) { const bonus = Math.max(1, Math.floor(incoming * .2)); incoming += bonus; pushLog('元素風暴：火焰爆發，追加 ' + bonus + ' 點傷害。'); }
            else if (element === 1) { applyPlayerStatus('slow', 3500, .2); pushLog('元素風暴：寒冰減緩你的行動。'); }
            else { const bonus = Math.max(1, Math.floor(incoming * .25)); incoming += bonus; pushLog('元素風暴：雷電追加 ' + bonus + ' 點傷害。'); }
          }
          if (primal > 0 && Math.random() < Math.min(.75, primal)) {
            const cycle = monsterFlagValue('primal_cycle', 'value', 0) % 3;
            setMonsterRuntimeFlag('primal_cycle', { value: cycle + 1 });
            const bonus = Math.max(1, Math.floor(incoming * Math.min(.75, primal)));
            incoming += bonus;
            if (cycle === 0) applyPlayerStatus('weaken_def', 4000, .15);
            else if (cycle === 1) applyPlayerStatus('slow', 3500, .2);
            pushLog('原初元素釋放 ' + ['烈焰','寒霜','雷霆'][cycle] + '力量，追加 ' + bonus + ' 點傷害。');
          }
          const silence = monsterEffectValue(target, 'proc_silence');
          if (silence > 0 && Math.random() < Math.min(.75, silence)) applyPlayerStatus('silence', 3500, .5);
          const slow = monsterEffectValue(target, 'proc_slow');
          if (slow > 0 && Math.random() < Math.min(.75, slow)) applyPlayerStatus('slow', 4000, .25);
          const weakenAtk = monsterEffectValue(target, 'proc_weaken_atk');
          if (weakenAtk > 0 && Math.random() < Math.min(.75, weakenAtk)) applyPlayerStatus('weaken_atk', 6000, Math.min(.5, weakenAtk));
          const weakenDef = monsterEffectValue(target, 'proc_weaken_def');
          if (weakenDef > 0 && Math.random() < Math.min(.75, weakenDef)) applyPlayerStatus('weaken_def', 6000, Math.min(.5, weakenDef));
          const poison = monsterEffectValue(target, 'proc_poison');
          if (poison > 0 && Math.random() < Math.min(.75, poison)) applyPlayerStatus('poison', 5000, Math.min(.05, Math.max(.01, poison)));
          const stagger = monsterEffectValue(target, 'proc_stagger');
          if (stagger > 0 && Math.random() < Math.min(.75, stagger)) applyPlayerStatus('freeze', 1000, .25);
          const dread = monsterEffectValue(target, 'proc_dread_aura');
          if (dread > 0) {
            const turn = monsterFlagValue('dread_turn', 'value', 0) + 1;
            setMonsterRuntimeFlag('dread_turn', { value: turn });
            if (turn % 4 === 0) {
              applyPlayerStatus('weaken_atk', 4000, Math.min(.5, dread));
              applyPlayerStatus('weaken_def', 4000, Math.min(.5, dread));
              pushLog('恐懼領域壓制你的攻擊與防禦。');
            }
          }
          const summons = monsterRuntimeFlag('summons_triggered');
          if (summons && summons.count > 0) {
            summons.turn = (Number(summons.turn) || 0) + 1;
            if (summons.turn % 3 === 0) {
              const minionDamage = Math.max(1, Math.floor((Number(targetStats.atk) || 1) * .08 * summons.count));
              incoming += minionDamage;
              pushLog('召喚單位協同攻擊，追加 ' + minionDamage + ' 點傷害。');
            }
          }
        }
        currentHp -= incoming;
        if (!target.isBoss && currentHp > 0) {
          const poison = monsterAffixEffect(target, 'proc_poison');
          if (poison && Math.random() < Math.max(0, Math.min(.75, Number(poison.effect_value) || 0))) applyPlayerStatus('poison', 5000, .01);
          const slow = monsterAffixEffect(target, 'proc_slow');
          if (slow && Math.random() < Math.max(0, Math.min(.75, Number(slow.effect_value) || 0))) applyPlayerStatus('slow', 4000, .25);
          const freeze = monsterAffixEffect(target, 'proc_freeze');
          if (freeze && Math.random() < Math.max(0, Math.min(.75, Number(freeze.effect_value) || 0))) applyPlayerStatus('freeze', 2000, .5);
          const weakenAtk = monsterAffixEffect(target, 'proc_weaken_atk');
          if (weakenAtk && Math.random() < Math.max(0, Math.min(.75, Number(weakenAtk.effect_value) || 0))) applyPlayerStatus('weaken_atk', 6000, .2);
          const weakenDef = monsterAffixEffect(target, 'proc_weaken_def');
          if (weakenDef && Math.random() < Math.max(0, Math.min(.75, Number(weakenDef.effect_value) || 0))) applyPlayerStatus('weaken_def', 6000, .2);
          const stagger = monsterAffixEffect(target, 'proc_stagger');
          if (stagger && Math.random() < Math.max(0, Math.min(.75, Number(stagger.effect_value) || 0))) applyPlayerStatus('slow', 2000, .35);
        }
        if (!target.isBoss) {
          const lifesteal = monsterAffixEffect(target, 'proc_lifesteal');
          if (lifesteal && incoming > 0 && enemyHp > 0) {
            const healed = Math.floor(incoming * Math.min(.5, Math.max(0, Number(lifesteal.effect_value) || 0)));
            if (healed > 0) {
              enemyHp = Math.min(foeMaxHp(target), enemyHp + healed);
              if (!suppressLog) pushLog('魔物「' + target.name + '」吸取生命，恢復 ' + healed + ' HP。');
            }
          }
        }
        if (target.isBoss && target.specialAbilities && target.specialAbilities.drain) {
          const drainRate = Math.max(0, Math.min(.2, target.specialAbilities.drain[0]));
          const healed = Math.floor(target.hp * drainRate);
          if (healed > 0 && enemyHp > 0) {
            enemyHp = Math.min(target.hp, enemyHp + healed);
            if (!suppressLog) pushLog('首領吸收能量，恢復 ' + healed + ' HP。');
          }
        }
        handlePlayerDefeat();
      }
      function enemyBonusAttacks(target) {
        if (!target || target.isBoss || playerDefeatedThisAction || !currentMonsterInstance || currentMonsterInstance.monsterId !== target.id) return;
        const hasteWindow = monsterRuntimeFlag('haste_window');
        const hasteBonus = hasteWindow && Number(hasteWindow.remaining) > 0
          ? Math.min(.75, monsterEffectValue(target, 'proc_haste_window')) : 0;
        const speedBonus = Math.max(0, Math.min(2, (Number(effectiveFoeStats(target).attackSpeedPct) || 0) + hasteBonus));
        if (speedBonus <= 0 || currentHp <= 0 || enemyHp <= 0) return;
        const savedCarry = monsterRuntimeFlag('attack_speed_carry');
        let carry = Math.max(0, Math.min(2.99, Number(savedCarry && savedCarry.value) || 0)) + speedBonus;
        let extraAttacks = 0;
        while (carry >= 1 && extraAttacks < 2 && currentHp > 0 && enemyHp > 0 && currentFoe === target) {
          carry -= 1;
          enemyRetaliates(target);
          extraAttacks += 1;
        }
        setMonsterRuntimeFlag('attack_speed_carry', { value: carry });
        if (hasteWindow && Number(hasteWindow.remaining) > 0) {
          hasteWindow.remaining -= 1;
          if (hasteWindow.remaining <= 0) hasteWindow.active = false;
        }
      }
      function performSelectedSkill(showFeedback) {
        playerDefeatedThisAction = false;
        let retaliationTarget = currentFoe;
        const basic = () => { retaliationTarget = currentFoe; strike(1, false); };
        const fallback = (resource) => {
          const message = resource + ' 不足，已改用普通攻擊。';
          if (showFeedback) toast(message);
          else if (lastResourceFallbackMessage !== message) $('battleStatus').textContent = message;
          lastResourceFallbackMessage = message;
          basic();
        };
        const skill = skillsById[state.skill] || skillsById.slash;
        if (playerStatusMagnitude('silence') > 0) {
          if (!suppressLog) pushLog('你受到沉默影響，無法施放技能，改以普通攻擊應戰。');
          basic();
          if (!playerDefeatedThisAction && currentFoe === retaliationTarget && enemyHp > 0) {
            enemyRetaliates(retaliationTarget);
            enemyBonusAttacks(retaliationTarget);
          }
          return;
        }
        if (playerStatusMagnitude('freeze') > 0) {
          if (!suppressLog) pushLog('你受到凍結影響，無法完成本次行動。');
          enemyRetaliates(currentFoe);
          enemyBonusAttacks(currentFoe);
          return;
        }
        const resource = skill.resourceType === 'MP' ? currentMp : currentSp;
        const hasResource = resource >= skill.resourceCost;
        if (state.level < skill.requiredLevel) {
          if (showFeedback) toast('需要 Lv.' + skill.requiredLevel + ' 才能使用此技能。');
          basic();
        } else if (skill.effectType === 'exp_bonus') {
          if (state.focusKillsRemaining <= 0 && hasResource) {
            if (skill.resourceType === 'MP') currentMp -= skill.resourceCost; else currentSp -= skill.resourceCost;
            lastResourceFallbackMessage = '';
            state.focusKillsRemaining = Math.max(1, skill.duration || 3);
            if (!suppressLog) { pushLog('施展專注：接下來 ' + state.focusKillsRemaining + ' 次擊殺獲得額外經驗。'); if (showFeedback) toast('專注已啟動！'); }
            basic();
          } else if (state.focusKillsRemaining <= 0) {
            fallback(skill.resourceType);
          } else {
            basic();
          }
        } else if (skill.hitCount > 1) {
          if (hasResource) {
            if (skill.resourceType === 'MP') currentMp -= skill.resourceCost; else currentSp -= skill.resourceCost;
            lastResourceFallbackMessage = '';
            const lockedTarget = currentFoe;
            for (let i = 0; i < skill.hitCount; i++) {
              if (currentFoe !== lockedTarget) break;
              retaliationTarget = lockedTarget;
              strike(skill.powerMultiplier / skill.hitCount, skill.type === '魔法', skill.intScaling);
            }
          } else fallback(skill.resourceType);
        } else if (hasResource) {
          if (skill.resourceType === 'MP') currentMp -= skill.resourceCost; else currentSp -= skill.resourceCost;
          lastResourceFallbackMessage = '';
          retaliationTarget = currentFoe;
          strike(skill.powerMultiplier, skill.type === '魔法', skill.intScaling);
        } else {
          fallback(skill.resourceType);
        }
        // 只有最後受擊且仍存活的同一隻魔物會反擊；被擊倒的魔物不會在死後反擊。
        if (!playerDefeatedThisAction && currentFoe === retaliationTarget && enemyHp > 0) {
          enemyRetaliates(retaliationTarget);
          enemyBonusAttacks(retaliationTarget);
        }
      }
      function simulate(ms, options = {}) {
        if (!Number.isFinite(ms) || ms <= 0) return 0;
        if (options.offline === true && currentFoe && currentFoe.isBoss) {
          const seconds = ms / 1000;
          currentSp = Math.min(maxSp(), currentSp + (3 + effectiveStat('mr') * .2) * seconds);
          currentMp = Math.min(maxMp(), currentMp + (1 + effectiveStat('mr') * .1) * seconds);
          state.playerStatusEffects = (Array.isArray(state.playerStatusEffects) ? state.playerStatusEffects : [])
            .map(effect => ({ ...effect, remainingMs: Math.max(0, Number(effect.remainingMs) - ms) }))
            .filter(effect => effect.remainingMs > 0);
          attackRemainder = 0;
          return 0;
        }
        if (!state.autoBattle) { advanceResources(ms); return 0; }
        let remaining = ms;
        const untilNext = Math.max(0, attackInterval() - attackRemainder);
        if (remaining < untilNext) {
          advanceResources(remaining);
          attackRemainder += remaining;
          return 0;
        }
        advanceResources(untilNext);
        remaining -= untilNext;
        let completed = 0;
        const wasSuppressing = suppressLog;
        try {
          while (true) {
            suppressLog = wasSuppressing || completed >= 3;
            performSelectedSkill(false);
            completed += 1;
            const nextInterval = attackInterval();
            if (remaining < nextInterval) break;
            advanceResources(nextInterval);
            remaining -= nextInterval;
          }
        } finally {
          suppressLog = wasSuppressing;
        }
        advanceResources(remaining);
        attackRemainder = remaining;
        if (completed > 3) pushLog('冒險持續進行中……這段時間執行了 ' + completed + ' 次戰鬥行動。');
        return completed;
      }
      function challengeBoss(mapId) {
        const map = maps.find((entry) => entry.id === mapId);
        if (!map || !map.boss || state.level < map.requirement) return;
        if (currentFoe && currentFoe.isBoss && currentFoe.id === map.boss.id) { toast('首領戰已經開始。'); return; }
        const cooldownUntil = safeInt(state.bossCooldowns && state.bossCooldowns[map.boss.id], 0, 0, Number.MAX_SAFE_INTEGER);
        if (cooldownUntil > Date.now()) { toast('首領尚在冷卻，剩餘 ' + Math.ceil((cooldownUntil - Date.now()) / 3600000) + ' 小時。'); return; }
        state.map = map.id;
        if (!state.mapsVisited.includes(map.id)) state.mapsVisited.push(map.id);
        currentFoe = { ...map.boss, isBoss: true };
        currentMonsterInstance = null;
        state.monsterInstance = null;
        enemyHp = foeMaxHp(currentFoe);
        state.bossTurn = 0; state.bossPhase = 1; state.bossBleedTurns = 0;
        attackRemainder = 0;
        pushLog('你開始挑戰區域首領「' + currentFoe.name + '」！');
        toast('首領戰開始！');
        checkAchievements();
        save(); render();
      }
      function craftItem(recipeId) {
        const recipe = craftingRecipes.find((entry) => entry.id === recipeId);
        if (!recipe || state.level < recipe.level) return false;
        const output = itemDefinitions[recipe.output];
        if (!output) return false;
        if (state.gold < recipe.gold) { toast('銀幣不足，無法製作。'); return false; }
        for (const [id, quantity] of Object.entries(recipe.ingredients)) {
          if (safeInt(state.inventory[id], 0, 0, 1_000_000) < quantity) { toast('素材不足：' + itemDefinitions[id].name); return false; }
        }
        if (output.equipSlot ? state.equipmentInstances.length >= 5000 : safeInt(state.inventory[recipe.output], 0, 0, 1_000_000) >= output.maxStack) { toast('背包或裝備個體已達上限。'); return false; }
        Object.entries(recipe.ingredients).forEach(([id, quantity]) => {
          state.inventory[id] -= quantity;
          if (state.inventory[id] <= 0) delete state.inventory[id];
        });
        state.gold -= recipe.gold;
        addInventoryItem(recipe.output, 1);
        state.craftedCount += 1;
        inventoryNeedsRender = true; craftingNeedsRender = true;
        pushLog('製作完成：「' + output.name + '」。');
        toast('製作成功：' + output.name);
        checkAchievements();
        save(); render();
        return true;
      }
      function taiwanDayKey(timestamp = Date.now()) {
        const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(timestamp));
        const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
        return values.year + '-' + values.month + '-' + values.day;
      }
      function refreshDailyQuestDay() {
        const today = taiwanDayKey();
        if (state.dailyQuestDay !== today) {
          state.dailyQuestDay = today;
          state.dailyQuestCompletions = {};
          if (state.activeQuestId) {
            const active = questDefinitions.find(q => q.id === state.activeQuestId);
            if (active && active.repeatable) { state.activeQuestId = null; state.questProgress = 0; }
          }
        }
      }
      function dailyQuestCount(id) { return safeInt(state.dailyQuestCompletions && state.dailyQuestCompletions[id], 0, 0, 10); }
      function acceptQuest(questId) {
        refreshDailyQuestDay();
        const quest = questDefinitions.find((entry) => entry.id === questId);
        if (!quest || state.activeQuestId || (!quest.repeatable && state.completedQuestIds.includes(questId)) || (quest.repeatable && dailyQuestCount(questId) >= quest.dailyLimit)) return;
        if (state.level < (quest.requiredLevel || 1)) { toast('需要 Lv.' + quest.requiredLevel + ' 才能接受此任務。'); return; }
        state.activeQuestId = questId;
        state.questProgress = 0; questNeedsRender = true;
        pushLog('接受任務：「' + quest.name + '」。');
        toast('已接受任務：' + quest.name);
        save(); render();
      }
      function renderShop() {
        const npcRoot = $('shopNpcList'), catalog = $('shopCatalog');
        npcRoot.replaceChildren(); catalog.replaceChildren();
        shopSystem.listNpcs().forEach(npc => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'shop-npc-button' + (selectedNpcId === npc.id ? ' active' : '');
          button.dataset.shopNpc = npc.id;
          button.textContent = npc.name;
          button.setAttribute('aria-pressed', String(selectedNpcId === npc.id));
          npcRoot.append(button);
        });
        const npc = shopSystem.getNpc(selectedNpcId) || shopSystem.listNpcs()[0];
        if (!npc) return;
        selectedNpcId = npc.id;
        const intro = document.createElement('div');
        intro.className = 'feature-meta shop-intro';
        intro.textContent = npc.description;
        catalog.append(intro);
        if (state.level < npc.requiredLevel) {
          const locked = document.createElement('div');
          locked.className = 'feature-empty';
          locked.textContent = '需要 Lv.' + npc.requiredLevel + ' 才能使用此 NPC 服務。';
          catalog.append(locked);
          return;
        }
        if (npc.role === 'merchant') {
          const stock = shopSystem.listStock(npc.id, state.level);
          stock.forEach(entry => {
            const item = entry.item, card = document.createElement('div');
            card.className = 'feature-card';
            const title = document.createElement('div'); title.className = 'feature-title';
            const name = document.createElement('span'); name.textContent = item.name;
            const price = document.createElement('span'); price.textContent = entry.buyPrice.toLocaleString() + ' G';
            title.append(name, price);
            const meta = document.createElement('div'); meta.className = 'feature-meta';
            meta.textContent = item.category + '｜' + item.description + (item.equipSlot ? '｜需求 Lv.' + item.requiredLevel : '');
            const actions = document.createElement('div'); actions.className = 'feature-actions';
            [1,5].forEach(quantity => {
              const button = document.createElement('button'); button.type = 'button';
              button.dataset.shopBuy = entry.itemId; button.dataset.quantity = String(quantity);
              button.textContent = '購買 ×' + quantity;
              const owned = item.equipSlot ? state.equipmentInstances.length : (entry.itemId === 'health_potion' ? state.potions : safeInt(state.inventory[entry.itemId],0,0,1000000));
              const cap = item.equipSlot ? 5000 : (entry.itemId === 'health_potion' ? 99 : item.maxStack);
              button.disabled = state.gold < entry.buyPrice * quantity || owned + quantity > cap;
              actions.append(button);
            });
            card.append(title, meta, actions); catalog.append(card);
          });
          if (!stock.length) {
            const empty = document.createElement('div'); empty.className = 'feature-empty';
            empty.textContent = '目前等級沒有可購買的商品。'; catalog.append(empty);
          }
        } else if (npc.role === 'buyer') {
          const sellable = Object.entries(itemDefinitions).filter(([id,item]) =>
            item.sellable && !item.equipSlot && safeInt(state.inventory[id],0,0,1000000) > 0);
          sellable.forEach(([id,item]) => {
            const owned = safeInt(state.inventory[id],0,0,1000000);
            const unitPrice = shopSystem.sellPrice(npc.id,id);
            const card = document.createElement('div'); card.className = 'feature-card';
            const title = document.createElement('div'); title.className = 'feature-title';
            const name = document.createElement('span'); name.textContent = item.name + ' ×' + owned;
            const price = document.createElement('span'); price.textContent = unitPrice.toLocaleString() + ' G／個';
            title.append(name,price);
            const meta = document.createElement('div'); meta.className = 'feature-meta'; meta.textContent = item.description;
            const actions = document.createElement('div'); actions.className = 'feature-actions';
            [['sell-one','出售 1 個'],['sell-all','全部出售']].forEach(([action,label]) => {
              const button = document.createElement('button'); button.type = 'button';
              button.dataset.shopSell = id; button.dataset.action = action; button.textContent = label;
              button.disabled = unitPrice <= 0 || state.gold + unitPrice * (action === 'sell-all' ? owned : 1) > 1000000000000;
              actions.append(button);
            });
            card.append(title,meta,actions); catalog.append(card);
          });
          if (!sellable.length) {
            const empty = document.createElement('div'); empty.className = 'feature-empty';
            empty.textContent = '目前沒有可出售的素材。'; catalog.append(empty);
          }
        } else if (npc.role === 'service') {
          const instances = Array.isArray(state.equipmentInstances) ? state.equipmentInstances : [];
          instances.forEach(inst => {
            const item = getEquipmentDefinition(inst);
            if (!item) return;
            const equipped = Object.values(state.equipment).includes(inst.instanceId);
            const card = document.createElement('div'); card.className = 'feature-card';
            const title = document.createElement('div'); title.className = 'feature-title';
            const name = document.createElement('span'); name.textContent = item.name + ' +' + inst.upgradeLevel + (equipped ? '｜已裝備' : '');
            const quality = document.createElement('span'); quality.textContent = equipmentQualityName(inst.quality);
            title.append(name,quality);
            const meta = document.createElement('div'); meta.className = 'feature-meta';
            meta.textContent = '耐久 ' + inst.durability + '/' + inst.maxDurability + '｜' + (inst.affixes.map(id => equipmentAffixDefinitions[id]?.name || id).join('、') || '無詞綴');
            const actions = document.createElement('div'); actions.className = 'feature-actions';
            [['upgrade','強化',inst.durability<=0||inst.upgradeLevel>=30],
             ['upgrade-protected','保護強化',inst.durability<=0||inst.upgradeLevel>=30||safeInt(state.inventory.basic_protection_seal,0,0,999)<1],
             ['repair','修理',inst.durability>=inst.maxDurability]].forEach(([action,label,disabled]) => {
              const button = document.createElement('button'); button.type = 'button';
              button.dataset.shopGearAction = action; button.dataset.instanceId = inst.instanceId;
              button.textContent = label; button.disabled = disabled; actions.append(button);
            });
            card.append(title,meta,actions); catalog.append(card);
          });
          if (!instances.length) {
            const empty = document.createElement('div'); empty.className = 'feature-empty';
            empty.textContent = '目前沒有需要處理的裝備。'; catalog.append(empty);
          }
        }
      }
      function renderCrafting() {
        const root = $('craftingList'); root.replaceChildren();
        craftingRecipes.forEach((recipe) => {
          const item = itemDefinitions[recipe.output];
          const card = document.createElement('div'); card.className = 'feature-card';
          const title = document.createElement('div'); title.className = 'feature-title';
          const name = document.createElement('span'); name.textContent = item.name;
          const level = document.createElement('span'); level.textContent = 'Lv.' + recipe.level;
          title.append(name, level);
          const meta = document.createElement('div'); meta.className = 'feature-meta';
          const materialText = Object.entries(recipe.ingredients).map(([id, need]) => {
            const have = safeInt(state.inventory[id], 0, 0, 1_000_000);
            return itemDefinitions[id].name + ' ' + have + '/' + need;
          }).join('、');
          meta.textContent = materialText + '；製作費 ' + recipe.gold + ' G；' + formatEquipmentStats(item.stats);
          const actions = document.createElement('div'); actions.className = 'feature-actions';
          const button = document.createElement('button'); button.textContent = '製作';
          const enough = state.level >= recipe.level && state.gold >= recipe.gold && Object.entries(recipe.ingredients).every(([id, need]) => safeInt(state.inventory[id], 0, 0, 1_000_000) >= need);
          button.disabled = !enough; button.dataset.craftId = recipe.id;
          actions.append(button); card.append(title, meta, actions); root.append(card);
        });
      }
      function renderQuests() {
        const root = $('questList'); root.replaceChildren();
        if (state.activeQuestId) {
          const active = questDefinitions.find((q) => q.id === state.activeQuestId);
          if (active) {
            const card = document.createElement('div'); card.className = 'feature-card';
            const title = document.createElement('div'); title.className = 'feature-title'; title.textContent = '進行中｜' + active.name;
            const meta = document.createElement('div'); meta.className = 'feature-meta'; meta.textContent = active.description + ' 進度：' + state.questProgress + '/' + active.amount + '；獎勵 ' + active.exp + ' EXP、' + active.gold + ' G。';
            card.append(title, meta); root.append(card);
          }
        }
        refreshDailyQuestDay();
        questDefinitions.forEach((quest) => {
          const card = document.createElement('div'); card.className = 'feature-card';
          const title = document.createElement('div'); title.className = 'feature-title'; title.textContent = quest.name;
          const meta = document.createElement('div'); meta.className = 'feature-meta'; meta.textContent = quest.description + ' 獎勵：' + quest.exp + ' EXP、' + quest.gold + ' G。';
          const actions = document.createElement('div'); actions.className = 'feature-actions';
          const button = document.createElement('button');
          const complete = !quest.repeatable && state.completedQuestIds.includes(quest.id);
          const dailyDone = quest.repeatable ? dailyQuestCount(quest.id) : 0;
          const exhausted = quest.repeatable && dailyDone >= quest.dailyLimit;
          meta.textContent += quest.repeatable ? ' 今日完成：' + dailyDone + '/' + quest.dailyLimit + '（台灣時間每日重置）' : '';
          button.textContent = complete ? '已完成' : (exhausted ? '今日已完成' : (state.activeQuestId === quest.id ? '進行中' : (quest.repeatable ? '接受委託' : '接受任務')));
          button.disabled = complete || exhausted || Boolean(state.activeQuestId) || state.level < (quest.requiredLevel || 1);
          button.dataset.questId = quest.id;
          actions.append(button); card.append(title, meta, actions); root.append(card);
        });
      }
      function renderAchievements() {
        const root = $('achievementList'); root.replaceChildren();
        const unlocked = new Set(state.achievementsUnlocked);
        const completedCount = achievementDefinitions.filter(a => unlocked.has(a.id)).length;
        const incompleteCount = achievementDefinitions.length - completedCount;
        $('achievementIncompleteTab').textContent = '未完成 (' + incompleteCount + ')';
        $('achievementCompleteTab').textContent = '完成 (' + completedCount + ')';
        $('achievementIncompleteTab').classList.toggle('active', activeAchievementTab === 'incomplete');
        $('achievementCompleteTab').classList.toggle('active', activeAchievementTab === 'complete');
        $('achievementIncompleteTab').setAttribute('aria-pressed', String(activeAchievementTab === 'incomplete'));
        $('achievementCompleteTab').setAttribute('aria-pressed', String(activeAchievementTab === 'complete'));
        const visible = achievementDefinitions.filter(a => unlocked.has(a.id) === (activeAchievementTab === 'complete'));
        if (!visible.length) {
          const empty = document.createElement('div'); empty.className = 'feature-empty';
          empty.textContent = activeAchievementTab === 'complete' ? '尚未完成任何成就。' : '所有成就均已完成。';
          root.append(empty); return;
        }
        visible.forEach(achievement => {
          const done = unlocked.has(achievement.id);
          const card = document.createElement('div'); card.className = 'feature-card';
          const title = document.createElement('div'); title.className = 'feature-title' + (done ? ' achievement-done' : '');
          title.textContent = (done ? '✓ ' : '◇ ') + achievement.name;
          const meta = document.createElement('div'); meta.className = 'feature-meta'; meta.textContent = achievement.description + ' 獎勵：' + achievement.reward + ' G' + (done ? '｜已領取' : '｜尚未解鎖');
          card.append(title, meta); root.append(card);
        });
      }
      function updateBossButton() {
        const map = currentMap();
        const button = $('bossButton');
        const boss = map.boss;
        const inBossFight = Boolean(currentFoe && currentFoe.isBoss && currentFoe.id === (boss && boss.id));
        const cooldownUntil = boss ? safeInt(state.bossCooldowns && state.bossCooldowns[boss.id], 0, 0, Number.MAX_SAFE_INTEGER) : 0;
        const cooling = cooldownUntil > Date.now();
        button.disabled = !boss || state.level < map.requirement || cooling || inBossFight;
        button.textContent = !boss ? '此區域沒有首領' : (cooling ? '首領冷卻中｜' + Math.ceil((cooldownUntil - Date.now()) / 3600000) + ' 小時' : (inBossFight ? '首領戰進行中' : '挑戰首領｜' + boss.name + ' Lv.' + boss.level));
      }
      function renderMaps() {
        const root = $('mapList');
        root.replaceChildren();
        maps.forEach((map) => {
          const locked = state.level < map.requirement;
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.mapId = map.id;
          button.className = 'map-option' + (state.map === map.id ? ' selected' : '');
          button.disabled = locked;
          const title = document.createElement('span');
          title.className = 'map-title';
          const name = document.createElement('b'); name.textContent = map.name;
          const tag = document.createElement('span'); tag.className = 'map-status' + (locked ? ' lock' : '');
          tag.textContent = locked ? 'Lv.' + map.requirement + ' 開放' : '可探索';
          title.append(name, tag);
          const meta = document.createElement('div'); meta.className = 'map-meta';
          const levels = map.foes.map((foe) => foe.level);
          meta.textContent = map.foes.length + ' 種魔物 · Lv.' + Math.min(...levels) + '–' + Math.max(...levels);
          button.append(title, meta);
          button.addEventListener('click', () => changeMap(map.id));
          root.append(button);
        });
      }
      function updateMapListState() {
        $('mapList').querySelectorAll('[data-map-id]').forEach((button) => {
          const map = maps.find((item) => item.id === button.dataset.mapId);
          if (!map) return;
          const locked = state.level < map.requirement;
          button.disabled = locked;
          button.classList.toggle('selected', state.map === map.id);
          const tag = button.querySelector('.map-status');
          if (tag) {
            tag.textContent = locked ? 'Lv.' + map.requirement + ' 開放' : '可探索';
            tag.classList.toggle('lock', locked);
          }
        });
      }
      function renderEquipment(){
        const root=$('equipmentList');root.replaceChildren();
        equipmentSlots.forEach(([slot,label])=>{const id=state.equipment[slot],inst=getEquipmentInstance(id),item=getEquipmentDefinition(inst),row=document.createElement('div');row.className='equipment-slot';
          const info=document.createElement('div');info.className='equipment-slot-info';const sl=document.createElement('div');sl.className='equipment-slot-label';sl.textContent=label;
          const nm=document.createElement('div');nm.className='equipment-slot-name';nm.textContent=item?item.name+' +'+inst.upgradeLevel+' ['+equipmentQualityName(inst.quality)+']':'尚未裝備';info.append(sl,nm);
          if(item){const meta=document.createElement('div');meta.className='equipment-slot-bonus';meta.textContent=inst.durability+'/'+inst.maxDurability+' 耐久｜'+(inst.affixes.map(id=>equipmentAffixDefinitions[id]?.name||id).join('、')||'無詞綴')+'｜'+(formatEquipmentStats(equipmentInstanceStats(inst))||'無加成')+(inst.durability<=0?'｜已損壞':'');info.append(meta);}
          row.append(info);if(item){[['upgrade','強化'],['upgrade-protected','保護強化'],['repair','修理'],['unequip','卸下']].forEach(([action,label])=>{const btn=document.createElement('button');btn.type='button';btn.dataset.equipAction=action;btn.dataset.slot=slot;btn.textContent=label;btn.disabled=((action==='upgrade'||action==='upgrade-protected')&&inst.durability<=0)||(action==='upgrade-protected'&&safeInt(state.inventory.basic_protection_seal,0,0,999)<1)||(action==='repair'&&inst.durability>=inst.maxDurability);row.append(btn);});}root.append(row);
        });
      }
      function renderInventory(){
        const root=$('inventoryList');root.replaceChildren();
        const entries=[['health_potion',state.potions],...Object.entries(state.inventory).filter(([,n])=>n>0)];
        entries.forEach(([itemId,count])=>{const item=itemDefinitions[itemId]||{name:itemId,category:'物品',description:'',sellable:false};const row=document.createElement('div');row.className='inventory-item';
          const info=document.createElement('div'),name=document.createElement('div');name.className='item-name';name.textContent=item.name+' ×'+count;
          const meta=document.createElement('div');meta.className='item-meta';meta.textContent=item.category+'｜'+item.description;info.append(name,meta);
          const actions=document.createElement('div');actions.className='item-actions';const btn=document.createElement('button');btn.type='button';btn.dataset.action=itemId==='health_potion'?'use-potion':(item.equipSlot?'convert-equipment':'sell-one');btn.dataset.itemId=itemId;btn.textContent=itemId==='health_potion'?'使用':(item.equipSlot?'轉換為裝備個體':'出售 1 個');btn.disabled=itemId==='health_potion'?(count<1||currentHp>=maxHp()):(item.equipSlot?state.equipmentInstances.length>=5000:(!item.sellable||count<1));actions.append(btn);row.append(info,actions);root.append(row);
        });
        const equipped=new Set(Object.values(state.equipment).filter(Boolean));
        state.equipmentInstances.filter(inst=>!equipped.has(inst.instanceId)).forEach(inst=>{const item=getEquipmentDefinition(inst);if(!item)return;const row=document.createElement('div');row.className='inventory-item';
          const info=document.createElement('div'),name=document.createElement('div');name.className='item-name';name.textContent=item.name+' +'+inst.upgradeLevel+'｜'+equipmentQualityName(inst.quality);
          const meta=document.createElement('div');meta.className='item-meta';meta.textContent=(inst.affixes.map(id=>equipmentAffixDefinitions[id]?.name||id).join('、')||'無詞綴')+'｜耐久 '+inst.durability+'/'+inst.maxDurability+'｜'+formatEquipmentStats(equipmentInstanceStats(inst))+(inst.durability<=0?'｜已損壞':'');info.append(name,meta);
          const actions=document.createElement('div');actions.className='item-actions';
          [['equip','裝備',inst.durability<=0],['upgrade','強化',inst.durability<=0||inst.upgradeLevel>=30],['upgrade-protected','保護強化',inst.durability<=0||inst.upgradeLevel>=30||safeInt(state.inventory.basic_protection_seal,0,0,999)<1],['repair','修理',inst.durability>=inst.maxDurability]].forEach(([act,label,disabled])=>{const btn=document.createElement('button');btn.type='button';btn.dataset.gearAction=act;btn.dataset.instanceId=inst.instanceId;btn.textContent=label;btn.disabled=disabled;actions.append(btn);});
          row.append(info,actions);root.append(row);
        });
        if(!root.children.length){const empty=document.createElement('span');empty.className='empty';empty.textContent='尚無物品。';root.append(empty);}
      }
      function render() {
        Array.from(skillSelect.options).forEach(option => { const skill = skillsById[option.value]; option.disabled = !skill || state.level < skill.requiredLevel; });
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
        $('skillSelect').value = state.skill;
        updateMapListState();
        $('expPenalty').textContent = expPenaltyLabel(currentFoe);
        updateBossButton();
        if (craftingNeedsRender) { renderCrafting(); craftingNeedsRender = false; }
        if (shopNeedsRender) { renderShop(); shopNeedsRender = false; }
        if (questNeedsRender) { renderQuests(); questNeedsRender = false; }
        if (achievementNeedsRender) { renderAchievements(); achievementNeedsRender = false; }
        if (inventoryNeedsRender) {
          renderInventory();
          inventoryNeedsRender = false;
        }
        if (equipmentNeedsRender) {
          renderEquipment();
          equipmentNeedsRender = false;
        }
      }
      function changeMap(id) {
        const map = maps.find((m) => m.id === id);
        if (!map || state.level < map.requirement) return;
        state.map = id; currentFoe = pickFoe(map); attackRemainder = 0;
        currentFoe.isBoss = false;
        currentMonsterInstance = createMonsterInstance(currentFoe);
        enemyHp = foeMaxHp(currentFoe);
        state.monsterInstance = null; state.bossTurn = 0; state.bossPhase = 1; state.bossBleedTurns = 0;
        if (!state.mapsVisited.includes(id)) state.mapsVisited.push(id);
        checkAchievements();
        pushLog('你前往「' + map.name + '」開始探索。');
        $('dropLine').textContent = '探索中：' + map.name;
        save(); render();
      }
      function attackNow() {
        performSelectedSkill(true);
        save(); render();
      }

      const select = $('characterSelect');
      Object.entries(characters).forEach(([id, c]) => { const option = document.createElement('option'); option.value = id; option.textContent = c.name; select.append(option); });
      const skillSelect = $('skillSelect');
      skillSelect.replaceChildren();
      Object.values(skillsById).forEach(skill => {
        const option = document.createElement('option');
        option.value = skill.id;
        option.textContent = skill.name + '｜' + skill.description;
        option.disabled = state.level < skill.requiredLevel;
        skillSelect.append(option);
      });
      $('enterCharacterSelection').addEventListener('click', () => {
        pendingCharacter = state.character;
        renderCharacterChoices();
        showScreen('characters');
      });
      $('backToStart').addEventListener('click', () => showScreen('start'));
      $('startingTypeChoice').addEventListener('change', (event) => {
        pendingType = Number(event.target.value);
        renderStartingPreview();
      });
      $('confirmCharacter').addEventListener('click', () => {
        applyBuild(pendingCharacter, pendingType);
        attackRemainder = 0;
        gameStarted = true;
        lastTick = Date.now();
        pushLog('你選擇了 ' + characters[state.character].name + '的' + startFor(state.character, state.startingType).weapon + '・' + startFor(state.character, state.startingType).type + '，旅程開始。');
        render(); save(); showScreen('game');
      });
      $('exportSaveButton').addEventListener('click', () => {
        save();
        const payload = saveManager.readPrimary();
        if (!payload) { toast('目前沒有可匯出的存檔。'); return; }
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'talesweaver-save-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.append(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        toast('存檔已匯出。');
      });
      $('importSaveButton').addEventListener('click', () => $('importSaveInput').click());
      $('importSaveInput').addEventListener('change', event => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const imported = JSON.parse(String(reader.result || ''));
            const validation = validateImport(imported, { maxVersion: SAVE_VERSION });
            if (validation !== true || !characters[imported.character]) {
              throw new Error(validation === true ? '存檔角色 ID 不存在。' : validation);
            }
            const normalized = saveNormalizer.normalize(imported);
            normalized.saveVersion = SAVE_VERSION;
            saveManager.write(JSON.stringify(normalized));
            toast('存檔匯入成功，正在重新載入。');
            location.reload();
          } catch (error) {
            toast('匯入失敗：' + (error && error.message ? error.message : '存檔格式錯誤'));
          } finally {
            event.target.value = '';
          }
        };
        reader.onerror = () => toast('無法讀取存檔檔案。');
        reader.readAsText(file);
      });
      $('toggleBattle').addEventListener('click', () => { state.autoBattle = !state.autoBattle; attackRemainder = 0; pushLog(state.autoBattle ? '你繼續踏上旅途。' : '你在安全處稍作休息。'); save(); render(); });
      $('manualAttack').addEventListener('click', attackNow);
      $('achievementTabs').addEventListener('click', event => {
        const button = event.target.closest('button[data-achievement-tab]');
        if (!button) return;
        activeAchievementTab = button.dataset.achievementTab;
        renderAchievements();
      });
      $('characterSelect').addEventListener('change', (event) => { applyBuild(event.target.value, 0); attackRemainder = 0; pushLog('角色記錄已切換為 ' + characters[state.character].name + '。'); save(); render(); });
      $('skillSelect').addEventListener('change', (event) => { state.skill = event.target.value; attackRemainder = 0; pushLog('自動技能設定已更新。'); save(); render(); });
      document.querySelectorAll('[data-stat]').forEach((button) => button.addEventListener('click', () => {
        const stat = button.dataset.stat;
        if (!state.statPoints) return;
        state.stats[stat] += 1; state.statPoints -= 1;
        if (stat === 'def') currentHp = Math.min(maxHp(), currentHp + 4);
        pushLog('將 1 點素質分配至 ' + stat.toUpperCase() + '。'); save(); render();
      }));
      $('shopNpcList').addEventListener('click', event => {
        const button = event.target.closest('button[data-shop-npc]');
        if (!button) return;
        selectedNpcId = button.dataset.shopNpc;
        shopNeedsRender = true; render();
      });
      $('shopCatalog').addEventListener('click', event => {
        const gearButton = event.target.closest('button[data-shop-gear-action]');
        if (gearButton && !gearButton.disabled) {
          const id = gearButton.dataset.instanceId, action = gearButton.dataset.shopGearAction;
          if (action === 'upgrade') upgradeEquipment(id);
          else if (action === 'upgrade-protected') upgradeEquipment(id,true);
          else if (action === 'repair') repairEquipment(id);
          shopNeedsRender = inventoryNeedsRender = equipmentNeedsRender = true;
          save(); render(); return;
        }
        const buyButton = event.target.closest('button[data-shop-buy]');
        if (buyButton && !buyButton.disabled) {
          const itemId = buyButton.dataset.shopBuy, quantity = safeInt(buyButton.dataset.quantity,1,1,5);
          const entry = shopSystem.listStock(selectedNpcId,state.level).find(row => row.itemId === itemId);
          if (!entry) return;
          const total = entry.buyPrice * quantity, item = itemDefinitions[itemId];
          if (!item || state.gold < total) { toast('銀幣不足。'); return; }
          let added = false;
          if (itemId === 'health_potion') {
            if (state.potions + quantity <= 99) { state.potions += quantity; added = true; }
          } else added = addInventoryItem(itemId,quantity);
          if (!added) { toast('背包容量或物品持有上限不足。'); return; }
          state.gold -= total;
          inventoryNeedsRender = craftingNeedsRender = shopNeedsRender = true;
          toast('購買 ' + item.name + ' ×' + quantity + '，花費 ' + total.toLocaleString() + ' G。');
          pushLog('向「' + shopSystem.getNpc(selectedNpcId).name + '」購買 ' + item.name + ' ×' + quantity + '。');
          save(); render(); return;
        }
        const sellButton = event.target.closest('button[data-shop-sell]');
        if (sellButton && !sellButton.disabled) {
          const itemId = sellButton.dataset.shopSell, action = sellButton.dataset.action;
          const item = itemDefinitions[itemId], owned = safeInt(state.inventory[itemId],0,0,1000000);
          const unitPrice = shopSystem.sellPrice(selectedNpcId,itemId);
          const quantity = action === 'sell-all' ? owned : 1;
          const income = unitPrice * quantity;
          if (!item || owned < quantity || income <= 0 || state.gold + income > 1000000000000) return;
          state.inventory[itemId] = owned - quantity;
          if (!state.inventory[itemId]) delete state.inventory[itemId];
          state.gold += income;
          inventoryNeedsRender = craftingNeedsRender = shopNeedsRender = true;
          toast('出售 ' + item.name + ' ×' + quantity + '，獲得 ' + income.toLocaleString() + ' G。');
          pushLog('向素材收購商出售 ' + item.name + ' ×' + quantity + '。');
          save(); render();
        }
      });
      $('inventoryList').addEventListener('click', (event) => {
        const gear = event.target.closest('button[data-gear-action]');
        if(gear&&!gear.disabled){const id=gear.dataset.instanceId,act=gear.dataset.gearAction;if(act==='equip')equipItem(id);else if(act==='upgrade')upgradeEquipment(id);else if(act==='upgrade-protected')upgradeEquipment(id,true);else if(act==='repair')repairEquipment(id);save();render();return;}
        const button = event.target.closest('button[data-action]');
        if (!button || button.disabled) return;
        const action = button.dataset.action;
        const itemId = button.dataset.itemId;
        if (action === 'equip') {
          if (equipItem(itemId)) { save(); render(); }
          return;
        }
        if (action === 'convert-equipment') {
          if (safeInt(state.inventory[itemId],0,0,1000000)>0 && addInventoryItem(itemId,1)) { state.inventory[itemId]--; if(!state.inventory[itemId])delete state.inventory[itemId]; save(); render(); }
          return;
        }
        if (action === 'use-potion' && itemId === 'health_potion') {
          if (state.potions < 1) { toast('沒有生命藥水。'); return; }
          if (currentHp >= maxHp()) { toast('HP 已滿，無須使用藥水。'); return; }
          const recovery = Math.max(1, Math.round(maxHp() * .35));
          const actual = Math.min(recovery, maxHp() - currentHp);
          currentHp += actual;
          state.potions -= 1;
          inventoryNeedsRender = true;
          toast('生命藥水生效，恢復 ' + Math.floor(actual) + ' HP。');
          pushLog('使用生命藥水，恢復 ' + Math.floor(actual) + ' HP。');
        } else if (action === 'sell-one' || action === 'sell-all') {
          const item = itemDefinitions[itemId];
          const owned = safeInt(state.inventory[itemId], 0, 0, 1_000_000);
          if (!item || !item.sellable || owned < 1 || item.sellPrice < 0) return;
          const quantity = action === 'sell-all' ? owned : 1;
          const income = quantity * item.sellPrice;
          if (income <= 0) { toast('此物品目前沒有收購價格。'); return; }
          if (state.gold + income > 1_000_000_000_000) { toast('銀幣已達持有上限，無法出售。'); return; }
          state.inventory[itemId] = owned - quantity;
          if (state.inventory[itemId] <= 0) delete state.inventory[itemId];
          state.gold += income;
          inventoryNeedsRender = true; craftingNeedsRender = true;
          toast('出售 ' + item.name + ' ×' + quantity + '，獲得 ' + income + ' G。');
          pushLog('出售 ' + item.name + ' ×' + quantity + '，獲得 ' + income + ' G。');
        }
        save(); render();
      });

      $('bossButton').addEventListener('click', () => challengeBoss(state.map));
      $('craftingList').addEventListener('click', (event) => {
        const button = event.target.closest('button[data-craft-id]');
        if (button && !button.disabled) craftItem(button.dataset.craftId);
      });
      $('questList').addEventListener('click', (event) => {
        const button = event.target.closest('button[data-quest-id]');
        if (button && !button.disabled) acceptQuest(button.dataset.questId);
      });
      $('equipmentList').addEventListener('click', (event) => {
        const button=event.target.closest('button[data-equip-action]');if(!button||button.disabled)return;
        const slot=button.dataset.slot,id=state.equipment[slot],action=button.dataset.equipAction;
        if(action==='unequip')unequipItem(slot);else if(action==='upgrade')upgradeEquipment(id);else if(action==='upgrade-protected')upgradeEquipment(id,true);else if(action==='repair')repairEquipment(id);
        save();render();
      });

      // 離線期間以同一套戰鬥規則結算，最多累積八小時。
      const now = Date.now();
      const lastSeen = Number.isFinite(state.lastSeen) ? state.lastSeen : now;
      const elapsed = Math.max(0, Math.min(MAX_OFFLINE_MS, now - lastSeen));
      if (elapsed > 0) {
        const beforeKills = state.kills;
        const beforeGold = state.gold;
        const wasOfflineBoss = Boolean(currentFoe && currentFoe.isBoss);
        simulate(elapsed, { offline: true });
        const earnedKills = state.kills - beforeKills;
        if (elapsed > 60_000) {
          const minutes = Math.floor(elapsed / 60_000);
          const notice = $('offlineNotice');
          notice.style.display = 'block';
          notice.textContent = wasOfflineBoss
            ? '角色離線了 ' + minutes + ' 分鐘；首領戰不會在離線期間進行，首領 HP 與階段進度已保留。SP、MP 已依時間恢復。'
            : (state.autoBattle
              ? '角色離線了 ' + minutes + ' 分鐘，擊退 ' + earnedKills + ' 隻魔物，獲得 ' + (state.gold - beforeGold) + ' G；SP、MP 已依時間恢復。離線收益最多計算 8 小時。'
              : '角色離線了 ' + minutes + ' 分鐘；冒險已暫停，SP、MP 已依時間恢復。離線恢復最多計算 8 小時。');
        }
        if (earnedKills > 0) pushLog('離線冒險結算：' + earnedKills + ' 隻魔物。');
      }
      suppressLog = false;
      pushLog('旅程開始。你正在「' + currentMap().name + '」探索。');
      if (!state.mapsVisited.includes(state.map)) state.mapsVisited.push(state.map);
      renderMaps();
      equipmentNeedsRender = true;
      render();
      save();
      showScreen('start');
      setInterval(() => {
        if (!gameStarted) return;
        if (document.visibilityState === 'hidden') return;
        const current = Date.now();
        // 背景頁面不直接執行即時戰鬥；恢復前景時改走 offline 模式結算。
        const delta = Math.min(MAX_OFFLINE_MS, Math.max(0, current - lastTick));
        lastTick = current;
        simulate(delta);
        render();
        if (current - lastSaveAt >= 5000) save();
      }, 1000);
      let pageWasHidden = false;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          pageWasHidden = true;
          save();
        } else if (pageWasHidden) {
          const resumedAt = Date.now();
          const hiddenDuration = Math.max(0, Math.min(MAX_OFFLINE_MS, resumedAt - lastTick));
          lastTick = resumedAt;
          pageWasHidden = false;
          if (gameStarted && hiddenDuration > 0) {
            simulate(hiddenDuration, { offline: true });
            render();
            save();
          }
        }
      });
      window.addEventListener('pagehide', save);
    })().catch(error => {
      const overlay = document.getElementById('csvLoaderOverlay');
      const message = overlay && overlay.querySelector('div:nth-child(2)');
      if (overlay) overlay.hidden = false;
      if (message) message.textContent = '遊戲初始化失敗：' + (error && error.message ? error.message : String(error));
      console.error('TalesWeaver initialization failed:', error);
    });
