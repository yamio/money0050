// Equipment instance, quality, affix, upgrade and durability rules.
(function (root) {
  'use strict';

  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const id = value => String(value == null ? '' : value).trim();
  const num = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function index(rows, key, label) {
    if (!Array.isArray(rows) || !rows.length) throw new Error(label + ' 不可空白。');
    const result = {};
    rows.forEach(row => {
      const keyValue = id(row && row[key]);
      if (!keyValue || result[keyValue]) throw new Error(label + ' 有空白或重複 ID：' + keyValue);
      result[keyValue] = row;
    });
    return result;
  }

  function create(config) {
    if (!isRecord(config)) throw new TypeError('EquipmentSystem 缺少設定。');
    const qualities = index(config.qualities, 'quality_id', 'equipment_quality.csv');
    const affixes = index(config.affixes, 'affix_id', 'equipment_affixes.csv');
    const poolRows=Array.isArray(config.pools)?config.pools:[];
    const affixPoolBySlot=Object.create(null);
    poolRows.forEach(row=>{const slot=id(row.slot),type=id(row.pool_type),affixId=id(row.affix_id);if(!affixes[affixId]||!['weapon','head','body','hands','feet','accessory'].includes(slot)||!['primary','general'].includes(type))throw new Error('equipment_affix_pools.csv 設定無效：'+affixId);((affixPoolBySlot[slot] ||= {primary:[],general:[]})[type]).push(row);});
    const percentageStats = new Set(['critPct','evasionPct','accuracyPct','attackSpeedPct','damageReductionPct']);
    Object.values(affixes).forEach(affix => {
      const operation = id(affix.operation), stat = id(affix.stat);
      if (!['flat','pct'].includes(operation) || !stat ||
          (operation === 'pct' && !percentageStats.has(stat))) {
        throw new Error('equipment_affixes.csv 詞綴運算設定無效：' + id(affix.affix_id));
      }
    });
    const upgrades = index(config.upgrades, 'upgrade_level', 'upgrade_rates.csv');
    const protection = index(config.protection, 'protection_id', 'upgrade_protection.csv');
    const durability = index(config.durability, 'durability_id', 'durability.csv');
    const maxUpgrade = Math.max(...Object.keys(upgrades).map(Number));
    const standardDurability = durability.standard || Object.values(durability)[0];

    function createInstance(definition, options = {}) {
      if (!isRecord(definition) || !id(definition.item_id)) throw new TypeError('裝備定義無效。');
      const qualityId = qualities[id(options.quality)] ? id(options.quality) : 'common';
      const quality = qualities[qualityId];
      const affixIds = Array.isArray(options.affixes) ? options.affixes.map(id).filter(a => affixes[a]) : [];
      const maxAffixes = Math.max(0, Math.floor(num(quality.affix_max)));
      if (affixIds.length > maxAffixes) throw new Error('詞綴數量超過品質上限。');
      return {
        schemaVersion: 1,
        instanceId: id(options.instanceId),
        equipmentId: id(definition.item_id),
        upgradeLevel: clamp(Math.floor(num(options.upgradeLevel)), 0, maxUpgrade),
        durability: clamp(Math.floor(num(options.durability, num(standardDurability.base_max_durability, 100))), 0, num(standardDurability.base_max_durability, 100)),
        maxDurability: Math.max(1, Math.floor(num(options.maxDurability, num(standardDurability.base_max_durability, 100)))),
        quality: qualityId,
        affixes: [...new Set(affixIds)],
        gems: Array.isArray(options.gems) ? options.gems.filter(g => typeof g === 'string').slice(0, 6) : [],
        createdAt: Math.max(0, Math.floor(num(options.createdAt, Date.now())))
      };
    }

    function generateInstance(definition, options = {}) {
      const random = typeof options.random === 'function' ? options.random : Math.random;
      const itemLevel = clamp(Math.floor(num(options.level, 1)), 1, 200);
      const qualityWeights = Object.values(qualities)
        .filter(row => num(row.min_level, 1) <= itemLevel && num(row.max_level, 200) >= itemLevel)
        .map(row => [id(row.quality_id), Math.max(0, num(row.drop_weight))])
        .filter(([qualityId, weight]) => qualities[qualityId] && weight > 0);
      const total = qualityWeights.reduce((sum, row) => sum + row[1], 0);
      let roll = clamp(num(random()), 0, .999999999) * total;
      let qualityId = 'common';
      for (const [candidate, weight] of qualityWeights) {
        roll -= weight;
        if (roll < 0) { qualityId = candidate; break; }
      }
      const quality = qualities[qualityId] || qualities.common;
      const min = Math.max(0, Math.floor(num(quality.affix_min)));
      const max = Math.max(min, Math.floor(num(quality.affix_max)));
      const slot=id(definition.equipSlot||definition.slot),slotPools=affixPoolBySlot[slot]||{primary:[],general:[]};
      const eligibleByPool=rows=>rows.map(row=>affixes[id(row.affix_id)]).filter(a=>a&&num(a.min_level,1)<=itemLevel&&num(a.max_level,200)>=itemLevel);
      const primaryEligible=eligibleByPool(slotPools.primary),generalEligible=eligibleByPool(slotPools.general);
      const eligible=slot?primaryEligible:Object.values(affixes).filter(a=>num(a.min_level,1)<=itemLevel&&num(a.max_level,200)>=itemLevel);
      const selected = [];
      const pool = eligible.slice();
      const count = min + Math.floor(clamp(num(random()), 0, .999999999) * (max - min + 1));
      const useGeneral=!!slot&&generalEligible.length>0&&(count>=5||(count===4&&num(random())<0.35));
      const primaryTarget=Math.max(0,count-(useGeneral?1:0)),stackGroups=new Set();
      while (selected.length < primaryTarget && pool.length) {
        const weightTotal = pool.reduce((sum, affix) => sum + Math.max(0, num(affix.weight, 1)), 0);
        let pick = clamp(num(random()), 0, .999999999) * Math.max(1, weightTotal);
        let chosen = pool[0];
        for (const affix of pool) {
          pick -= Math.max(0, num(affix.weight, 1));
          if (pick < 0) { chosen = affix; break; }
        }
        selected.push(id(chosen.affix_id));
        const group=id(chosen.stack_group||chosen.stat);stackGroups.add(group);
        for(let index=pool.length-1;index>=0;index--){if(id(pool[index].stack_group||pool[index].stat)===group)pool.splice(index,1);}
      }
      if(useGeneral&&selected.length<count){const candidates=generalEligible.filter(a=>!selected.includes(id(a.affix_id))&&!stackGroups.has(id(a.stack_group||a.stat)));if(candidates.length){const chosen=candidates[Math.floor(clamp(num(random()),0,.999999999)*candidates.length)];selected.push(id(chosen.affix_id));}}
      const unique = options.instanceId || ('eq-' + Date.now().toString(36) + '-' + Math.floor(clamp(num(random()), 0, .999999999) * 0x7fffffff).toString(36));
      return createInstance(definition, { ...options, instanceId: unique, quality: qualityId, affixes: selected });
    }

    function validateInstance(instance, definitions) {
      if (!isRecord(instance) || instance.schemaVersion !== 1 ||
          !id(instance.instanceId) || !id(instance.equipmentId) ||
          !isRecord(definitions) || !definitions[instance.equipmentId] ||
          !qualities[id(instance.quality)] ||
          !Number.isInteger(instance.upgradeLevel) || instance.upgradeLevel < 0 || instance.upgradeLevel > maxUpgrade ||
          !Number.isFinite(instance.durability) || !Number.isFinite(instance.maxDurability) ||
          instance.maxDurability < 1 || instance.durability < 0 || instance.durability > instance.maxDurability ||
          !Array.isArray(instance.affixes) || instance.affixes.length > 5 ||
          instance.affixes.some(a => !affixes[id(a)]) ||
          !Array.isArray(instance.gems) || instance.gems.length > 6) return false;
      return true;
    }

    function calculateStats(definition, instance) {
      if (!isRecord(definition) || !isRecord(instance)) throw new TypeError('計算裝備素質需要定義與個體。');
      const quality = qualities[id(instance.quality)] || qualities.common;
      const multiplier = Math.max(0, num(quality.stat_multiplier, 1));
      const stats = {};
      ['atk','matk','def','mdef','hp','sp','mp','stab','hack','int','dex','agi','mr'].forEach(key => {
        const value = num(definition[key]);
        if (value) stats[key] = Math.floor(value * multiplier * (1 + Math.max(0, instance.upgradeLevel) * 0.05));
      });
      if (instance.durability <= 0) return {};
      instance.affixes.forEach(affixId => {
        const affix = affixes[id(affixId)];
        if (!affix) return;
        const key = id(affix.stat), value = num(affix.value);
        if (!key) return;
        if (id(affix.operation) === 'pct') stats[key] = num(stats[key]) + value;
        else stats[key] = num(stats[key]) + value;
      });
      return stats;
    }

    function attemptUpgrade(instance, options = {}) {
      if (!isRecord(instance) || instance.upgradeLevel >= maxUpgrade) return { success: false, reason: 'max_level', instance };
      if (instance.durability <= 0) return { success: false, reason: 'broken', instance };
      const nextLevel = instance.upgradeLevel + 1;
      const rate = upgrades[String(nextLevel)];
      if (!rate) return { success: false, reason: 'missing_rate', instance };
      const random = typeof options.random === 'function' ? options.random : Math.random;
      const roll = clamp(num(random()), 0, 0.999999999);
      const protectedBy = protection[id(options.protectionId)] || null;
      if (roll < clamp(num(rate.success_rate), 0, 1)) {
        return { success: true, destroyed: false, instance: { ...instance, upgradeLevel: nextLevel }, reason: 'success' };
      }
      const destroyChance = (1 - clamp(num(rate.success_rate), 0, 1)) * clamp(num(rate.failure_destroy_rate), 0, 1);
      const destroyRoll = clamp(num(random()), 0, 0.999999999);
      if (destroyRoll < destroyChance && !(protectedBy && String(protectedBy.prevents_destroy).toLowerCase() === 'true')) {
        return { success: false, destroyed: true, instance: null, reason: 'destroyed' };
      }
      return {
        success: false,
        destroyed: false,
        reason: protectedBy ? 'protected_failure' : 'downgrade',
        instance: { ...instance, upgradeLevel: Math.max(0, instance.upgradeLevel - 1) }
      };
    }

    function repair(instance, amount = null) {
      if (!isRecord(instance)) throw new TypeError('裝備個體無效。');
      const restored = amount == null ? instance.maxDurability : Math.max(0, Math.floor(num(amount)));
      return { ...instance, durability: Math.min(instance.maxDurability, instance.durability + restored) };
    }

    return Object.freeze({
      createInstance, generateInstance, validateInstance, calculateStats, attemptUpgrade, repair,
      get maxUpgrade() { return maxUpgrade; },
      getQuality: qualityId => qualities[id(qualityId)] || null,
      getAffix: affixId => affixes[id(affixId)] || null,
      getAffixPool: slot => affixPoolBySlot[id(slot)] || {primary:[],general:[]},
      getAffixCount: () => Object.keys(affixes).length
    });
  }

  root.TalesWeaverEquipmentSystem = Object.freeze({ create });
})(window);
