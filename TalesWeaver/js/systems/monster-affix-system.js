// Deterministic monster-rank and affix generation.
// CSV definitions are read-only; generated values belong to Monster Instance.
(function (root) {
  'use strict';

  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const idOf = value => String(value == null ? '' : value).trim();
  const number = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const int = (value, fallback = 0) => Math.floor(number(value, fallback));
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function seededRandom(seed) {
    let state = (Number(seed) >>> 0) || 1;
    return function () {
      state += 0x6D2B79F5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function indexRows(rows, key, label) {
    if (!Array.isArray(rows) || !rows.length) throw new Error(label + ' 資料不可空白。');
    const result = {};
    rows.forEach(row => {
      const id = idOf(row && row[key]);
      if (!id || result[id]) throw new Error(label + ' 存在空白或重複 ID：' + id);
      result[id] = row;
    });
    return result;
  }

  function create(config) {
    if (!isRecord(config)) throw new TypeError('Monster Affix System 缺少設定。');
    const affixes = indexRows(config.affixes, 'affix_id', 'monster_affixes.csv');
    const effects = indexRows(config.effects, 'affix_id', 'monster_affix_effects.csv');
    const rules = indexRows(config.rules, 'rank_id', 'monster_affix_rules.csv');
    const compatibility = Array.isArray(config.compatibility) ? config.compatibility.slice() : [];
    Object.keys(affixes).forEach(id => {
      if (!effects[id]) throw new Error('詞綴缺少效果資料：' + id);
    });
    compatibility.forEach(rule => {
      if (!affixes[idOf(rule.affix_a_id)] || !affixes[idOf(rule.affix_b_id)]) {
        throw new Error('詞綴相容規則引用不存在的 ID。');
      }
    });

    function compatible(candidate, selected) {
      return selected.every(existing => !compatibility.some(rule => {
        const a = idOf(rule.affix_a_id), b = idOf(rule.affix_b_id);
        if (!((a === candidate.affix_id && b === existing.affix_id) ||
              (b === candidate.affix_id && a === existing.affix_id))) return false;
        return ['exclusive_pair', 'same_effect_family'].includes(idOf(rule.rule_type));
      }));
    }

    function selectWeighted(candidates, random) {
      const total = candidates.reduce((sum, row) => sum + Math.max(0, number(row.weight)), 0);
      if (total <= 0) return null;
      let cursor = random() * total;
      for (const row of candidates) {
        cursor -= Math.max(0, number(row.weight));
        if (cursor < 0) return row;
      }
      return candidates[candidates.length - 1] || null;
    }

    function chooseRank(monster, mapLevel, random) {
      const monsterLevel = Math.max(1, int(monster.level, 1));
      const eligible = Object.values(rules).filter(rule =>
        idOf(rule.rank_id) !== 'normal' &&
        monsterLevel >= int(rule.min_monster_level, 1) &&
        mapLevel >= int(rule.min_map_level, 1) &&
        number(rule.spawn_chance) > 0
      ).sort((a, b) => int(b.rank_order) - int(a.rank_order));
      for (const rule of eligible) if (random() < clamp(number(rule.spawn_chance), 0, 1)) return rule;
      return rules.normal;
    }

    function composeStats(monster, selected, rule) {
      const stats = {
        hp: Math.max(1, number(monster.hp, 1)),
        atk: Math.max(0, number(monster.atk)),
        def: Math.max(0, number(monster.def)),
        matk: Math.max(0, number(monster.matk)),
        mdef: Math.max(0, number(monster.mdef)),
        dex: Math.max(0, number(monster.dex)), agi: Math.max(0, number(monster.agi)),
        accuracyPct: 0, attackSpeedPct: 0, evasionPct: 0, critPct: 0,
        armorPenPct: 0, damagePct: 0, damageReductionPct: 0,
        exp: Math.max(0, number(monster.exp)),
        goldMin: Math.max(0, number(monster.goldMin ?? monster.gold_min)),
        goldMax: Math.max(0, number(monster.goldMax ?? monster.gold_max))
      };
      const statCaps = Math.max(0, number(rule && rule.max_stat_multiplier_pct)) / 100;
      const rewardCap = Math.max(0, number(rule && rule.max_reward_multiplier_pct)) / 100;
      const statEffects = {};
      const rewardEffects = {};
      selected.forEach(affix => {
        const effect = effects[idOf(affix.affix_id)];
        const code = idOf(effect.effect_code);
        const value = Math.max(0, number(effect.effect_value));
        const statKey = ({
          stat_hp_pct: 'hp', stat_atk_pct: 'atk', stat_def_pct: 'def',
          stat_matk_pct: 'matk', stat_mdef_pct: 'mdef',
          stat_accuracy_pct: 'accuracyPct', stat_attack_speed_pct: 'attackSpeedPct',
          stat_evasion_pct: 'evasionPct', stat_crit_pct: 'critPct',
          stat_damage_pct: 'damagePct', stat_damage_reduction: 'damageReductionPct',
          combat_armor_pen: 'armorPenPct'
        })[code];
        const rewardKey = ({ reward_exp_pct: 'exp', reward_gold_pct: 'gold',
          reward_drop_pct: 'drop', reward_exp_drop_pct: 'expDrop', reward_all_pct: 'all' })[code];
        if (statKey) statEffects[statKey] = (statEffects[statKey] || 0) + value;
        if (rewardKey) rewardEffects[rewardKey] = (rewardEffects[rewardKey] || 0) + value;
      });
      const additiveCombatStats = new Set([
        'accuracyPct', 'attackSpeedPct', 'evasionPct', 'critPct',
        'armorPenPct', 'damagePct', 'damageReductionPct'
      ]);
      Object.entries(statEffects).forEach(([key, value]) => {
        const cappedValue = Math.min(statCaps, value);
        stats[key] = additiveCombatStats.has(key)
          ? Math.max(0, cappedValue)
          : Math.max(key === 'hp' ? 1 : 0, stats[key] * (1 + cappedValue));
      });
      const expBonus = Math.min(rewardCap, (rewardEffects.exp || 0) + (rewardEffects.expDrop || 0) + (rewardEffects.all || 0));
      const goldBonus = Math.min(rewardCap, (rewardEffects.gold || 0) + (rewardEffects.all || 0));
      const dropBonus = Math.min(rewardCap, (rewardEffects.drop || 0) + (rewardEffects.expDrop || 0) + (rewardEffects.all || 0));
      stats.exp = Math.floor(stats.exp * (1 + expBonus));
      stats.goldMin = Math.floor(stats.goldMin * (1 + goldBonus));
      stats.goldMax = Math.floor(stats.goldMax * (1 + goldBonus));
      stats.dropMultiplier = 1 + dropBonus;
      // Add a tiny epsilon before flooring to avoid 100 * 1.15 becoming 114
      // because of binary floating-point representation.
      stats.hp = Math.max(1, Math.floor(stats.hp + 1e-9));
      Object.keys(stats).forEach(key => {
        if (!['accuracyPct', 'attackSpeedPct', 'evasionPct', 'critPct', 'armorPenPct',
          'damagePct', 'damageReductionPct', 'dropMultiplier'].includes(key)) {
          stats[key] = Math.floor(stats[key] + 1e-9);
        }
      });
      return stats;
    }

    function generate(monster, options = {}) {
      if (!isRecord(monster) || !idOf(monster.id)) throw new TypeError('生成怪物時必須提供有效的 monster 定義。');
      if (String(monster.monsterType || '').toUpperCase() === 'BOSS' || monster.isBoss === true) {
        return { rankId: 'boss', affixIds: [], seed: int(options.seed, 0), stats: {
          hp: Math.max(1, number(monster.hp, 1)), atk: number(monster.atk), def: number(monster.def),
          matk: number(monster.matk), mdef: number(monster.mdef),
          dex: number(monster.dex), agi: number(monster.agi),
          exp: number(monster.exp), goldMin: number(monster.goldMin), goldMax: number(monster.goldMax)
        } };
      }
      const seed = int(options.seed, -1);
      if (seed < 0) throw new TypeError('生成怪物必須提供非負整數 seed。');
      const random = seededRandom(seed);
      const mapLevel = Math.max(1, int(options.mapLevel, int(monster.level, 1)));
      const rank = chooseRank(monster, mapLevel, random) || rules.normal;
      if (!rank) throw new Error('monster_affix_rules.csv 缺少 normal 規則。');
      const min = int(rank.affix_min), max = int(rank.affix_max);
      const count = min + Math.floor(random() * (Math.max(min, max) - min + 1));
      const candidates = Object.values(affixes).filter(affix =>
        int(affix.tier) <= int(rank.max_tier) &&
        int(affix.min_monster_level, 1) <= int(monster.level, 1) &&
        number(affix.weight) > 0
      );
      const selected = [];
      let difficulty = 0;
      for (let i = 0; i < count; i++) {
        const available = candidates.filter(affix =>
          !selected.some(item => item.affix_id === affix.affix_id) &&
          compatible(affix, selected) &&
          difficulty + Math.max(0, number(affix.difficulty_score)) <= number(rank.max_total_difficulty)
        );
        const picked = selectWeighted(available, random);
        if (!picked) break;
        selected.push(picked);
        difficulty += Math.max(0, number(picked.difficulty_score));
      }
      const stats = composeStats(monster, selected, rank);
      return {
        rankId: idOf(rank.rank_id),
        affixIds: selected.map(row => idOf(row.affix_id)),
        seed,
        stats,
        difficultyScore: difficulty
      };
    }

    return Object.freeze({ generate, composeStats, getAffix(id) { return affixes[id] || null; }, getRule(id) { return rules[id] || null; } });
  }

  root.TalesWeaverMonsterAffixSystem = Object.freeze({ create, seededRandom });
})(window);
