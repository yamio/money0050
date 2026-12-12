// Structural validation for imported legacy saves (v3 and earlier).
// Data-dependent normalization remains in main.js until the migration pipeline
// can validate against the loaded CSV definitions.
(function (root) {
  'use strict';

  function isPlainRecord(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function validateImport(value, options = {}) {
    if (!isPlainRecord(value)) return '存檔根節點必須是 JSON 物件。';

    const maxVersion = Number.isInteger(options.maxVersion) ? options.maxVersion : 3;
    if (value.saveVersion !== undefined &&
        (!Number.isInteger(value.saveVersion) || value.saveVersion < 1 || value.saveVersion > maxVersion)) {
      return '存檔版本不支援或版本欄位無效。';
    }
    if (typeof value.character !== 'string' || !value.character.trim()) {
      return '存檔缺少有效角色 ID。';
    }
    if (!Number.isInteger(Number(value.level)) || Number(value.level) < 1 || Number(value.level) > 200 ||
        !Number.isFinite(Number(value.gold)) || Number(value.gold) < 0) {
      return '角色等級或金幣數值無效。';
    }

    for (const key of ['stats', 'inventory', 'equipment']) {
      if (value[key] !== undefined && !isPlainRecord(value[key])) {
        return key + ' 必須是物件。';
      }
    }
    if (value.skillProgressByCharacter !== undefined &&
        (!isPlainRecord(value.skillProgressByCharacter) ||
         Object.keys(value.skillProgressByCharacter).length > 8 ||
         Object.values(value.skillProgressByCharacter).some(progress => !isPlainRecord(progress)))) {
      return 'skillProgressByCharacter 格式無效。';
    }
    if (value.equipmentInstances !== undefined && value.equipmentInstances !== null &&
        (!Array.isArray(value.equipmentInstances) || value.equipmentInstances.length > 5000 ||
         value.equipmentInstances.some(instance => !isPlainRecord(instance) ||
           instance.schemaVersion !== 1 ||
           typeof instance.instanceId !== 'string' || !instance.instanceId.trim() || instance.instanceId.length > 120 ||
           typeof instance.equipmentId !== 'string' || !instance.equipmentId.trim() ||
           !Number.isInteger(instance.upgradeLevel) || instance.upgradeLevel < 0 || instance.upgradeLevel > 30 ||
           !Number.isFinite(instance.durability) || !Number.isFinite(instance.maxDurability) ||
           instance.maxDurability < 1 || instance.durability < 0 || instance.durability > instance.maxDurability ||
           !['common','uncommon','rare','epic','legendary','mythic'].includes(instance.quality) ||
           !Array.isArray(instance.affixes) || instance.affixes.length > 5 ||
           instance.affixes.some(id => typeof id !== 'string' || !id.trim()) ||
           !Array.isArray(instance.gems) || instance.gems.length > 6))) {
      return 'equipmentInstances 裝備個體資料格式無效。';
    }
    if (Array.isArray(value.equipmentInstances)) {
      const instanceIds = value.equipmentInstances.map(instance => instance.instanceId);
      if (new Set(instanceIds).size !== instanceIds.length) {
        return 'equipmentInstances 裝備個體 ID 不可重複。';
      }
    }
    if (value.equipment !== undefined && isPlainRecord(value.equipment) &&
        Object.values(value.equipment).some(id => id !== null && typeof id !== 'string')) {
      return 'equipment 裝備欄必須保存裝備個體 ID。';
    }
    if (value.playerStatusEffects !== undefined &&
        (!Array.isArray(value.playerStatusEffects) || value.playerStatusEffects.length > 6 ||
         value.playerStatusEffects.some(effect => !isPlainRecord(effect) ||
           !['poison','slow','freeze','weaken_atk','weaken_def','silence'].includes(effect.type) ||
           !Number.isFinite(effect.remainingMs) || effect.remainingMs <= 0 || effect.remainingMs > 60000 ||
           !Number.isFinite(effect.magnitude) || effect.magnitude < 0 || effect.magnitude > .8 ||
           !Number.isFinite(effect.carryMs) || effect.carryMs < 0 || effect.carryMs >= 1000))) {
      return 'playerStatusEffects 狀態資料格式無效。';
    }
    if (value.monsterInstance !== undefined && value.monsterInstance !== null) {
      const instance = value.monsterInstance;
      if (!isPlainRecord(instance) || instance.schemaVersion !== 1 ||
          typeof instance.instanceId !== 'string' || !instance.instanceId.trim() || instance.instanceId.length > 100 ||
          typeof instance.monsterId !== 'string' || !instance.monsterId.trim() ||
          typeof instance.rankId !== 'string' || !Number.isSafeInteger(instance.seed) || instance.seed < 0 ||
          !Array.isArray(instance.affixIds) || instance.affixIds.length > 5 ||
          !isPlainRecord(instance.stats) || !Number.isFinite(instance.stats.hp) || instance.stats.hp < 1 ||
          Object.entries(instance.stats).some(([key, stat]) =>
            !['hp','atk','def','matk','mdef','dex','agi','accuracyPct','attackSpeedPct','evasionPct','critPct','armorPenPct','damagePct','damageReductionPct','exp','goldMin','goldMax','dropMultiplier'].includes(key) ||
            !Number.isFinite(stat) || stat < 0 || stat > 1000000000 ||
            (['accuracyPct','attackSpeedPct','evasionPct','critPct','armorPenPct','damagePct','damageReductionPct'].includes(key) && stat > 2)) ||
          !Number.isFinite(instance.currentHp) || instance.currentHp < 0 || instance.currentHp > instance.stats.hp ||
          (instance.rewardGold !== undefined && (!Number.isSafeInteger(instance.rewardGold) || instance.rewardGold < 0)) ||
          (instance.runtimeEffects !== undefined && (!Array.isArray(instance.runtimeEffects) || instance.runtimeEffects.length > 20 || instance.runtimeEffects.some(effect => !isPlainRecord(effect))))) {
        return 'monsterInstance 個體資料格式無效。';
      }
      if (instance.affixIds.some(id => typeof id !== 'string' || !id.trim()) ||
          new Set(instance.affixIds).size !== instance.affixIds.length) {
        return 'monsterInstance 詞綴 ID 無效或重複。';
      }
    }

    for (const key of ['bossClears', 'mapsVisited', 'completedQuestIds', 'achievementsUnlocked']) {
      if (value[key] !== undefined && !Array.isArray(value[key])) {
        return key + ' 必須是陣列。';
      }
      if (Array.isArray(value[key]) && value[key].length > 1000) {
        return key + ' 項目數量超出上限。';
      }
    }

    if (value.bossCooldowns !== undefined && (!isPlainRecord(value.bossCooldowns) || Object.values(value.bossCooldowns).some(until => typeof until !== 'number' || !Number.isFinite(until) || until < 0))) return 'bossCooldowns 格式無效。';
    if (value.dailyQuestCompletions !== undefined && (!isPlainRecord(value.dailyQuestCompletions) || Object.values(value.dailyQuestCompletions).some(count => !Number.isInteger(count) || count < 0 || count > 10))) return 'dailyQuestCompletions 格式無效。';
    if (value.autoBattle !== undefined && typeof value.autoBattle !== 'boolean') {
      return 'autoBattle 必須是布林值。';
    }
    for (const key of ['exp', 'gold', 'kills', 'statPoints', 'weapon', 'potions',
      'currentHp', 'currentSp', 'currentMp', 'enemyHp', 'attackRemainder',
      'bossTurn', 'bossPhase', 'bossBleedTurns', 'questProgress', 'completedQuests',
      'craftedCount', 'bossKills', 'lastSeen']) {
      if (value[key] !== undefined && value[key] !== null &&
          (typeof value[key] !== 'number' || !Number.isFinite(value[key]))) {
        return key + ' 必須是有限數值。';
      }
    }
    return true;
  }

  root.TalesWeaverSaveValidator = Object.freeze({ validateImport });
})(window);
