// Persistent runtime representation of a generated monster.
// This module is intentionally independent from the combat loop.
(function (root) {
  'use strict';

  const VERSION = 1;
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const cleanId = value => String(value == null ? '' : value).trim();
  const finiteInt = (value, fallback = 0) => {
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : fallback;
  };
  const clone = value => JSON.parse(JSON.stringify(value));

  function create(definition, generated, options = {}) {
    if (!isRecord(definition) || !cleanId(definition.id)) throw new TypeError('Monster Instance 缺少有效的怪物定義。');
    if (!isRecord(generated)) throw new TypeError('Monster Instance 缺少生成結果。');
    const instanceId = cleanId(options.instanceId || generated.instanceId);
    const seed = finiteInt(options.seed ?? generated.seed, -1);
    if (!instanceId) throw new TypeError('Monster Instance 必須提供唯一 instanceId。');
    if (seed < 0) throw new TypeError('Monster Instance 必須提供非負整數 seed。');

    const affixIds = Array.isArray(generated.affixIds) ? generated.affixIds.map(cleanId) : [];
    if (affixIds.some(id => !id) || new Set(affixIds).size !== affixIds.length) {
      throw new TypeError('Monster Instance affixIds 不可空白或重複。');
    }
    const stats = isRecord(generated.stats) ? clone(generated.stats) : {};
    const baseHp = Math.max(1, finiteInt(stats.hp, finiteInt(definition.hp, 1)));
    const currentHp = Math.max(0, Math.min(baseHp, finiteInt(options.currentHp ?? generated.currentHp, baseHp)));
    const goldMin = Math.max(0, finiteInt(stats.goldMin, finiteInt(definition.goldMin ?? definition.gold_min, 0)));
    const goldMax = Math.max(goldMin, finiteInt(stats.goldMax, finiteInt(definition.goldMax ?? definition.gold_max, goldMin)));
    const rewardGold = Math.max(goldMin, Math.min(goldMax,
      finiteInt(options.rewardGold ?? generated.rewardGold, goldMin)));

    return {
      schemaVersion: VERSION,
      instanceId,
      monsterId: cleanId(definition.id),
      rankId: cleanId(generated.rankId || 'normal'),
      affixIds,
      seed,
      stats: { ...stats, hp: baseHp },
      currentHp,
      rewardGold,
      runtimeEffects: Array.isArray(options.runtimeEffects) ? clone(options.runtimeEffects) : [],
      createdAt: finiteInt(options.createdAt, Date.now())
    };
  }

  function restore(saved, definitions, affixDefinitions) {
    if (!isRecord(saved) || saved.schemaVersion !== VERSION) throw new TypeError('不支援的 Monster Instance 存檔版本。');
    const monsterId = cleanId(saved.monsterId);
    const definition = definitions && definitions[monsterId];
    if (!definition) throw new Error('Monster Instance 引用不存在的怪物：' + monsterId);
    const knownAffixes = affixDefinitions instanceof Set ? affixDefinitions : new Set(Object.keys(affixDefinitions || {}));
    const affixIds = Array.isArray(saved.affixIds) ? saved.affixIds.map(cleanId) : [];
    if (affixIds.some(id => !knownAffixes.has(id))) throw new Error('Monster Instance 引用不存在的詞綴。');
    return create(definition, {
      rankId: saved.rankId,
      affixIds,
      seed: saved.seed,
      stats: saved.stats
    }, {
      instanceId: saved.instanceId,
      seed: saved.seed,
      currentHp: saved.currentHp,
      rewardGold: saved.rewardGold,
      runtimeEffects: saved.runtimeEffects,
      createdAt: saved.createdAt
    });
  }

  function setCurrentHp(instance, currentHp) {
    if (!isRecord(instance) || instance.schemaVersion !== VERSION) throw new TypeError('無效的 Monster Instance。');
    const hp = Number(currentHp);
    if (!Number.isFinite(hp)) throw new TypeError('currentHp 必須是有限數值。');
    instance.currentHp = Math.max(0, Math.min(instance.stats.hp, Math.floor(hp)));
    return instance;
  }

  root.TalesWeaverMonsterInstance = Object.freeze({ VERSION, create, restore, setCurrentHp });
})(window);
