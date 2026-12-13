// CSV-driven character progression rules.
(function (root) {
  'use strict';

  const LEGACY_MAX_LEVEL = 99;
  const TABLE_MAX_LEVEL = 200;
  const ATTRIBUTE_POINTS_PER_LEVEL = 3;
  let levelTable = null;

  function loadTable(rows) {
    if (!Array.isArray(rows) || rows.length !== TABLE_MAX_LEVEL) {
      throw new Error('level_progression.csv 必須包含 Lv.1～Lv.200 共 200 筆資料。');
    }
    const next = Object.create(null);
    let expectedCumulative = 0;
    rows.forEach((row, index) => {
      const level = Number(row.level);
      const required = Number(row.exp_required);
      const cumulative = Number(row.cumulative_exp);
      if (level !== index + 1 || !Number.isSafeInteger(required) ||
          required < 0 || !Number.isSafeInteger(cumulative) ||
          cumulative !== expectedCumulative ||
          (level < TABLE_MAX_LEVEL && required < 1) ||
          (level === TABLE_MAX_LEVEL && required !== 0)) {
        throw new Error('level_progression.csv 資料錯誤，請檢查 Lv.' + (index + 1));
      }
      next[level] = Object.freeze({ expRequired: required, cumulativeExp: cumulative });
      expectedCumulative += required;
      if (!Number.isSafeInteger(expectedCumulative)) {
        throw new Error('level_progression.csv 累積經驗超出安全整數範圍。');
      }
    });
    levelTable = Object.freeze(next);
    return true;
  }

  function getLevelRow(level) {
    if (!levelTable) throw new Error('尚未載入 level_progression.csv。');
    if (!Number.isInteger(level) || level < 1 || level > TABLE_MAX_LEVEL) {
      throw new RangeError('等級必須介於 1 至 200。');
    }
    return levelTable[level];
  }

  function expRequired(level) {
    return getLevelRow(level).expRequired;
  }

  function expMultiplier(playerLevel, foeLevel) {
    if (!Number.isFinite(playerLevel) || !Number.isFinite(foeLevel)) return 0;
    const gap = playerLevel - foeLevel;
    if (gap <= -6) return 1.2;
    if (gap <= 5) return 1;
    if (gap <= 10) return 0.6;
    if (gap <= 15) return 0.3;
    if (gap <= 20) return 0.1;
    if (gap <= 25) return 0.03;
    return 0;
  }

  // One EXP award can trigger at most one level-up. Excess EXP is retained.
  function applyExperience(level, currentExp, amount, maxLevel = TABLE_MAX_LEVEL) {
    if (!Number.isInteger(level) || level < 1 || level > maxLevel ||
        !Number.isFinite(currentExp) || currentExp < 0 ||
        !Number.isFinite(amount) || amount <= 0 ||
        !Number.isInteger(maxLevel) || maxLevel < 1 || maxLevel > TABLE_MAX_LEVEL) {
      return { level, exp: currentExp, levelsGained: 0 };
    }
    if (level >= maxLevel) return { level, exp: 0, levelsGained: 0 };

    const totalExp = currentExp + amount;
    if (!Number.isFinite(totalExp)) return { level, exp: currentExp, levelsGained: 0 };
    if (totalExp < expRequired(level)) {
      return { level, exp: totalExp, levelsGained: 0 };
    }

    const nextLevel = level + 1;
    return {
      level: nextLevel,
      exp: nextLevel >= maxLevel ? 0 : totalExp - expRequired(level),
      levelsGained: 1
    };
  }

  // Free attribute points use diminishing returns; starting stats and external bonuses are applied separately.
  function effectiveAttributePoints(value) {
    const points = Math.max(0, Number(value) || 0);
    if (points <= 100) return points;
    if (points <= 250) return 100 + (points - 100) * 0.7;
    if (points <= 450) return 205 + (points - 250) * 0.45;
    return 295 + (points - 450) * 0.25;
  }

  function totalExpToReach(level) {
    return getLevelRow(level).cumulativeExp;
  }

  root.TalesWeaverProgression = Object.freeze({
    LEGACY_MAX_LEVEL,
    TABLE_MAX_LEVEL,
    ATTRIBUTE_POINTS_PER_LEVEL,
    loadTable,
    expRequired,
    expMultiplier,
    applyExperience,
    effectiveAttributePoints,
    totalExpToReach
  });
})(window);
