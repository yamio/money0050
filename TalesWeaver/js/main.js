// TalesWeaver - extracted game logic from TalesWeaver_第二階段_擴充版.html
// Equipment instances are persisted by instanceId; legacy item stacks migrate without deletion.
// Application entry point: load and validate game data, assemble systems, coordinate state and runtime loop.
// Character, equipment, combat, monster runtime, rewards, quests, achievements, crafting, world, shops and UI are delegated to modules.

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
      const [classRows, masteryProgressionRows, skillTreeRows, characterTalentRows, talentProgressionRows, skillEffectRows, classSkillRows, classSkillEffectRows, characters, monsterRows, mapRows, skillRows, economyRows, questRows, recipeRows, achievementRows, itemRows, equipmentRows, equipmentDropPoolRows, levelProgressionRows, monsterAffixRows, monsterAffixEffectRows, monsterAffixRuleRows, monsterAffixCompatibilityRows, equipmentQualityRows, equipmentAffixRows, equipmentAffixPoolRows, upgradeRateRows, upgradeProtectionRows, durabilityRows, equipmentUpgradeCostRows, equipmentRepairRows, npcRows, shopInventoryRows, townRows] = await Promise.all([
        loadCSV('class_mastery.csv'),
        loadCSV('class_mastery_progression.csv'),
        loadCSV('skill_tree.csv'),
        loadCSV('character_talents.csv'),
        loadCSV('character_talent_progression.csv'),
        loadCSV('skill_effects.csv'),
        loadCSV('class_skills.csv'),
        loadCSV('class_skill_effects.csv'),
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
        loadCSV('equipment_drop_pools.csv'),
        loadCSV('level_progression.csv'),
        loadCSV('monster_affixes.csv'),
        loadCSV('monster_affix_effects.csv'),
        loadCSV('monster_affix_rules.csv'),
        loadCSV('monster_affix_compatibility.csv'), loadCSV('equipment_quality.csv'), loadCSV('equipment_affixes.csv'), loadCSV('equipment_affix_pools.csv'), loadCSV('upgrade_rates.csv'), loadCSV('upgrade_protection.csv'), loadCSV('durability.csv'), loadCSV('equipment_upgrade_costs.csv'), loadCSV('equipment_repair.csv'), loadCSV('npcs.csv'), loadCSV('shop_inventory.csv'),
        loadCSV('towns.csv')
      ]);
      Progression.loadTable(levelProgressionRows);
      const skillTreeSystem = window.TalesWeaverSkillTreeSystem.create({
        classes: classRows, nodes: skillTreeRows, talents: characterTalentRows,
        masteryProgression: masteryProgressionRows, talentProgression: talentProgressionRows, characterIds: Object.keys(characters)
      });
      const skillEffectSystem = window.TalesWeaverSkillEffectSystem.create({
        effects: skillEffectRows, skillTreeSystem
      });
      const classSkillSystem = window.TalesWeaverClassSkillSystem.create({
        skills: classSkillRows, effects: classSkillEffectRows, skillTreeSystem
      });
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
      const townsById = Object.fromEntries(townRows.map(row => [String(row.town_id || '').trim(), row]));
      if (Object.keys(townsById).length !== 10) throw new Error('towns.csv 必須包含 4 座主城與 6 座小鎮');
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
          townId: String(row.town_id || ''), townName: String((townsById[row.town_id] || {}).name || ''), townDescription: String((townsById[row.town_id] || {}).description || ''),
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
      if (maps.some(map => !townsById[map.townId])) throw new Error('maps.csv 引用了不存在的城鎮：' + maps.filter(map => !townsById[map.townId]).map(map => map.id).join(', '));
      if (!maps.length || new Set(maps.map(map => map.id)).size !== maps.length) {
        throw new Error('maps.csv 沒有有效地圖或存在重複 map_id');
      }
      // maps.csv 定義地圖與魔物配置；monsters.csv 定義所有一般魔物及首領數值。
      // 物品與裝備資料以 items.csv、equipment.csv 為唯一執行時來源。
      const equipmentByItemId = Object.fromEntries(equipmentRows.map(row => [row.item_id, row]));
      const equipmentStatFields = {
        atk: 'atk', matk: 'matk', def: 'def', mdef: 'mdef',
        hp: 'hp', sp: 'sp', mp: 'mp',
        stab: 'stab', hack: 'hack', int: 'int', dex: 'dex', agi: 'agi', mr: 'mr'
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
          potionType: String(row.potion_type || '').toUpperCase(),
          restorePercent: Math.max(0, Math.min(100, Number(row.restore_percent) || 0)),
          category: row.category,
          materialType: row.material_type || '',
          description: row.description,
          sellPrice: Math.max(0, Number(row.sell_price) || 0),
          buyPrice: Math.max(0, Number(row.buy_price) || 0),
          sellable: String(row.sellable).toLowerCase() === 'true',
          usable: String(row.usable).toLowerCase() === 'true',
          healPercent: Math.max(0, Math.min(100, Number(row.heal_percent) || 0)),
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
      const shopSystem = window.TalesWeaverShopSystem.create({ npcs: npcRows, inventory: shopInventoryRows, items: itemDefinitions, towns: townRows });
      if (new Set(itemRows.map(row => row.item_id)).size !== itemRows.length) throw new Error('items.csv 存在重複 item_id');
      const itemIdByName = Object.create(null);
      Object.entries(itemDefinitions).forEach(([id, item]) => { itemIdByName[item.name] = id; });
      const equipmentSlots = [
        ['weapon', '武器'], ['head', '頭部'], ['body', '身體'],
        ['hands', '手部'], ['feet', '腳部'], ['accessory', '飾品']
      ];
      const equipmentDropPools = equipmentDropPoolRows.map(row => ({
        mapId: String(row.map_id || '').trim(),
        itemId: String(row.item_id || '').trim(),
        requiredLevel: Math.max(1, Number(row.required_level) || 1),
        dropWeight: Math.max(0, Number(row.drop_weight) || 0)
      }));
      const equipmentPoolItemIds = new Set(equipmentDropPools.map(pool => pool.itemId));
      const equipmentPoolPairs = new Set();
      let hasDuplicateEquipmentPoolPair = false;
      equipmentDropPools.forEach(pool => {
        const pair = pool.mapId + ':' + pool.itemId;
        if (equipmentPoolPairs.has(pair)) hasDuplicateEquipmentPoolPair = true;
        equipmentPoolPairs.add(pair);
      });
      if (equipmentPoolItemIds.size !== equipmentRows.length ||
          equipmentRows.some(row => !equipmentPoolItemIds.has(String(row.item_id || '').trim())) ||
          hasDuplicateEquipmentPoolPair ||
          equipmentDropPools.some(pool => {
            const item = itemDefinitions[pool.itemId], map = maps.find(entry => entry.id === pool.mapId);
            return !pool.itemId || !item || !item.equipSlot || !map || pool.requiredLevel !== item.requiredLevel ||
              pool.requiredLevel < 1 || pool.requiredLevel > 200 || pool.dropWeight <= 0 ||
              pool.requiredLevel < map.minLevel - 9 || pool.requiredLevel > map.maxLevel;
          })) {
        throw new Error('equipment_drop_pools.csv 必須讓每件裝備至少有一筆有效配置，且地圖／裝備組合不可重複');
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
        targetMonsterId: (row.target_type === 'kill_name' || (row.target_type === 'boss' && row.target_id !== 'any_boss')) ? String(row.target_id || '') : '',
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
          targetValue: threshold,
          currentValue: metric,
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
        character: 'boris', startingType: 0, characterSelectionLocked: false, level: 1, exp: 0, gold: 50, kills: 0, statPoints: 0,
        stats: { stab: 3, hack: 4, dex: 1, agi: 1, int: 1, mr: 2, def: 3 },
        weapon: 0, potions: 5, inTown: false, potionSettings: {hp:{enabled:true,threshold:50},mp:{enabled:true,threshold:30},sp:{enabled:true,threshold:30}}, map: 'crandia1', skill: 'slash', autoBattle: true,
        inventory: {}, equipment: emptyEquipment(), equipmentInstances: null, focusKillsRemaining: 0, playerStatusEffects: [], classSkillCooldowns: {}, classSkillTurn: 0, classGuardTurns: 0, classGuardRate: 0, classShieldHp: 0, classShieldTurns: 0, classEvadeChance: 0, classEvadeTurns: 0, classCounterMultiplier: 0, classCounterTurns: 0, classReflectRate: 0, classReflectTurns: 0, classDefenseEncounter: 0, classChargeMultiplier: 1, classComboBonusHits: 0, lastSeen: Date.now(), currentHp: null, currentSp: null, currentMp: null,
        foeIndex: null, enemyHp: null, monsterInstance: null, attackRemainder: 0, currentEnemyKind: 'normal', bossId: null, bossTurn: 0, bossPhase: 1, bossBleedTurns: 0,
        combatStats: { damageDealt: 0, dpsDamageDealt: 0, damageTaken: 0, healing: 0, combatTimeMs: 0, kills: 0, goldEarned: 0, goldFees: 0, expGained: 0, lootItems: 0, potionsUsed: 0 }, currentCombatStats: { damageDealt: 0, damageTaken: 0, healing: 0, combatTimeMs: 0, kills: 0, goldEarned: 0, goldFees: 0, expGained: 0, lootItems: 0, potionsUsed: 0 }, combatEncounterSerial: 0, currentCombatTargetKey: null, bossClears: [], bossCooldowns: {}, mapsVisited: ['crandia1'], activeQuestId: null, questProgress: 0, completedQuests: 0, completedQuestIds: [], dailyQuestCompletions: {}, dailyQuestDay: '', craftedCount: 0, bossKills: 0, achievementsUnlocked: [], skillProgressByCharacter: Object.fromEntries(Object.keys(characters).map(characterId => [characterId, skillTreeSystem.createProgress(characterId)]))
      };
      const equipmentSystem=window.TalesWeaverEquipmentSystem.create({qualities:equipmentQualityRows,affixes:equipmentAffixRows,pools:equipmentAffixPoolRows,upgrades:upgradeRateRows,protection:upgradeProtectionRows,durability:durabilityRows});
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
        economyConfig, skillsById, questDefinitions, achievementDefinitions, skillTreeSystem,
        monsterDefinitions: monstersById, monsterAffixDefinitions,
        monsterAffixRuleDefinitions: Object.fromEntries(monsterAffixRuleRows.map(row => [String(row.rank_id).trim(), row]))
      });
      const stateStore = window.TalesWeaverGameState.createStore(loadState());
      let state=stateStore.getState(),equipmentInstanceSequence=0;
      state.classSkillCooldowns = state.classSkillCooldowns && typeof state.classSkillCooldowns === 'object' && !Array.isArray(state.classSkillCooldowns) ? state.classSkillCooldowns : {};
      state.classSkillTurn = safeInt(state.classSkillTurn, 0, 0, Number.MAX_SAFE_INTEGER);
      state.classGuardTurns = safeInt(state.classGuardTurns, 0, 0, 100);
      state.classGuardRate = Math.max(0, Math.min(.8, Number(state.classGuardRate) || 0));
      state.classShieldHp = Math.max(0, Math.min(1000000000, Number(state.classShieldHp) || 0));
      state.classShieldTurns = safeInt(state.classShieldTurns, 0, 0, 100);
      state.classEvadeChance = Math.max(0, Math.min(.75, Number(state.classEvadeChance) || 0));
      state.classEvadeTurns = safeInt(state.classEvadeTurns, 0, 0, 100);
      state.classCounterMultiplier = Math.max(0, Math.min(3, Number(state.classCounterMultiplier) || 0));
      state.classCounterTurns = safeInt(state.classCounterTurns, 0, 0, 100);
      state.classReflectRate = Math.max(0, Math.min(.75, Number(state.classReflectRate) || 0));
      state.classReflectTurns = safeInt(state.classReflectTurns, 0, 0, 100);
      state.classDefenseEncounter = safeInt(state.classDefenseEncounter, 0, 0, Number.MAX_SAFE_INTEGER);
      state.classChargeMultiplier = Math.max(1, Math.min(4, Number(state.classChargeMultiplier) || 1));
      state.classComboBonusHits = safeInt(state.classComboBonusHits, 0, 0, 9);
      const combatMetricKeys=['damageDealt','dpsDamageDealt','damageTaken','healing','combatTimeMs','kills','goldEarned','goldFees','expGained','lootItems','potionsUsed'];
      for(const bucket of ['combatStats','currentCombatStats']){
        if(!state[bucket]||typeof state[bucket]!=='object'||Array.isArray(state[bucket]))state[bucket]={};
        combatMetricKeys.forEach(key=>{state[bucket][key]=safeInt(state[bucket][key],0,0,Number.MAX_SAFE_INTEGER);});
      }
      function recordCombatMetric(key,amount){
        if(!combatMetricKeys.includes(key)||(currentFoe&&currentFoe.isBoss))return;
        const value=safeInt(Math.floor(Number(amount)||0),0,0,Number.MAX_SAFE_INTEGER);
        if(!value)return;
        const targetKey=String(state.combatEncounterSerial||0)+'|'+String(state.map||'')+'|'+String(currentFoe&&currentFoe.id||'');
        if(state.currentCombatTargetKey!==targetKey){resetCurrentCombatStats();state.currentCombatTargetKey=targetKey;}
        state.combatStats[key]=Math.min(Number.MAX_SAFE_INTEGER,state.combatStats[key]+value);
        state.currentCombatStats[key]=Math.min(Number.MAX_SAFE_INTEGER,state.currentCombatStats[key]+value);if(key==='damageDealt'){state.combatStats.dpsDamageDealt=Math.min(Number.MAX_SAFE_INTEGER,state.combatStats.dpsDamageDealt+value);state.currentCombatStats.dpsDamageDealt=Math.min(Number.MAX_SAFE_INTEGER,state.currentCombatStats.dpsDamageDealt+value);}
      }
      function resetCurrentCombatStats(){state.currentCombatStats=Object.fromEntries(combatMetricKeys.map(key=>[key,0]));}
      function recordCombatReward(values={}){Object.entries(values).forEach(([key,value])=>{if(combatMetricKeys.includes(key))recordCombatMetric(key,value);});}
      function getCombatStats(){return {current:{...state.currentCombatStats},total:{...state.combatStats}};}
      function newEquipmentInstanceId(){return 'gear-'+Date.now().toString(36)+'-'+(++equipmentInstanceSequence).toString(36)+'-'+Math.floor(Math.random()*0x7fffffff).toString(36);}
      function makeEquipmentInstance(itemId,legacy=false,dropLevel=state.level){const item=itemDefinitions[itemId];if(!item||!item.equipSlot)return null;const def={item_id:itemId,equipSlot:item.equipSlot,...item.stats};return legacy?equipmentSystem.createInstance(def,{instanceId:newEquipmentInstanceId(),quality:'common',affixes:[],durability:100,maxDurability:100}):equipmentSystem.generateInstance(def,{instanceId:newEquipmentInstanceId(),level:Math.max(item.requiredLevel,Math.min(200,Number(dropLevel)||state.level))});}
      if(!Array.isArray(state.equipmentInstances)){state.equipmentInstances=[];const oldSlots={...state.equipment};Object.entries(state.inventory||{}).forEach(([id,count])=>{if(!itemDefinitions[id]?.equipSlot)return;const quantity=safeInt(count,0,0,100000),reserved=Object.values(oldSlots).filter(Boolean).length,room=Math.max(0,5000-state.equipmentInstances.length-reserved),converted=Math.min(quantity,room);for(let i=0;i<converted;i++){const inst=makeEquipmentInstance(id,true);if(inst)state.equipmentInstances.push(inst);}if(converted>=quantity)delete state.inventory[id];else state.inventory[id]=quantity-converted;});state.equipment=emptyEquipment();equipmentSlots.forEach(([slot])=>{const id=oldSlots[slot];if(itemDefinitions[id]?.equipSlot===slot){const inst=makeEquipmentInstance(id,true);if(inst){state.equipmentInstances.push(inst);state.equipment[slot]=inst.instanceId;}}});}
      else{state.equipmentInstances=state.equipmentInstances.filter(inst=>equipmentSystem.validateInstance(inst,itemDefinitions));equipmentSlots.forEach(([slot])=>{const id=state.equipment[slot];if(id&&!state.equipmentInstances.some(inst=>inst.instanceId===id))state.equipment[slot]=null;});}
      const statusEffectEngine = window.TalesWeaverStatusEffectEngine.create();
      const characterSystem = window.TalesWeaverCharacterSystem.create({
        statusEffectEngine,
        state, characters, Progression, startFor, effectiveStat, equipmentBonuses,
        getCurrentHp: () => currentHp, setCurrentHp: value => { currentHp = value; },
        getCurrentSp: () => currentSp, setCurrentSp: value => { currentSp = value; },
        getCurrentMp: () => currentMp, setCurrentMp: value => { currentMp = value; },
        getCurrentFoe: () => currentFoe, getEnemyHp: () => enemyHp, setEnemyHp: value => { enemyHp = value; },
        monsterAffixEffect: (...args) => monsterRuntimeSystem.monsterAffixEffect(...args),
        monsterRuntimeFlag: (...args) => monsterRuntimeSystem.monsterRuntimeFlag(...args),
        setMonsterRuntimeFlag: (...args) => monsterRuntimeSystem.setMonsterRuntimeFlag(...args),
        foeMaxHp: (...args) => monsterRuntimeSystem.foeMaxHp(...args),
        handlePlayerDefeat: (...args) => monsterRuntimeSystem.handlePlayerDefeat(...args),
        getSuppressLog: () => suppressLog, pushLog
      });
      const maxHp = () => characterSystem.maxHp();
      const maxSp = () => characterSystem.maxSp();
      const maxMp = () => characterSystem.maxMp();
      const attackPower = () => characterSystem.attackPower();
      const magicAttackPower = (...args) => characterSystem.magicAttackPower(...args);
      const defense = () => characterSystem.defense();
      const magicDefense = () => characterSystem.magicDefense();
      const applyPlayerStatus = (...args) => characterSystem.applyPlayerStatus(...args);
      const removePlayerStatus = (...args) => characterSystem.removePlayerStatus(...args);
      const playerStatusMagnitude = (...args) => characterSystem.playerStatusMagnitude(...args);
      const advancePlayerStatusEffects = (...args) => characterSystem.advancePlayerStatusEffects(...args);
      let combatSystem = null;
      const combatClock = window.TalesWeaverCombatClock.create();
      combatClock.register('player-systems', 10, ms => characterSystem.advanceResources(ms));
      combatClock.register('monster-status', 20, ms => {
        if (combatSystem) combatSystem.advanceMonsterStatusEffects(ms);
      });
      const advanceCombatTime = ms => combatClock.tick(ms);
      const expNeeded = () => characterSystem.expNeeded();
      const attackInterval = () => characterSystem.attackInterval();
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
      let equipmentAffixTargetStatusSystem=null;
      const resetClassCombatEffects=()=>{
        state.classGuardTurns=0;state.classGuardRate=0;state.classShieldHp=0;state.classShieldTurns=0;
        state.classEvadeChance=0;state.classEvadeTurns=0;state.classCounterMultiplier=0;state.classCounterTurns=0;
        state.classReflectRate=0;state.classReflectTurns=0;state.classChargeMultiplier=1;state.classComboBonusHits=0;state.passiveNextSkillBonus=0;
        if(skillEffectSystem&&typeof skillEffectSystem.resetEncounter==='function')skillEffectSystem.resetEncounter();
      };
      const worldSystem = window.TalesWeaverWorldSystem.create({
        maps, state, safeInt, getCurrentFoe: () => currentFoe, setCurrentFoe: value => { if(equipmentAffixTargetStatusSystem){equipmentAffixTargetStatusSystem.clear(currentFoe);equipmentAffixTargetStatusSystem.clear(value);} state.combatEncounterSerial=safeInt(state.combatEncounterSerial,0,0,Number.MAX_SAFE_INTEGER-1)+1; resetClassCombatEffects(); state.classDefenseEncounter=state.combatEncounterSerial; currentFoe = value; },
        setCurrentMonsterInstance: value => { currentMonsterInstance = value; }, setEnemyHp: value => { enemyHp = value; },
        foeMaxHp: (...args) => monsterRuntimeSystem.foeMaxHp(...args),
        createMonsterInstance: (...args) => monsterRuntimeSystem.createInstance(...args),
        getAttackRemainder: () => attackRemainder, setAttackRemainder: value => { attackRemainder = value; },
        checkAchievements, pushLog, toast, save, render, setDropLine: value => { $('dropLine').textContent = value; }
      });
      const currentMap = (...args) => worldSystem.currentMap(...args);
      const pickFoe = (...args) => worldSystem.pickFoe(...args);
      const restoredFoe = Number.isInteger(state.foeIndex) ? currentMap().foes[state.foeIndex] : null;
      const restoredBoss = state.currentEnemyKind === 'boss' && currentMap().boss && currentMap().boss.id === state.bossId ? currentMap().boss : null;
      let currentFoe = restoredBoss || restoredFoe || pickFoe(currentMap());
      if (currentFoe.isBoss !== Boolean(restoredBoss)) currentFoe = { ...currentFoe, isBoss: Boolean(restoredBoss) };
      let currentMonsterInstance = null;
      const monsterRuntimeSystem = window.TalesWeaverMonsterRuntimeSystem.create({
        monstersById, monsterAffixDefinitions, monsterAffixEffectRows, monsterAffixRuleRows, monsterAffixGenerator,
        state, economyConfig, getCurrentMap: currentMap, getCurrentFoe: () => currentFoe,
        getCurrentMonsterInstance: () => currentMonsterInstance, setCurrentMonsterInstance: value => { currentMonsterInstance = value; },
        getEnemyHp: () => enemyHp, setEnemyHp: value => { enemyHp = value; },
        getCurrentHp: () => currentHp, setCurrentHp: value => { currentHp = value; }, maxHp,
        clearPlayerStatuses: () => { statusEffectEngine.clear('player'); state.playerStatusEffects = []; },
        getPlayerDefeatedThisAction: () => playerDefeatedThisAction,
        setPlayerDefeatedThisAction: value => { playerDefeatedThisAction = value; },
        getSuppressLog: () => suppressLog, setBattleStatus: value => { $('battleStatus').textContent = value; },
        pushLog, onRecoveryFee: () => { craftingNeedsRender = true; }
      });
      currentMonsterInstance = monsterRuntimeSystem.createInstance(currentFoe, state.monsterInstance);
      const createMonsterInstance = (...args) => monsterRuntimeSystem.createInstance(...args);
      const effectiveFoeStats = (...args) => monsterRuntimeSystem.effectiveFoeStats(...args);
      const monsterAffixEffect = (...args) => monsterRuntimeSystem.monsterAffixEffect(...args);
      const monsterRuntimeFlag = (...args) => monsterRuntimeSystem.monsterRuntimeFlag(...args);
      const setMonsterRuntimeFlag = (...args) => monsterRuntimeSystem.setMonsterRuntimeFlag(...args);
      const monsterEffectValue = (...args) => monsterRuntimeSystem.monsterEffectValue(...args);
      const monsterFlagValue = (...args) => monsterRuntimeSystem.monsterFlagValue(...args);
      const triggerMonsterThresholdEffects = (...args) => monsterRuntimeSystem.triggerMonsterThresholdEffects(...args);
      const applyMonsterDefenses = (...args) => monsterRuntimeSystem.applyMonsterDefenses(...args);
      const tryMonsterSplit = (...args) => monsterRuntimeSystem.tryMonsterSplit(...args);
      const handlePlayerDefeat = (...args) => monsterRuntimeSystem.handlePlayerDefeat(...args);
      const foeMaxHp = (...args) => monsterRuntimeSystem.foeMaxHp(...args);
      const monsterAffixDisplayData = (...args) => monsterRuntimeSystem.displayData(...args);
      const currentMonsterDropMultiplier = (...args) => monsterRuntimeSystem.dropMultiplier(...args);
      const currentMonsterRewardGold = (...args) => monsterRuntimeSystem.rewardGold(...args);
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
      const rewardSystem = window.TalesWeaverRewardSystem.create({
        state, Progression, economyConfig, skillsById, itemDefinitions, equipmentDropPools, isRecord, safeInt,
        getCurrentHp: () => currentHp, setCurrentHp: value => { currentHp = value; }, maxHp,
        getCurrentFoe: () => currentFoe, setCurrentFoe: value => { if(equipmentAffixTargetStatusSystem){equipmentAffixTargetStatusSystem.clear(currentFoe);equipmentAffixTargetStatusSystem.clear(value);} state.combatEncounterSerial=safeInt(state.combatEncounterSerial,0,0,Number.MAX_SAFE_INTEGER-1)+1; resetClassCombatEffects(); state.classDefenseEncounter=state.combatEncounterSerial; currentFoe = value; },
        getCurrentMonsterInstance: () => currentMonsterInstance, setCurrentMonsterInstance: value => { currentMonsterInstance = value; },
        getEnemyHp: () => enemyHp, setEnemyHp: value => { enemyHp = value; }, foeMaxHp, currentMap, pickFoe, createMonsterInstance,
        effectiveFoeStats, currentMonsterRewardGold, currentMonsterDropMultiplier, recordCombatReward,
        triggerEquipmentAffixes: (event,context) => equipmentAffixEffectSystem.trigger(event,context),
        addEquipmentInstance: (itemId, dropLevel) => { const inst = makeEquipmentInstance(itemId, false, dropLevel); if (!inst) return false; state.equipmentInstances.push(inst); return true; },
        addInventoryStack: (itemId, quantity) => { const item = itemDefinitions[itemId],owned = safeInt(state.inventory[itemId],0,0,1000000),max = Number.isInteger(item.maxStack)?item.maxStack:1000000;if(owned+quantity>max)return false;state.inventory[itemId]=owned+quantity;return true; },
        onInventoryChange: () => { inventoryNeedsRender = true; craftingNeedsRender = true; equipmentNeedsRender = true; },
        onProgressChange: () => { craftingNeedsRender = true; },
        grantClassMasteryExp: amount => {
          const current = state.skillProgressByCharacter && state.skillProgressByCharacter[state.character];
          const classId = current && current.activeClassId;
          if (!classId) return 0;
          const result = skillTreeSystem.applyMasteryExperience(current, classId, amount, state.level);
          if (!result.ok) return 0;
          state.skillProgressByCharacter[state.character] = result.progress;
          if (result.levelsGained > 0) {
            pushLog('職業「' + skillTreeSystem.classes[classId].name + '」熟練度提升至 Lv.' +
              result.masteryLevel + '，取得 ' + result.levelsGained + ' 點技能點。');
          }
          if (typeof uiController !== 'undefined') uiController.renderSkillTree();
          return result.levelsGained;
        },
        grantCharacterTalentPoints: characterLevel => {
          const current = state.skillProgressByCharacter && state.skillProgressByCharacter[state.character];
          if (!current) return 0;
          const result = skillTreeSystem.grantTalentPoints(current, characterLevel);
          if (!result.ok || result.pointsGranted <= 0) return 0;
          state.skillProgressByCharacter[state.character] = result.progress;
          pushLog('角色天賦成長：Lv.' + characterLevel + '，取得 ' + result.pointsGranted + ' 點天賦點數。');
          if (typeof uiController !== 'undefined') uiController.renderSkillTree();
          return result.pointsGranted;
        },
        pushLog, toast, getSuppressLog: () => suppressLog, setDropLine: value => { $('dropLine').textContent = value; },
        trackQuestKill: foe => questSystem.trackKill(foe), checkAchievements: () => achievementSystem.check()
      });
      const expMultiplierFor = (...args) => rewardSystem.expMultiplierFor(...args);
      const expPenaltyLabel = (...args) => rewardSystem.expPenaltyLabel(...args);
      const gainExp = (...args) => rewardSystem.gainExp(...args);
      const addInventoryItem = (...args) => rewardSystem.addInventoryItem(...args);
      const awardMonsterDrops = (...args) => rewardSystem.awardMonsterDrops(...args);
      const rollEquipmentDrop = (...args) => rewardSystem.rollEquipmentDrop(...args);
      const defeatBoss = (...args) => rewardSystem.defeatBoss(...args);
      const defeatEnemy = (...args) => rewardSystem.defeatEnemy(...args);
      const equipmentController = window.TalesWeaverEquipmentController.create({
        state, equipmentSlots, getEquipmentInstance, getEquipmentDefinition, equipmentSystem, equipmentUpgradeCosts, equipmentRepairConfig, safeInt,
        maxHp, maxSp, maxMp, getCurrentHp: () => currentHp, setCurrentHp: value => { currentHp = value; },
        getCurrentSp: () => currentSp, setCurrentSp: value => { currentSp = value; },
        getCurrentMp: () => currentMp, setCurrentMp: value => { currentMp = value; },
        toast, save, render, onChange: () => { inventoryNeedsRender = true; equipmentNeedsRender = true; shopNeedsRender = true; }
      });
      const preserveResources = (...args) => equipmentController.preserveResources(...args);
      const equipItem = (...args) => equipmentController.equipItem(...args);
      const unequipItem = (...args) => equipmentController.unequipItem(...args);
      const upgradeEquipment = (...args) => equipmentController.upgradeEquipment(...args);
      const repairEquipment = (...args) => equipmentController.repairEquipment(...args);
      function getStatResetQuote(){
        const level=Math.max(1,safeInt(state.level,1,1,200));
        const availableMaps=maps.filter(map=>map.requirement<=level).sort((a,b)=>a.requirement-b.requirement);
        const sourceMap=availableMaps[availableMaps.length-1];
        const candidates=[];
        if(sourceMap)sourceMap.foes.forEach(foe=>(foe.dropItemIds||[]).forEach((itemId,index)=>{
          const item=itemDefinitions[itemId],rate=Number((foe.dropRates||[])[index])||0;
          if(item&&item.sellable&&item.materialType&& !candidates.some(entry=>entry.id===itemId)){
            candidates.push({id:itemId,rate});
          }
        }));
        candidates.sort((a,b)=>b.rate-a.rate);
        const materials={};
        if(candidates[0])materials[candidates[0].id]=10;
        if(candidates[1])materials[candidates[1].id]=5;
        return {gold:100000+Math.max(0,level-1)*1000,materials};
      }
      function getStatResetPreview(){
        const baseStats=statsFromStart(startFor(state.character,state.startingType)),currentStats={...state.stats};
        const allocations=Object.fromEntries(Object.keys(baseStats).map(key=>[key,Math.max(0,safeInt(currentStats[key],baseStats[key],0,9999)-baseStats[key])]));
        return {baseStats,currentStats,allocations,totalAllocated:Object.values(allocations).reduce((sum,value)=>sum+value,0),freePoints:safeInt(state.statPoints,0,0,1000000)};
      }
      function resetAttributes(){
        const preview=getStatResetPreview(),quote=getStatResetQuote();
        if(preview.totalAllocated<=0){toast('目前沒有已分配的屬性點可重置。');return false;}
        if(state.gold<quote.gold||Object.entries(quote.materials).some(([id,count])=>safeInt(state.inventory[id],0,0,1000000)<count)){toast('金幣或重置材料不足。');return false;}
        const hpRatio=currentHp/Math.max(1,maxHp()),spRatio=currentSp/Math.max(1,maxSp()),mpRatio=currentMp/Math.max(1,maxMp());
        state.gold-=quote.gold;Object.entries(quote.materials).forEach(([id,count])=>{state.inventory[id]-=count;if(state.inventory[id]<=0)delete state.inventory[id];});
        state.stats={...preview.baseStats};state.statPoints=Math.min(1000000,safeInt(state.statPoints,0,0,1000000)+preview.totalAllocated);
        currentHp=Math.max(0,Math.min(maxHp(),maxHp()*hpRatio));currentSp=Math.max(0,Math.min(maxSp(),maxSp()*spRatio));currentMp=Math.max(0,Math.min(maxMp(),maxMp()*mpRatio));
        shopNeedsRender=inventoryNeedsRender=true;pushLog('完成素質重置，返還 '+preview.totalAllocated+' 點屬性點。');toast('素質重置完成，已返還 '+preview.totalAllocated+' 點屬性點。');save();render();return true;
      }
      const shopController = window.TalesWeaverShopController.create({
        state, itemDefinitions, shopSystem, safeInt, toast, pushLog, save, render, document,
        getEquipmentDefinition, equipmentQualityName, equipmentAffixDefinitions, formatEquipmentStats, equipmentInstanceStats,
        getStatResetQuote,getStatResetPreview,resetAttributes,confirm:message=>window.confirm(message),
        shopNpcRoot: $('shopNpcList'), shopCatalogRoot: $('shopCatalog'), getCurrentTownId: () => currentMap().townId,
        getSelectedNpcId: () => selectedNpcId, setSelectedNpcId: value => { selectedNpcId = value; },
        upgradeEquipment, repairEquipment, addInventoryItem,
        onSale: () => { inventoryNeedsRender = craftingNeedsRender = shopNeedsRender = true; },
        onNpcChange: () => { shopNeedsRender = true; render(); },
        onGearChange: () => { shopNeedsRender = inventoryNeedsRender = equipmentNeedsRender = true; save(); render(); },
        onPurchase: () => { inventoryNeedsRender = craftingNeedsRender = shopNeedsRender = true; }
      });
      shopController.bindEvents();
      const questSystem = window.TalesWeaverQuestSystem.create({
        state, definitions: questDefinitions, safeInt, toast, pushLog, save, render,
        addInventoryItem, itemDefinitions, gainExp, checkAchievements,
        onChange: () => { questNeedsRender = true; craftingNeedsRender = true; }
      });
      const achievementSystem = window.TalesWeaverAchievementSystem.create({
        state, definitions: achievementDefinitions, itemDefinitions, addInventoryItem, pushLog, toast,
        onUnlock: () => { achievementNeedsRender = true; craftingNeedsRender = true; }
      });
      let achievementNeedsRender = true;
      let toastTimer;
      let suppressLog = true;
      let lastResourceFallbackMessage = '';
      let playerDefeatedThisAction = false;

      function loadState() {
        try {
          const raw = saveManager.readPrimary();
          if (!raw) return saveNormalizer.cloneDefaults();
          const saved = JSON.parse(raw);
          const normalized = saveNormalizer.normalize(saved);
          // 戰鬥統計只屬於本次頁面工作階段，不從角色存檔還原。
          normalized.combatStats = { ...defaults.combatStats };
          normalized.currentCombatStats = { ...defaults.currentCombatStats };
          normalized.combatEncounterSerial = 0;
          normalized.currentCombatTargetKey = null;
          // 舊版存檔代表角色已經完成初始選擇；升級時不允許重新選角或改型態。
          if (typeof saved.characterSelectionLocked !== 'boolean') normalized.characterSelectionLocked = true;
          return normalized;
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
        if (state.characterSelectionLocked) return false;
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
        return true;
      }
      function getEquipmentInstance(id){return state.equipmentInstances.find(x=>x.instanceId===id)||null;}
      function getEquipmentDefinition(inst){return inst?itemDefinitions[inst.equipmentId]||null:null;}
      function equipmentInstanceStats(inst){const item=getEquipmentDefinition(inst);return item?equipmentSystem.calculateStats({...item.stats},inst):{};}
      const equipmentAffixEffectSystem=window.TalesWeaverEquipmentAffixEffectSystem.create({getEquippedAffixes:()=>equipmentSlots.flatMap(([slot])=>{const inst=getEquipmentInstance(state.equipment[slot]);return inst&&inst.durability>0?inst.affixes.map(id=>equipmentAffixDefinitions[id]).filter(Boolean):[];}),getCurrentHp:()=>currentHp,setCurrentHp:value=>{const before=currentHp;currentHp=value;if(value>before)recordCombatMetric('healing',Math.min(Math.max(0,maxHp()-before),value-before));},maxHp,getCurrentMp:()=>currentMp,setCurrentMp:value=>{currentMp=value;},maxMp,getCurrentSp:()=>currentSp,setCurrentSp:value=>{currentSp=value;},maxSp,pushLog});
      function equipmentBonuses(){const bonuses={stab:0,hack:0,dex:0,agi:0,int:0,mr:0,def:0,hp:0,mp:0,sp:0,atk:0,matk:0,mdef:0,critPct:0,evasionPct:0,accuracyPct:0,attackSpeedPct:0,damageReductionPct:0};equipmentSlots.forEach(([slot])=>{const inst=getEquipmentInstance(state.equipment[slot]);if(!inst||inst.durability<=0)return;Object.entries(equipmentInstanceStats(inst)).forEach(([key,value])=>{if(Object.prototype.hasOwnProperty.call(bonuses,key)&&Number.isFinite(value))bonuses[key]+=value;});});const progress=state.skillProgressByCharacter&&state.skillProgressByCharacter[state.character];Object.entries(skillEffectSystem.getBonuses(progress)).forEach(([key,value])=>{if(Object.prototype.hasOwnProperty.call(bonuses,key)&&Number.isFinite(value))bonuses[key]+=value;});return bonuses;}
      function effectiveStat(key) {
        const bonus = equipmentBonuses()[key] || 0;
        const base = statsFromStart(startFor(state.character, state.startingType))[key] || 0;
        const invested = Math.max(0, (state.stats[key] || 0) - base);
        return base + Progression.effectiveAttributePoints(invested) + bonus;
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
      function showScreen(name) { uiController.showScreen(name); }
      function renderCharacterChoices() {
        pendingType = uiController.renderCharacterChoices(pendingCharacter, pendingType, id => {
          if (state.characterSelectionLocked) return;
          pendingCharacter = id;
          pendingType = id === state.character ? state.startingType : 0;
          renderCharacterChoices();
        });
      }
      function renderStartingPreview() { pendingType = uiController.renderStartingPreview(pendingCharacter, pendingType); }
      function formatEquipmentStats(stats) {
        const labels = { stab: 'STAB', hack: 'HACK', dex: 'DEX', agi: 'AGI', int: 'INT', mr: 'MR', def: 'DEF', hp: 'HP', mp: 'MP', sp: 'SP', atk: 'ATK', matk: 'MATK', mdef: 'MDEF', critPct: '暴擊', evasionPct: '閃避', accuracyPct: '命中', attackSpeedPct: '攻速', damageReductionPct: '減傷' };
        return Object.entries(stats || {}).filter(([, value]) => Number.isFinite(value) && value !== 0)
          .map(([key, value]) => labels[key] + ' +' + (['critPct','evasionPct','accuracyPct','attackSpeedPct','damageReductionPct'].includes(key) ? (Math.round(value * 10000) / 100) + '%' : value)).join('／');
      }
      function trackQuestKill(foe) { questSystem.trackKill(foe); }
      function checkAchievements() { achievementSystem.check(); }
      function strike(multiplier, isMagic, intScaling = 4) { return combatSystem.strike(multiplier, isMagic, intScaling); }
      function performSelectedSkill(showFeedback) { return combatSystem.performSelectedSkill(showFeedback); }
      equipmentAffixTargetStatusSystem=window.TalesWeaverEquipmentAffixTargetStatusSystem.create(statusEffectEngine);
      combatSystem = window.TalesWeaverCombatSystem.create({
        isOfflineBoss: () => Boolean(currentFoe && currentFoe.isBoss),
        offlineBossTick: (ms) => {
          // 離線首領戰視為暫停：只恢復資源，不推進任何戰鬥狀態時鐘。
          const seconds = ms / 1000;
          currentSp = Math.min(maxSp(), currentSp + (3 + effectiveStat('mr') * .2) * seconds);
          currentMp = Math.min(maxMp(), currentMp + (1 + effectiveStat('mr') * .1) * seconds);
        },
        isAutoBattle: () => state.autoBattle, advanceCombatTime, attackInterval,
        getAttackRemainder: () => attackRemainder, setAttackRemainder: value => { attackRemainder = value; },
        performAction: () => performSelectedSkill(false), beforeRetaliation: autoUsePotions,
        getSuppressLog: () => suppressLog, setSuppressLog: value => { suppressLog = value; }, log: pushLog,
        state, skillsById, skillEffectSystem, recordCombatTime: amount => { if(currentFoe && !currentFoe.isBoss) recordCombatMetric('combatTimeMs',amount); },
        getClassSkill: () => classSkillSystem.select(state.skillProgressByCharacter && state.skillProgressByCharacter[state.character], state.classSkillCooldowns, state.classSkillTurn),
         getClassSkillChain: sourceSkill => classSkillSystem.selectChain(state.skillProgressByCharacter && state.skillProgressByCharacter[state.character], sourceSkill && sourceSkill.id, state.classSkillCooldowns, state.classSkillTurn),
        recordClassSkillUse: skill => { state.classSkillCooldowns = classSkillSystem.commit(skill, state.classSkillCooldowns, state.classSkillTurn); state.classSkillTurn += 1; },
         recordClassSkillChainUse: skill => { state.classSkillCooldowns = classSkillSystem.commit(skill, state.classSkillCooldowns, Math.max(0, state.classSkillTurn - 1)); },
        advanceClassSkillTurn: () => { state.classSkillTurn += 1; },
        getCurrentFoe: () => currentFoe,
        CombatRules, effectiveFoeStats, effectiveStat, equipmentBonuses, magicAttackPower, attackPower,
        getEnemyHp: () => enemyHp, setEnemyHp: value => { enemyHp = value; },
        getCurrentHp: () => currentHp, setCurrentHp: value => { currentHp = value; }, recordCombatMetric,
        monsterAffixEffect, triggerMonsterThresholdEffects, applyMonsterDefenses, foeMaxHp,
        tryMonsterSplit, currentMonsterRewardGold, defeatEnemy, handlePlayerDefeat,
        defense, magicDefense, maxHp, maxSp, maxMp, monsterFlagValue, applyPlayerStatus, removePlayerStatus, safeInt,
        runEnemyRetaliate: target => combatSystem.enemyRetaliates(target),
        getPlayerDefeatedThisAction: () => playerDefeatedThisAction,
        setPlayerDefeatedThisAction: value => { playerDefeatedThisAction = value; },
        getCurrentMonsterInstance: () => currentMonsterInstance,
        monsterRuntimeFlag, monsterEffectValue, setMonsterRuntimeFlag,
        runEnemyBonusAttacks: target => combatSystem.enemyBonusAttacks(target),
        strike, playerStatusMagnitude, hasPlayerStatus: characterSystem.hasPlayerStatus, pushLog, toast,
        getLastResourceFallbackMessage: () => lastResourceFallbackMessage,
        setLastResourceFallbackMessage: value => { lastResourceFallbackMessage = value; },
        getCurrentSp: () => currentSp, setCurrentSp: value => { currentSp = value; },
        getCurrentMp: () => currentMp, setCurrentMp: value => { currentMp = value; },
        setBattleStatus: message => { $('battleStatus').textContent = message; },
        triggerEquipmentAffixes: (event,context) => equipmentAffixEffectSystem.trigger(event,context),
        equipmentAffixTargetStatusSystem
      });
      function simulate(ms, options = {}) { return combatSystem.simulate(ms, options); }
      const challengeBoss = mapId => worldSystem.challengeBoss(mapId);
      const craftingSystem = window.TalesWeaverCraftingSystem.create({
        state, recipes: craftingRecipes, itemDefinitions, safeInt, addInventoryItem, checkAchievements, toast, pushLog, save, render,
        triggerEquipmentAffixes: (event,context) => equipmentAffixEffectSystem.trigger(event,context),
        onChange: () => { inventoryNeedsRender = true; craftingNeedsRender = true; }
      });
      const craftItem = recipeId => craftingSystem.craftItem(recipeId);
      function taiwanDayKey(timestamp) { return questSystem.taiwanDayKey(timestamp); }
      function refreshDailyQuestDay() { questSystem.refreshDailyQuestDay(); }
      function dailyQuestCount(id) { return questSystem.dailyQuestCount(id); }
      function acceptQuest(id) { questSystem.acceptQuest(id); }
      function renderShop() { shopController.renderShop(); }
      function renderCrafting() { uiController.renderCrafting(); }
      function renderQuests() { uiController.renderQuests(); }
      function renderAchievements() { uiController.renderAchievements(); }
      function renderMaps() { uiController.renderMaps(); }
      function updateMapListState() { uiController.updateMapListState(); }
      function updateBossButton() { uiController.updateBossButton(); }
      function potionCount(id){return id==='health_potion'?safeInt(state.potions,0,0,1000000):safeInt(state.inventory[id],0,0,1000000);}
      function consumePotion(type,automatic=false){
        const current=type==='HP'?currentHp:type==='MP'?currentMp:currentSp,maximum=type==='HP'?maxHp():type==='MP'?maxMp():maxSp();
        if(maximum<=0||current>=maximum)return false;
        const options=Object.entries(itemDefinitions).filter(([id,item])=>item.potionType===type&&potionCount(id)>0).sort((a,b)=>Number(a[1].restorePercent)-Number(b[1].restorePercent));
        if(type==='HP'&&state.potions>0&&!options.some(x=>x[0]==='health_potion'))options.unshift(['health_potion',itemDefinitions.health_potion]);
        const chosen=options[0];if(!chosen)return false;
        const [id,item]=chosen,amount=Math.min(maximum-current,Math.max(1,Math.round(maximum*Number(item.restorePercent||item.healPercent||0)/100)));
        if(type==='HP')currentHp+=amount;else if(type==='MP')currentMp+=amount;else currentSp+=amount;
        if(id==='health_potion')state.potions--;else{state.inventory[id]=potionCount(id)-1;if(!state.inventory[id])delete state.inventory[id];}
        recordCombatMetric('potionsUsed',1);if(type==='HP')recordCombatMetric('healing',amount);
        if(!automatic||!suppressLog)pushLog((automatic?'自動使用':'使用')+item.name+'，恢復 '+Math.floor(amount)+' '+type+'。');
        inventoryNeedsRender=true;return true;
      }
      function autoUsePotions(){
        if(playerDefeatedThisAction)return;
        const cfg=state.potionSettings||{};
        [['HP','hp',currentHp,maxHp()],['MP','mp',currentMp,maxMp()],['SP','sp',currentSp,maxSp()]].forEach(([type,key,current,maximum])=>{
          const setting=cfg[key];if(setting&&setting.enabled&&maximum>0&&current/maximum*100<=setting.threshold)consumePotion(type,true);
        });
      }
      const uiController = window.TalesWeaverUIController.create({
        document, $: id => $(id), skillSelectElement: $('skillSelect'), skillsById, characters,
        classSkillPanel: $('classSkillPanel'), skillTreeSystem, skillEffectSystem, classSkillSystem,
        equipmentRoot: $('equipmentList'), inventoryRoot: $('inventoryList'),
        craftingRoot: $('craftingList'), questRoot: $('questList'), questTabs: $('questTabs'),
        achievementRoot: $('achievementList'), achievementTabs: $('achievementTabs'),
        mapRoot: $('mapList'), bossButton: $('bossButton'),
        state, equipmentSlots, getEquipmentInstance, getEquipmentDefinition, equipmentQualityName,
        equipmentAffixDefinitions, formatEquipmentStats, equipmentInstanceStats, itemDefinitions,
        getCurrentHp: () => currentHp, setCurrentHp: value => { currentHp = value; }, maxHp,
        safeInt, equipItem, unequipItem, save, render, toast, pushLog, addInventoryItem,
        setInventoryNeedsRender: value => { inventoryNeedsRender = value; },
        craftingRecipes, questDefinitions, achievementDefinitions, maps, currentMap,
        changeMapHandler: id => {state.inTown=false;state.autoBattle=true;shopNeedsRender=true;const result=worldSystem.changeMap(id);renderShop();save();return result;}, craftItem, acceptQuest,
        refreshDailyQuestDay, dailyQuestCount, level: () => state.level,
        startFor, maxSp, maxMp, expNeeded, equipmentBonuses, effectiveStat, magicDefense, attackPower, defense,
        getCurrentSp: () => currentSp, getCurrentMp: () => currentMp, setCurrentSp: value => {currentSp=value;}, setCurrentMp: value => {currentMp=value;},
        getCurrentFoe: () => currentFoe, getEnemyHp: () => enemyHp, foeMaxHp, monsterAffixDisplayData, monsterRuntimeFlag, getEnemyStatusEffects: () => equipmentAffixTargetStatusSystem.getActive(currentFoe), getCombatStats, recordCombatMetric,
        expPenaltyLabel,
        selectClass: classId => {
          const current = state.skillProgressByCharacter[state.character];
          if (current && current.activeClassId) { toast('職業已選定，無法更改。'); return; }
          const result = skillTreeSystem.setActiveClass(current, classId);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          state.classSkillCooldowns = {};
          pushLog('已選定職業：' + skillTreeSystem.classes[classId].name + '。此選擇無法更改。');
          save(); render(); uiController.renderSkillTree();
        },
        investClassNode: nodeId => {
          const current = state.skillProgressByCharacter[state.character], classId = current.activeClassId;
          if (!classId) return;
          const result = skillTreeSystem.investNode(current, classId, nodeId);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          pushLog('技能節點「' + skillTreeSystem.nodes[nodeId].name + '」提升至 Rank ' + result.rank + '。');
          save(); render(); uiController.renderSkillTree();
        },
        resetClassTree: () => {
          const current = state.skillProgressByCharacter[state.character], classId = current.activeClassId;
          if (!classId) return;
          if (!window.confirm('確定重置「' + skillTreeSystem.classes[classId].name + '」技能樹？已投入技能點會全數返還。')) return;
          const result = skillTreeSystem.resetClassTree(current, classId);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          pushLog('已重置職業技能樹，返還 ' + result.refunded + ' 點技能點。');
          save(); render(); uiController.renderSkillTree();
        },
        investCharacterTalent: talentId => {
          const current = state.skillProgressByCharacter[state.character];
          const result = skillTreeSystem.investTalent(current, state.level, talentId);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          pushLog('角色天賦「' + skillTreeSystem.talents[talentId].name + '」提升至 Rank ' + result.rank + '。');
          save(); render(); uiController.renderSkillTree();
        },
        resetCharacterTalentTree: () => {
          const current = state.skillProgressByCharacter[state.character];
          if (!current || !current.characterTalentProgress || !Object.keys(current.characterTalentProgress.nodeRanks||{}).length) return;
          if (!window.confirm('確定重置「' + characters[state.character].name + '」的角色專屬天賦？已投入天賦點會全數返還。')) return;
          const result = skillTreeSystem.resetTalentTree(current);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          pushLog('已重置角色專屬天賦，返還 ' + result.refunded + ' 點天賦點。');
          save(); render(); uiController.renderSkillTree();
        },
        restoreClassProgress: () => {
          const current = state.skillProgressByCharacter[state.character];
          const result = skillTreeSystem.restoreRecovery(current, state.character, state.level);
          if (!result.ok) { toast(result.reason); return; }
          const classId = result.progress.activeClassId;
          const className = classId && skillTreeSystem.classes[classId] ? skillTreeSystem.classes[classId].name : '未選擇職業';
          const mastery = classId ? result.progress.classProgress[classId].masteryLevel : 1;
          if (!window.confirm('已通過完整資料驗證。確定還原「' + className + '」職業進度（熟練度 Lv.' + mastery + '）？目前安全進度將由這份原始進度取代。')) return;
          state.skillProgressByCharacter[state.character] = result.progress;
          state.classSkillCooldowns = {};
          if (result.partial) {
            const skipped = result.skippedSections.join('、');
            toast('已復原可用資料；以下資料仍異常，尚未還原：' + skipped);
            pushLog('部分還原職業進度：' + className + '。未還原：' + skipped + '。');
          } else {
            toast('職業進度已完整還原：' + className + '。');
            pushLog('已完整還原職業進度：' + className + '。');
          }
          save(); render(); uiController.renderSkillTree();
        },
        discardClassRecovery: () => {
          const current = state.skillProgressByCharacter[state.character];
          if (!current || !current.recovery) return;
          if (!window.confirm('確定永久放棄這份異常職業存檔的復原資料？此操作無法復原。')) return;
          const result = skillTreeSystem.discardRecovery(current);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          pushLog('已放棄異常職業存檔的復原資料。');
          save(); render(); uiController.renderSkillTree();
        },
        toggleBuildSkill: skillId => {
          const current = state.skillProgressByCharacter[state.character], classId = current.activeClassId;
          if (!classId) return;
          const data = current.classProgress[classId], build = data.builds.find(item => item.buildId === data.activeBuildId);
          const skill = classSkillSystem.getSkill(skillId);
          if (!build || !skill || skill.classId !== classId || !(Number(data.nodeRanks[skill.nodeId]) > 0)) return;
          build.activeSkillsConfigured = true;
          const index = build.activeSkills.indexOf(skillId);
          if (index >= 0) build.activeSkills.splice(index, 1); else build.activeSkills.push(skillId);
          save(); render(); uiController.renderSkillTree();
        },
        switchBuild: buildId => {
          const current = state.skillProgressByCharacter[state.character], classId = current && current.activeClassId;
          if (!classId) return;
          const result = skillTreeSystem.setActiveBuild(current, classId, buildId);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          state.classSkillCooldowns = {};
          pushLog('已切換至職業配置：' + (result.progress.classProgress[classId].builds.find(item => item.buildId === buildId)?.name || buildId) + '。');
          save(); render(); uiController.renderSkillTree();
        },
        toggleBuildPassive: nodeId => {
          const current = state.skillProgressByCharacter[state.character], classId = current && current.activeClassId;
          if (!classId) return;
          const result = skillTreeSystem.toggleBuildPassive(current, classId, nodeId);
          if (!result.ok) { toast(result.reason); return; }
          state.skillProgressByCharacter[state.character] = result.progress;
          const node = skillTreeSystem.nodes[nodeId];
          const passiveName=node?node.name:nodeId;
          pushLog((result.enabled ? '啟用' : '停用') + '被動技能：' + passiveName + '。');
          toast((result.enabled ? '已啟動：' : '已停用：') + passiveName);
          save(); render(); uiController.renderSkillTree();
        },
        moveBuildSkill: (skillId, direction) => {
          const current = state.skillProgressByCharacter[state.character], classId = current.activeClassId;
          if (!classId) return;
          const data = current.classProgress[classId], build = data.builds.find(item => item.buildId === data.activeBuildId);
          if (!build) return;
          const index = build.activeSkills.indexOf(skillId), next = index + (direction === 'up' ? -1 : 1);
          if (index < 0 || next < 0 || next >= build.activeSkills.length) return;
          [build.activeSkills[index], build.activeSkills[next]] = [build.activeSkills[next], build.activeSkills[index]];
          save(); render(); uiController.renderSkillTree();
        },
        updateBossButtonText: (boss, inBossFight) => {
          const cooldownUntil = boss ? safeInt(state.bossCooldowns && state.bossCooldowns[boss.id], 0, 0, Number.MAX_SAFE_INTEGER) : 0;
          const cooling = cooldownUntil > Date.now();
          bossButton.disabled = !boss || state.level < currentMap().requirement || cooling || inBossFight;
          bossButton.textContent = !boss ? '此區域沒有首領' : (cooling ? '首領冷卻中｜' + Math.ceil((cooldownUntil - Date.now()) / 3600000) + ' 小時' : (inBossFight ? '首領戰進行中' : '挑戰首領｜' + boss.name + ' Lv.' + boss.level));
        }
      });
      uiController.bindEvents();
      $('bossButton').addEventListener('click', () => {
        if (state.inTown) { toast('城鎮內無法挑戰首領，請先離開城鎮。'); return; }
        worldSystem.challengeBoss(currentMap().id);
      });
      $('townTravelButton').addEventListener('click',()=>{state.inTown=!state.inTown;state.autoBattle=!state.inTown;attackRemainder=0;shopNeedsRender=true;pushLog(state.inTown?'抵達「'+currentMap().townName+'」，進入安全城鎮。':'離開「'+currentMap().townName+'」，重新踏上冒險。');save();render();});
      [['hp','autoHpPotionEnabled','autoHpPotionThreshold'],['mp','autoMpPotionEnabled','autoMpPotionThreshold'],['sp','autoSpPotionEnabled','autoSpPotionThreshold']].forEach(([key,toggleId,thresholdId])=>{
        const toggle=$(toggleId),threshold=$(thresholdId),cfg=state.potionSettings[key];
        toggle.checked=cfg.enabled;threshold.value=String(cfg.threshold);
        toggle.addEventListener('change',()=>{cfg.enabled=toggle.checked;save();});
        threshold.addEventListener('change',()=>{cfg.threshold=safeInt(threshold.value,30,1,99);threshold.value=String(cfg.threshold);save();});
      });
      function renderEquipment() { uiController.renderEquipment(); }
      function renderInventory() { uiController.renderInventory(); }
      function render() {
        uiController.renderGame();
        if (craftingNeedsRender) { renderCrafting(); craftingNeedsRender = false; }
        if (shopNeedsRender) { renderShop(); shopNeedsRender = false; }
        if (questNeedsRender) { renderQuests(); questNeedsRender = false; }
        if (achievementNeedsRender) { renderAchievements(); achievementNeedsRender = false; }
        if (inventoryNeedsRender) { renderInventory(); inventoryNeedsRender = false; }
        if (equipmentNeedsRender) { renderEquipment(); equipmentNeedsRender = false; }
      }
      function attackNow() {
        if(state.inTown){toast('城鎮內無法戰鬥，請先離開城鎮。');return;}
        performSelectedSkill(true);
        save(); render();
      }

      $('skillSelect').replaceChildren();
      const skillMode = document.createElement('option');
      skillMode.value = 'class_auto';
      skillMode.textContent = '職業技能自動施放（依技能樹投資與冷卻輪替）';
      $('skillSelect').append(skillMode);
      $('skillSelect').value = 'class_auto';
      uiController.bindGameEvents({
        enterCharacterSelection: () => {
          if (state.characterSelectionLocked) {
            gameStarted = true; lastTick = Date.now(); showScreen('game'); render(); return;
          }
          pendingCharacter = state.character; pendingType = state.startingType; renderCharacterChoices(); showScreen('characters');
        },
        backToStart: () => { if (state.characterSelectionLocked) showScreen('game'); else showScreen('start'); },
        startingTypeChange: value => { if (state.characterSelectionLocked) return; pendingType = value; renderStartingPreview(); },
        confirmCharacter: () => {
          if (state.characterSelectionLocked) { showScreen('game'); return; }
          if (!applyBuild(pendingCharacter, pendingType)) return;
          state.characterSelectionLocked = true; attackRemainder = 0; gameStarted = true; lastTick = Date.now();
          pushLog('你選擇了 ' + characters[state.character].name + '的' + startFor(state.character, state.startingType).weapon + '・' + startFor(state.character, state.startingType).type + '，旅程開始。');
          render(); uiController.renderSkillTree(); save(); showScreen('game');
        },
        exportSave: () => {
          save(); const payload = saveManager.readPrimary();
          if (!payload) { toast('目前沒有可匯出的存檔。'); return; }
          const blob = new Blob([payload], { type: 'application/json' }),url = URL.createObjectURL(blob),link = document.createElement('a');
          link.href = url; link.download = 'talesweaver-save-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url); toast('存檔已匯出。');
        },
        importSave: event => {
          const file = event.target.files && event.target.files[0]; if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const imported = JSON.parse(String(reader.result || '')),validation = validateImport(imported, { maxVersion: SAVE_VERSION });
              if (validation !== true || !characters[imported.character]) throw new Error(validation === true ? '存檔角色 ID 不存在。' : validation);
              const normalized = saveNormalizer.normalize(imported);
              if (typeof imported.characterSelectionLocked !== 'boolean') normalized.characterSelectionLocked = true;
              normalized.saveVersion = SAVE_VERSION;
              saveManager.write(JSON.stringify(normalized)); toast('存檔匯入成功，正在重新載入。'); location.reload();
            } catch (error) { toast('匯入失敗：' + (error && error.message ? error.message : '存檔格式錯誤')); }
            finally { event.target.value = ''; }
          };
          reader.onerror = () => toast('無法讀取存檔檔案。'); reader.readAsText(file);
        },
        toggleBattle: () => { if(state.inTown){toast('目前位於安全城鎮，請先離開城鎮再開始冒險。');return;} state.autoBattle = !state.autoBattle; attackRemainder = 0; pushLog(state.autoBattle ? '你繼續踏上旅途。' : '你在安全處稍作休息。'); save(); render(); },
        manualAttack: attackNow,
        skillChange: () => { state.skill = 'class_auto'; attackRemainder = 0; pushLog('已切換為職業技能自動施放。'); save(); render(); },
        allocateStat: stat => {
          if (!state.statPoints) return;
          state.stats[stat] += 1; state.statPoints -= 1;
          if (stat === 'def') currentHp = Math.min(maxHp(), currentHp + 4);
          pushLog('將 1 點素質分配至 ' + stat.toUpperCase() + '。'); save(); render();
        }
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
      uiController.renderSkillTree();
      $('enterCharacterSelection').textContent = state.characterSelectionLocked ? '繼續旅程' : '開始旅程';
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
      const heading = overlay && overlay.querySelector('div:first-child');
      const message = overlay && overlay.querySelector('div:nth-child(2)');
      if (overlay) overlay.hidden = false;
      if (heading) heading.textContent = '⚠ 遊戲初始化失敗';
      if (message) { message.style.whiteSpace = 'pre-wrap'; message.textContent = '初始化錯誤：' + (error && error.message ? error.message : String(error)) + (error && error.stack ? '\n\n' + error.stack.slice(0, 1400) : ''); }
      console.error('TalesWeaver initialization failed:', error);
    });
