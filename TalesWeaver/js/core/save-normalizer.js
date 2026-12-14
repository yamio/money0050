// Data-aware save normalization. Keeps legacy v3 field mapping isolated
// from storage I/O so migration and validation can be tested independently.
(function (root) {
  'use strict';

  function createSaveNormalizer(dependencies) {
    const {
      SAVE_VERSION, defaults, characters, statsFromStart, safeInt, isRecord,
      maps, itemDefinitions, itemIdByName, equipmentSlots, emptyEquipment,
      economyConfig, skillsById, questDefinitions, achievementDefinitions, skillTreeSystem = null,
      monsterDefinitions = {}, monsterAffixDefinitions = {}, monsterAffixRuleDefinitions = {}
    } = dependencies;

    // Definition data is immutable after initialization; index IDs once instead of
    // rescanning the same arrays for every imported or restored save.
    const mapIds = new Set();
    const bossIds = new Set();
    for (const mapDefinition of maps) {
      mapIds.add(mapDefinition.id);
      if (mapDefinition.boss) bossIds.add(mapDefinition.boss.id);
    }
    const questById = new Map();
    const repeatableQuestIds = new Set();
    for (const quest of questDefinitions) {
      if (!questById.has(quest.id)) questById.set(quest.id, quest);
      if (quest.repeatable) repeatableQuestIds.add(quest.id);
    }
    const achievementIds = new Set(achievementDefinitions.map(achievement => achievement.id));

    function cloneDefaults() {
      return { ...defaults, inTown: false, potionSettings: JSON.parse(JSON.stringify(defaults.potionSettings || {hp:{enabled:true,threshold:50},mp:{enabled:true,threshold:30},sp:{enabled:true,threshold:30}})), stats: { ...defaults.stats }, combatStats: { ...(defaults.combatStats || {}) }, currentCombatStats: { ...(defaults.currentCombatStats || {}) }, inventory: {}, equipment: emptyEquipment(), equipmentInstances: null, monsterInstance: null, playerStatusEffects: [], skillProgressByCharacter: defaults.skillProgressByCharacter ? JSON.parse(JSON.stringify(defaults.skillProgressByCharacter)) : {} };
    }

    function normalizeCombatStats(value) {
      const source = isRecord(value) ? value : {};
      return {
        damageDealt: safeInt(source.damageDealt, 0, 0, Number.MAX_SAFE_INTEGER),
        damageTaken: safeInt(source.damageTaken, 0, 0, Number.MAX_SAFE_INTEGER),
        healing: safeInt(source.healing, 0, 0, Number.MAX_SAFE_INTEGER)
      };
    }

    function normalize(saved) {
      if (!isRecord(saved)) return cloneDefaults();
                const character = characters[saved.character] ? saved.character : defaults.character;
          const characterData = characters[character];
          const validStartingType = Number.isInteger(saved.startingType) && Boolean(characterData.starts[saved.startingType]);
          const startingType = validStartingType ? saved.startingType : 0;
          const level = safeInt(saved.level, defaults.level, 1, 200);
          const rawStats = isRecord(saved.stats) ? saved.stats : {};
          const legacyStats = !Object.prototype.hasOwnProperty.call(rawStats, 'stab');
          const migratedStats = legacyStats ? {
            stab: Number(rawStats.str) || 0,
            hack: 0,
            dex: Number(rawStats.agi) || 0,
            agi: 0,
            int: Number(rawStats.int) || 0,
            mr: 0,
            def: Number(rawStats.vit) || 0
          } : rawStats;
          const baseStats = statsFromStart(characterData.starts[startingType]);
          const stats = {};
          Object.keys(defaults.stats).forEach((key) => {
            stats[key] = safeInt(migratedStats[key], baseStats[key], 0, 9999);
          });
          if (!validStartingType || !Object.keys(rawStats).length) {
            Object.assign(stats, baseStats);
          }

          const normalizedLevel = level;
          const exp = normalizedLevel >= 200 ? 0 : safeInt(saved.exp, 0, 0, 1_000_000_000);
          const statPoints = safeInt(saved.statPoints, 0, 0, 1_000_000);

          const mapCandidate = maps.find((item) => item.id === saved.map && item.requirement <= normalizedLevel);
          const map = mapCandidate || maps[0];
          const inventory = Object.create(null);
          if (isRecord(saved.inventory)) {
            Object.entries(saved.inventory).slice(0, 100).forEach(([rawId, count]) => {
              const safeName = String(rawId).slice(0, 60);
              const safeCount = safeInt(count, 0, 0, 1_000_000);
              if (!safeName || safeCount < 1 || safeName === '__proto__') return;
              const itemId = Object.prototype.hasOwnProperty.call(itemDefinitions, safeName) ? safeName : (itemIdByName[safeName] || 'legacy:' + safeName);
              if (itemId !== 'health_potion') inventory[itemId] = Math.min(1_000_000, (inventory[itemId] || 0) + safeCount);
            });
          }
          const equipment = emptyEquipment();
          if (isRecord(saved.equipment)) {
            const equipmentInstanceById = new Map();
            if (Array.isArray(saved.equipmentInstances)) {
              for (const instance of saved.equipmentInstances) {
                if (!isRecord(instance) || typeof instance.instanceId !== 'string' ||
                    typeof instance.equipmentId !== 'string' ||
                    !itemDefinitions[instance.equipmentId] || !itemDefinitions[instance.equipmentId].equipSlot ||
                    equipmentInstanceById.has(instance.instanceId)) continue;
                // Preserve Array.find() semantics when malformed saves contain duplicate IDs.
                equipmentInstanceById.set(instance.instanceId, instance);
              }
            }
            equipmentSlots.forEach(([slot]) => {
              const savedId = saved.equipment[slot];
              if (typeof savedId !== 'string') return;
              const legacyItem = itemDefinitions[savedId];
              if (legacyItem && legacyItem.equipSlot === slot) equipment[slot] = savedId;
              else {
                const instance = equipmentInstanceById.get(savedId);
                if (instance && itemDefinitions[instance.equipmentId].equipSlot === slot) equipment[slot] = savedId;
              }
            });
          }
          // 舊版未限制藥水持有量；讀取時保留既有數量，新購買才套用 99 瓶上限。
          const savedPotionCount = safeInt(saved.potions, defaults.potions, 0, 1_000_000);
          const now = Date.now();
          const lastSeenValue = Number(saved.lastSeen);
          const lastSeen = Number.isFinite(lastSeenValue) && lastSeenValue > 0
            ? Math.min(now, lastSeenValue) : now;
          const skillProgressByCharacter = Object.create(null);
          Object.keys(characters).forEach(characterId => {
            const savedProgress = isRecord(saved.skillProgressByCharacter)
              ? saved.skillProgressByCharacter[characterId] : null;
            if (skillTreeSystem) skillProgressByCharacter[characterId] = skillTreeSystem.normalizeProgress(savedProgress, characterId, normalizedLevel);
            else if (defaults.skillProgressByCharacter && defaults.skillProgressByCharacter[characterId]) {
              skillProgressByCharacter[characterId] = JSON.parse(JSON.stringify(defaults.skillProgressByCharacter[characterId]));
            }
          });
          const foeIndex = Number.isInteger(saved.foeIndex)
            ? safeInt(saved.foeIndex, -1, -1, map.foes.length - 1) : -1;
          const validFoeIndex = foeIndex >= 0 ? foeIndex : null;
          const enemyHpValue = typeof saved.enemyHp === 'number' ? saved.enemyHp : NaN;
          const activeFoe = validFoeIndex === null ? null : map.foes[validFoeIndex];
          let monsterInstance = null;
          if (isRecord(saved.monsterInstance) && activeFoe &&
              saved.currentEnemyKind !== 'boss' &&
              saved.monsterInstance.schemaVersion === 1 &&
              saved.monsterInstance.monsterId === activeFoe.id &&
              Object.prototype.hasOwnProperty.call(monsterAffixRuleDefinitions, saved.monsterInstance.rankId) &&
              typeof saved.monsterInstance.instanceId === 'string' && saved.monsterInstance.instanceId.length > 0 && saved.monsterInstance.instanceId.length <= 100 &&
              Number.isSafeInteger(saved.monsterInstance.seed) && saved.monsterInstance.seed >= 0 &&
              Array.isArray(saved.monsterInstance.affixIds) && saved.monsterInstance.affixIds.length <= 5 &&
              isRecord(saved.monsterInstance.stats) && Number.isFinite(saved.monsterInstance.stats.hp) && saved.monsterInstance.stats.hp >= 1 &&
              Number.isFinite(saved.monsterInstance.currentHp) && saved.monsterInstance.currentHp >= 0 && saved.monsterInstance.currentHp <= saved.monsterInstance.stats.hp) {
            const affixIds = [...new Set(saved.monsterInstance.affixIds.filter(id =>
              typeof id === 'string' && Object.prototype.hasOwnProperty.call(monsterAffixDefinitions, id)))];
            const definition = monsterDefinitions[activeFoe.id];
            if (definition && affixIds.length === saved.monsterInstance.affixIds.length) {
              monsterInstance = {
                schemaVersion: 1,
                instanceId: saved.monsterInstance.instanceId,
                monsterId: activeFoe.id,
                rankId: typeof saved.monsterInstance.rankId === 'string' ? saved.monsterInstance.rankId : 'normal',
                affixIds,
                seed: saved.monsterInstance.seed,
                stats: Object.fromEntries(['hp', 'atk', 'def', 'matk', 'mdef', 'dex', 'agi', 'accuracyPct', 'attackSpeedPct', 'evasionPct', 'critPct', 'armorPenPct', 'damagePct', 'damageReductionPct', 'exp', 'goldMin', 'goldMax', 'dropMultiplier']
                  .filter(key => Number.isFinite(saved.monsterInstance.stats[key]) && saved.monsterInstance.stats[key] >= 0)
                  .map(key => [key, saved.monsterInstance.stats[key]])),
                currentHp: saved.monsterInstance.currentHp,
                rewardGold: safeInt(saved.monsterInstance.rewardGold, safeInt(activeFoe.gold, 0, 0, 1_000_000_000), 0, 1_000_000_000),
                runtimeEffects: Array.isArray(saved.monsterInstance.runtimeEffects) ? saved.monsterInstance.runtimeEffects.slice(0, 20) : [],
                createdAt: safeInt(saved.monsterInstance.createdAt, now, 0, Number.MAX_SAFE_INTEGER)
              };
            }
          }

          return {
            saveVersion: SAVE_VERSION,
            character,
            startingType,
            characterSelectionLocked: saved.characterSelectionLocked === true,
            level: normalizedLevel,
            exp,
            gold: safeInt(saved.gold, defaults.gold, 0, 1_000_000_000_000),
            kills: safeInt(saved.kills, 0, 0, 1_000_000_000_000),
            statPoints,
            stats,
            weapon: safeInt(saved.weapon, defaults.weapon, 0, economyConfig.weapon_upgrade_cap),
            potions: savedPotionCount,
            inTown: saved.inTown === true,
            potionSettings: (() => { const p=isRecord(saved.potionSettings)?saved.potionSettings:{}; const norm=(key,enabled,threshold)=>({enabled:typeof p[key]?.enabled==='boolean'?p[key].enabled:enabled,threshold:safeInt(p[key]?.threshold,threshold,1,99)}); return {hp:norm('hp',true,50),mp:norm('mp',true,30),sp:norm('sp',true,30)}; })(),
            map: map.id,
            skill: Object.prototype.hasOwnProperty.call(skillsById, saved.skill) ? saved.skill : defaults.skill,
            autoBattle: typeof saved.autoBattle === 'boolean' ? saved.autoBattle : defaults.autoBattle,
            inventory,
            equipment,
            equipmentInstances: Array.isArray(saved.equipmentInstances) ? saved.equipmentInstances.slice(0, 5000).filter(instance => isRecord(instance)).map(instance => ({ ...instance })) : null,
            focusKillsRemaining: safeInt(saved.focusKillsRemaining, 0, 0, Math.max(3, skillsById.focus ? skillsById.focus.duration : 3)),
            classSkillCooldowns: isRecord(saved.classSkillCooldowns)
              ? Object.fromEntries(Object.entries(saved.classSkillCooldowns).filter(([id, turn]) =>
                  typeof id === 'string' && id.length <= 100 && Number.isSafeInteger(turn) && turn >= 0
                ).slice(0, 100))
              : {},
            classSkillTurn: safeInt(saved.classSkillTurn, 0, 0, Number.MAX_SAFE_INTEGER),
            classGuardTurns: safeInt(saved.classGuardTurns, 0, 0, 1),
            classGuardRate: Math.max(0, Math.min(.8, Number.isFinite(saved.classGuardRate) ? saved.classGuardRate : 0)),
            combatStats: normalizeCombatStats(saved.combatStats),
            currentCombatStats: normalizeCombatStats(saved.currentCombatStats),
            combatEncounterSerial: safeInt(saved.combatEncounterSerial, 0, 0, Number.MAX_SAFE_INTEGER),
            currentCombatTargetKey: typeof saved.currentCombatTargetKey === 'string' && saved.currentCombatTargetKey.length <= 250 ? saved.currentCombatTargetKey : null,
            lastSeen,
            currentHp: typeof saved.currentHp === 'number' && Number.isFinite(saved.currentHp) ? saved.currentHp : null,
            currentSp: typeof saved.currentSp === 'number' && Number.isFinite(saved.currentSp) ? saved.currentSp : null,
            currentMp: typeof saved.currentMp === 'number' && Number.isFinite(saved.currentMp) ? saved.currentMp : null,
            foeIndex: validFoeIndex,
            enemyHp: Number.isFinite(enemyHpValue) && enemyHpValue > 0 ? enemyHpValue : null,
            monsterInstance,
            playerStatusEffects: Array.isArray(saved.playerStatusEffects)
              ? saved.playerStatusEffects.filter(effect => effect && ['poison','slow','freeze','weaken_atk','weaken_def','silence'].includes(effect.type) &&
                  Number.isFinite(effect.remainingMs) && effect.remainingMs > 0 && effect.remainingMs <= 60000)
                .slice(0, 6).map(effect => ({
                  type: effect.type,
                  remainingMs: safeInt(effect.remainingMs, 0, 1, 60000),
                  magnitude: Math.max(0, Math.min(.8, Number(effect.magnitude) || 0)),
                  carryMs: safeInt(effect.carryMs, 0, 0, 999)
                })) : [],
            attackRemainder: typeof saved.attackRemainder === 'number' && Number.isFinite(saved.attackRemainder)
              ? Math.max(0, Math.min(2500, saved.attackRemainder)) : 0,
            currentEnemyKind: saved.currentEnemyKind === 'boss' && map.boss ? 'boss' : 'normal',
            bossId: typeof saved.bossId === 'string' && map.boss && saved.bossId === map.boss.id ? saved.bossId : null,
            bossTurn: safeInt(saved.bossTurn, 0, 0, 1000000),
            bossPhase: safeInt(saved.bossPhase, 1, 1, 2),
            bossBleedTurns: safeInt(saved.bossBleedTurns, 0, 0, 3),
            bossClears: Array.isArray(saved.bossClears) ? [...new Set(saved.bossClears.filter((id) => bossIds.has(id)))].slice(0, 20) : [],
            bossCooldowns: isRecord(saved.bossCooldowns) ? Object.fromEntries(Object.entries(saved.bossCooldowns).filter(([id, until]) => bossIds.has(id) && Number.isFinite(until) && until > 0).slice(0, 20).map(([id, until]) => [id, safeInt(until, 0, 0, Number.MAX_SAFE_INTEGER)])) : {},
            mapsVisited: Array.isArray(saved.mapsVisited) ? [...new Set(saved.mapsVisited.filter((id) => mapIds.has(id)))].slice(0, maps.length) : [map.id],
            activeQuestId: questById.has(saved.activeQuestId) && !(Array.isArray(saved.completedQuestIds) && saved.completedQuestIds.includes(saved.activeQuestId)) ? saved.activeQuestId : null,
            questProgress: safeInt(saved.questProgress, 0, 0, Math.max(0, (questById.get(saved.activeQuestId) || { amount: 0 }).amount)),
            completedQuests: safeInt(saved.completedQuests, 0, 0, 1000000),
            completedQuestIds: Array.isArray(saved.completedQuestIds) ? [...new Set(saved.completedQuestIds.filter((id) => questById.has(id)))].slice(0, questDefinitions.length) : [],
            dailyQuestCompletions: isRecord(saved.dailyQuestCompletions) ? Object.fromEntries(Object.entries(saved.dailyQuestCompletions).filter(([id, count]) => repeatableQuestIds.has(id) && Number.isInteger(count) && count >= 0).slice(0, 50).map(([id, count]) => [id, Math.min(10, count)])) : {},
            dailyQuestDay: typeof saved.dailyQuestDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.dailyQuestDay) ? saved.dailyQuestDay : '',
            craftedCount: safeInt(saved.craftedCount, 0, 0, 1000000),
            bossKills: safeInt(saved.bossKills, 0, 0, 1000000),
            achievementsUnlocked: Array.isArray(saved.achievementsUnlocked) ? [...new Set(saved.achievementsUnlocked.filter((id) => achievementIds.has(id)))] : [],
            skillProgressByCharacter
          };
    }

    return Object.freeze({ cloneDefaults, normalize });
  }

  root.TalesWeaverSaveNormalizer = Object.freeze({ createSaveNormalizer });
})(window);
