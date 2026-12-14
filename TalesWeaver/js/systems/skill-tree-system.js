// Data-driven class mastery, class skill trees and character talent progression.
(function (root) {
  'use strict';

  const NODE_TYPES = new Set(['active', 'passive', 'chain', 'support', 'ultimate']);
  const BRANCHES = new Set(['core', 'a', 'b']);

  function integer(value, fallback = 0) {
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : fallback;
  }

  function create(config = {}) {
    const classRows = Array.isArray(config.classes) ? config.classes : [];
    const nodeRows = Array.isArray(config.nodes) ? config.nodes : [];
    const talentRows = Array.isArray(config.talents) ? config.talents : [];
    const masteryRows = Array.isArray(config.masteryProgression) ? config.masteryProgression : [];
    const talentProgressionRows = Array.isArray(config.talentProgression) ? config.talentProgression : [];
    const characterIds = new Set(Array.isArray(config.characterIds) ? config.characterIds : []);
    const classes = Object.create(null), nodes = Object.create(null), talents = Object.create(null);
    const nodesByClass = Object.create(null), talentsByCharacter = Object.create(null);

    for (const row of classRows) {
      const id = String(row.class_id || '').trim();
      const cap = integer(row.mastery_cap);
      const pointsPerLevel = integer(row.skill_points_per_level);
      if (!id || classes[id] || !row.class_name || cap !== 100 || pointsPerLevel !== 1) {
        throw new Error('class_mastery.csv 職業定義無效或重複：' + (id || 'empty'));
      }
      classes[id] = Object.freeze({
        id, name: String(row.class_name), role: String(row.role || ''),
        masteryCap: cap, skillPointsPerLevel: pointsPerLevel,
        branchAName: String(row.branch_a_name || ''), branchBName: String(row.branch_b_name || '')
      });
      nodesByClass[id] = [];
    }
    if (Object.keys(classes).length !== 8) throw new Error('class_mastery.csv 必須定義 8 個職業');

    if (masteryRows.length !== 100) throw new Error('class_mastery_progression.csv 必須包含 100 筆資料。');
    const masteryProgression = Object.create(null);
    let expectedMasteryCumulative = 0;
    masteryRows.forEach((row, index) => {
      const level = integer(row.mastery_level, -1);
      const required = integer(row.exp_required, -1);
      const cumulative = integer(row.cumulative_exp, -1);
      if (level !== index + 1 || required < 0 || cumulative !== expectedMasteryCumulative ||
          (level < 100 && required < 1) || (level === 100 && required !== 0)) {
        throw new Error('class_mastery_progression.csv 資料錯誤：Lv.' + (index + 1));
      }
      masteryProgression[level] = Object.freeze({ expRequired: required, cumulativeExp: cumulative });
      expectedMasteryCumulative += required;
      if (!Number.isSafeInteger(expectedMasteryCumulative)) throw new Error('職業熟練度累積經驗超出安全整數範圍。');
    });

    if (talentProgressionRows.length !== 200) throw new Error('character_talent_progression.csv 必須包含 200 筆資料。');
    const talentProgression = Object.create(null);
    let expectedTalentCumulative = 0;
    talentProgressionRows.forEach((row, index) => {
      const level = integer(row.character_level, -1);
      const awarded = integer(row.points_awarded, -1);
      const cumulative = integer(row.cumulative_points, -1);
      if (level !== index + 1 || awarded < 0 || awarded > 1 ||
          cumulative !== expectedTalentCumulative + awarded) {
        throw new Error('character_talent_progression.csv 資料錯誤：Lv.' + (index + 1));
      }
      talentProgression[level] = Object.freeze({ pointsAwarded: awarded, cumulativePoints: cumulative });
      expectedTalentCumulative = cumulative;
    });

    for (const row of nodeRows) {
      const id = String(row.node_id || '').trim();
      const classId = String(row.class_id || '').trim();
      const branchId = String(row.branch_id || '').trim();
      const maxRank = integer(row.max_rank), cost = integer(row.skill_point_cost);
      const mastery = integer(row.required_mastery_level);
      const prereqId = String(row.prerequisite_node_id || '').trim();
      const prereqRank = integer(row.prerequisite_rank);
      const nodeType = String(row.node_type || '').trim();
      if (!id || nodes[id] || !classes[classId] || !BRANCHES.has(branchId) ||
          !NODE_TYPES.has(nodeType) || maxRank < 1 || maxRank > 5 ||
          cost < 1 || cost > 10 || mastery < 1 || mastery > 100 ||
          (nodeType === 'ultimate' && maxRank !== 1) ||
          (prereqId && prereqRank < 1)) {
        throw new Error('skill_tree.csv 節點定義無效或重複：' + (id || 'empty'));
      }
      const node = Object.freeze({
        id, classId, branchId, name: String(row.node_name || id), type: nodeType,
        maxRank, pointCost: cost, requiredMasteryLevel: mastery,
        prerequisiteNodeId: prereqId || null, prerequisiteRank: prereqId ? prereqRank : 0,
        skillId: String(row.skill_id || '').trim() || null,
        effectId: String(row.effect_id || '').trim() || null,
        exclusiveGroup: String(row.exclusive_group || '').trim() || null,
        sortOrder: integer(row.sort_order), description: String(row.description || '')
      });
      nodes[id] = node;
      nodesByClass[classId].push(node);
    }
    if (Object.keys(nodes).length !== 208) throw new Error('skill_tree.csv 必須定義 208 個節點');

    for (const node of Object.values(nodes)) {
      if (node.prerequisiteNodeId) {
        const parent = nodes[node.prerequisiteNodeId];
        if (!parent || parent.classId !== node.classId || node.prerequisiteRank > parent.maxRank) {
          throw new Error('技能節點前置條件無效：' + node.id);
        }
      }
    }
    // Detect dependency cycles independently for every node.
    const visiting = new Set(), visited = new Set();
    function visit(id) {
      if (visiting.has(id)) throw new Error('技能樹前置關係存在循環：' + id);
      if (visited.has(id)) return;
      visiting.add(id);
      const parent = nodes[id].prerequisiteNodeId;
      if (parent) visit(parent);
      visiting.delete(id);
      visited.add(id);
    }
    Object.keys(nodes).forEach(visit);

    for (const classId of Object.keys(classes)) {
      const classNodes = nodesByClass[classId];
      const ids = new Set(classNodes.map(node => node.id));
      if (classNodes.length !== 26) throw new Error('每個職業必須有 26 個技能節點：' + classId);
      for (const branch of ['a', 'b']) {
        const branchNodes = classNodes.filter(node => node.branchId === branch).sort((a, b) => a.sortOrder - b.sortOrder);
        const coreRoot = classNodes.find(node => node.branchId === 'core' && node.sortOrder === 8);
        if (branchNodes.length !== 9 || !coreRoot || branchNodes[0].prerequisiteNodeId !== coreRoot.id ||
            branchNodes[8].type !== 'ultimate') {
          throw new Error('職業分支結構無效：' + classId + '/' + branch);
        }
      }
      const coreNodes = classNodes.filter(node => node.branchId === 'core');
      if (coreNodes.length !== 8 || coreNodes.some(node => node.type === 'ultimate')) {
        throw new Error('職業核心節點數量無效：' + classId);
      }
      const ultimates = classNodes.filter(node => node.type === 'ultimate');
      if (ultimates.length !== 2 || !ultimates[0].exclusiveGroup ||
          ultimates[0].exclusiveGroup !== ultimates[1].exclusiveGroup) {
        throw new Error('職業終極技能互斥設定無效：' + classId);
      }
      if (classNodes.some(node => node.prerequisiteNodeId && !ids.has(node.prerequisiteNodeId))) {
        throw new Error('職業技能樹存在跨職業前置節點：' + classId);
      }
    }

    for (const row of talentRows) {
      const id = String(row.talent_id || '').trim();
      const characterId = String(row.character_id || '').trim();
      const branchId = String(row.branch_id || '').trim();
      const maxRank = integer(row.max_rank), cost = integer(row.point_cost);
      const requiredLevel = integer(row.required_character_level);
      const prereqId = String(row.prerequisite_talent_id || '').trim();
      const prereqRank = integer(row.prerequisite_rank);
      if (!id || talents[id] || !characterIds.has(characterId) ||
          !['a', 'b'].includes(branchId) || row.talent_type !== 'passive' ||
          maxRank < 1 || maxRank > 5 || cost < 1 || cost > 10 ||
          requiredLevel < 1 || requiredLevel > 200 || (prereqId && prereqRank < 1)) {
        throw new Error('character_talents.csv 天賦定義無效或重複：' + (id || 'empty'));
      }
      const talent = Object.freeze({
        id, characterId, branchId, name: String(row.talent_name || id),
        maxRank, pointCost: cost, requiredCharacterLevel: requiredLevel,
        prerequisiteTalentId: prereqId || null, prerequisiteRank: prereqId ? prereqRank : 0,
        effectId: String(row.effect_id || '').trim() || null,
        description: String(row.description || ''), sortOrder: integer(row.sort_order)
      });
      talents[id] = talent;
      (talentsByCharacter[characterId] ||= []).push(talent);
    }
    if (Object.keys(talents).length !== 64) throw new Error('character_talents.csv 必須定義 64 個角色天賦節點');
    for (const talent of Object.values(talents)) {
      if (talent.prerequisiteTalentId) {
        const parent = talents[talent.prerequisiteTalentId];
        if (!parent || parent.characterId !== talent.characterId || parent.branchId !== talent.branchId ||
            talent.prerequisiteRank > parent.maxRank) {
          throw new Error('角色天賦前置條件無效：' + talent.id);
        }
      }
    }

    // Index learned-skill candidates once; save validation may run repeatedly during load and recovery.
    const activeSkillNodesByClass = Object.create(null);
    for (const classId of Object.keys(classes)) {
      const bySkillId = Object.create(null);
      for (const node of nodesByClass[classId]) {
        if (!['active', 'chain', 'ultimate'].includes(node.type) || !node.skillId) continue;
        (bySkillId[node.skillId] ||= []).push(node);
      }
      activeSkillNodesByClass[classId] = bySkillId;
    }

    function createProgress(characterId, activeClassId) {
      const selectedCharacter = characterIds.has(characterId) ? characterId : null;
      if (!selectedCharacter) throw new Error('建立技能進度時必須提供有效角色 ID。');
      const selectedClass = classes[activeClassId] ? activeClassId : null;
      const classProgress = Object.create(null);
      Object.keys(classes).forEach(id => {
        classProgress[id] = {
          masteryLevel: 1, masteryExp: 0, skillPoints: 0, nodeRanks: {},
          builds: [
            { buildId: 'build_1', name: '配置一', activeSkills: [], activeSkillsConfigured: false, passiveSkills: [] },
            { buildId: 'build_2', name: '配置二', activeSkills: [], activeSkillsConfigured: false, passiveSkills: [] }
          ],
          activeBuildId: 'build_1'
        };
      });
      return {
        schemaVersion: 1, characterId: selectedCharacter, activeClassId: selectedClass, classProgress,
        characterTalentProgress: { characterId: selectedCharacter, points: 0, earnedPoints: 0, nodeRanks: {} }
      };
    }

    function cloneProgress(progress) {
      return JSON.parse(JSON.stringify(progress));
    }

    function investedCost(classId, nodeRanks = {}) {
      return Object.entries(nodeRanks).reduce((sum, [id, rank]) => {
        const node = nodes[id];
        if (!node || node.classId !== classId) return sum;
        return sum + integer(rank) * node.pointCost;
      }, 0);
    }

    // Legacy saves could contain both branches because only ultimate nodes were mutually exclusive.
    // Refund all specialization investments while preserving core investments and mastery progress.
    function migrateMixedSpecialization(classId, source) {
      if (!source || typeof source !== 'object' || !source.nodeRanks) return source;
      const branches = new Set(Object.entries(source.nodeRanks).filter(([id, rank]) => {
        const node = nodes[id];
        return rank > 0 && node && node.classId === classId && (node.branchId === 'a' || node.branchId === 'b');
      }).map(([id]) => nodes[id].branchId));
      if (branches.size < 2) return source;
      const next = JSON.parse(JSON.stringify(source));
      let refunded = 0;
      for (const [id, rank] of Object.entries(next.nodeRanks)) {
        const node = nodes[id];
        if (node && node.classId === classId && (node.branchId === 'a' || node.branchId === 'b')) {
          refunded += integer(rank) * node.pointCost;
          delete next.nodeRanks[id];
        }
      }
      next.skillPoints = integer(next.skillPoints) + refunded;
      if (Array.isArray(next.builds)) {
        for (const build of next.builds) {
          if (!build || typeof build !== 'object') continue;
          build.activeSkills = (Array.isArray(build.activeSkills) ? build.activeSkills : []).filter(skillId =>
            !(activeSkillNodesByClass[classId][skillId] || []).some(node => node.branchId === 'a' || node.branchId === 'b'));
          build.passiveSkills = (Array.isArray(build.passiveSkills) ? build.passiveSkills : []).filter(nodeId =>
            !nodes[nodeId] || nodes[nodeId].branchId === 'core');
          if (!build.activeSkills.length) build.activeSkillsConfigured = false;
        }
      }
      return next;
    }

    function validateClassProgress(classId, data) {
      if (!classes[classId] || !data || typeof data !== 'object' || Array.isArray(data)) return '職業進度格式無效：' + classId;
      const level = integer(data.masteryLevel, -1), exp = integer(data.masteryExp, -1), points = integer(data.skillPoints, -1);
      if (level < 1 || level > classes[classId].masteryCap || exp < 0 ||
          (level === classes[classId].masteryCap ? exp !== 0 : exp >= masteryProgression[level].expRequired) ||
          points < 0 || points + investedCost(classId, data.nodeRanks || {}) !== (level - 1) * classes[classId].skillPointsPerLevel) {
        return '職業熟練度或技能點總量不一致：' + classId;
      }
      const ranks = data.nodeRanks || {};
      if (!ranks || typeof ranks !== 'object' || Array.isArray(ranks)) return '技能節點投資格式無效：' + classId;
      for (const [nodeId, rankValue] of Object.entries(ranks)) {
        const node = nodes[nodeId], rank = integer(rankValue, -1);
        if (!node || node.classId !== classId || rank < 1 || rank > node.maxRank ||
            level < node.requiredMasteryLevel) return '技能節點投資無效：' + nodeId;
        if (node.prerequisiteNodeId && integer(ranks[node.prerequisiteNodeId]) < node.prerequisiteRank) {
          return '技能節點缺少前置條件：' + nodeId;
        }
      }
      const groups = new Set();
      const investedBranches = new Set();
      for (const [nodeId, rank] of Object.entries(ranks)) {
        const node = nodes[nodeId];
        if (rank > 0 && (node.branchId === 'a' || node.branchId === 'b')) investedBranches.add(node.branchId);
        if (rank > 0 && node.exclusiveGroup) {
          if (groups.has(node.exclusiveGroup)) return '互斥技能節點不可同時投資：' + node.exclusiveGroup;
          groups.add(node.exclusiveGroup);
        }
      }
      if (investedBranches.size > 1) return 'A/B 專精分支不可同時投資：' + classId;
      if (!Array.isArray(data.builds) || data.builds.length !== 2 ||
          !['build_1', 'build_2'].every(id => data.builds.some(build => build && build.buildId === id)) ||
          !data.builds.some(build => build && build.buildId === data.activeBuildId)) {
        return '職業 Build 配置結構無效：' + classId;
      }
      for (const build of data.builds) {
        if (typeof build.name !== 'string' || typeof build.activeSkillsConfigured !== 'boolean' ||
            !Array.isArray(build.activeSkills) || !Array.isArray(build.passiveSkills)) {
          return '職業 Build 欄位格式無效：' + classId + '/' + build.buildId;
        }
        if (new Set(build.activeSkills).size !== build.activeSkills.length ||
            build.activeSkills.some(skillId => {
              if (typeof skillId !== 'string') return true;
              const candidates = activeSkillNodesByClass[classId][skillId];
              return !candidates || !candidates.some(node => integer(ranks[node.id]) > 0);
            })) {
          return 'Build 包含重複、未解鎖或不屬於該職業的主動技能：' + classId + '/' + build.buildId;
        }
        if (new Set(build.passiveSkills).size !== build.passiveSkills.length ||
            build.passiveSkills.some(nodeId => typeof nodeId !== 'string' ||
              !nodes[nodeId] || nodes[nodeId].classId !== classId || nodes[nodeId].type !== 'passive' ||
              integer(ranks[nodeId]) < 1)) {
          return 'Build 包含無效或未解鎖的被動技能：' + classId + '/' + build.buildId;
        }
      }
      return true;
    }

    function investedTalentCost(nodeRanks = {}) {
      return Object.entries(nodeRanks).reduce((sum, [id, rank]) => {
        const talent = talents[id];
        return talent ? sum + integer(rank) * talent.pointCost : sum;
      }, 0);
    }

    function normalizeTalentProgress(savedTalent, characterId, characterLevel) {
      if (!savedTalent || typeof savedTalent !== 'object' || Array.isArray(savedTalent)) return savedTalent;
      const next = JSON.parse(JSON.stringify(savedTalent));
      if (!Number.isSafeInteger(next.earnedPoints)) {
        const level = Math.max(1, Math.min(200, integer(characterLevel, 1)));
        const totalEarned = talentProgression[level].cumulativePoints;
        const spent = investedTalentCost(next.nodeRanks || {});
        next.earnedPoints = totalEarned;
        next.points = Math.max(integer(next.points), totalEarned - spent, 0);
      }
      return next;
    }

    function validateProgress(progress) {
      if (!progress || typeof progress !== 'object' || progress.schemaVersion !== 1 ||
          !characterIds.has(progress.characterId) ||
          (progress.activeClassId !== null && !classes[progress.activeClassId]) || !progress.classProgress ||
          typeof progress.classProgress !== 'object') return '職業技能進度根結構無效。';
      for (const classId of Object.keys(classes)) {
        const result = validateClassProgress(classId, progress.classProgress[classId]);
        if (result !== true) return result;
      }
      const talentProgress = progress.characterTalentProgress;
      if (!talentProgress || talentProgress.characterId !== progress.characterId || !characterIds.has(talentProgress.characterId) ||
          !Number.isSafeInteger(talentProgress.points) || talentProgress.points < 0 ||
          !Number.isSafeInteger(talentProgress.earnedPoints) || talentProgress.earnedPoints < 0 ||
          !talentProgress.nodeRanks || typeof talentProgress.nodeRanks !== 'object' ||
          Array.isArray(talentProgress.nodeRanks) ||
          talentProgress.points + investedTalentCost(talentProgress.nodeRanks) !== talentProgress.earnedPoints) return '角色天賦進度格式無效。';
      for (const [talentId, rankValue] of Object.entries(talentProgress.nodeRanks)) {
        const talent = talents[talentId], rank = integer(rankValue, -1);
        if (!talent || talent.characterId !== talentProgress.characterId ||
            rank < 1 || rank > talent.maxRank) return '角色天賦節點投資無效：' + talentId;
        if (talent.prerequisiteTalentId &&
            integer(talentProgress.nodeRanks[talent.prerequisiteTalentId]) < talent.prerequisiteRank) {
          return '角色天賦缺少前置條件：' + talentId;
        }
      }
      return true;
    }

    function normalizeProgress(saved, characterId, characterLevel = 1) {
      const fresh = createProgress(characterId);
      const currentLevel = Math.max(1, Math.min(200, integer(characterLevel, 1)));
      const baselineTalentPoints = talentProgression[currentLevel].cumulativePoints;
      fresh.characterTalentProgress.points = baselineTalentPoints;
      fresh.characterTalentProgress.earnedPoints = baselineTalentPoints;
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return fresh;
      if (saved && saved.characterId === characterId) {
        const candidate = cloneProgress(saved);
        if (candidate.classProgress && typeof candidate.classProgress === 'object') {
          for (const classId of Object.keys(classes)) {
            candidate.classProgress[classId] = migrateMixedSpecialization(classId, candidate.classProgress[classId]);
          }
        }
        candidate.characterTalentProgress = normalizeTalentProgress(candidate.characterTalentProgress, characterId, characterLevel);
        if (validateProgress(candidate) === true) return candidate;
      }
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return fresh;

      // Keep the playable state safe, but never silently discard an invalid save.
      // The original payload remains attached to the normalized progress so it
      // survives subsequent local saves and can be recovered by a later tool.
      let originalProgress = saved;
      if (saved.recovery && saved.recovery.originalProgress &&
          typeof saved.recovery.originalProgress === 'object') {
        originalProgress = saved.recovery.originalProgress;
      }
      let preserved;
      try {
        preserved = JSON.parse(JSON.stringify(originalProgress));
      } catch (_) {
        preserved = null;
      }
      const validation = saved.characterId === characterId
        ? validateProgress(saved)
        : '存檔角色 ID 與目前角色不符。';
      fresh.recovery = {
        schemaVersion: 1,
        reason: typeof validation === 'string' ? validation : '職業進度角色 ID 不符。',
        originalProgress: preserved
      };
      return fresh;
    }

    function restoreRecovery(progress, characterId, characterLevel = 1) {
      const recovery = progress && progress.recovery;
      const original = recovery && recovery.originalProgress;
      if (!original || typeof original !== 'object' || Array.isArray(original)) {
        return { ok: false, reason: '找不到可復原的原始職業進度。' };
      }
      if (original.characterId !== characterId || !characterIds.has(characterId)) {
        return { ok: false, reason: '原始存檔角色與目前角色不符，不能復原。' };
      }

      // Salvage each independently valid class record; never reintroduce invalid data.
      const restored = createProgress(characterId);
      const skippedSections = [];
      for (const classId of Object.keys(classes)) {
        const classData = migrateMixedSpecialization(classId, original.classProgress && original.classProgress[classId]);
        if (validateClassProgress(classId, classData) === true) {
          restored.classProgress[classId] = JSON.parse(JSON.stringify(classData));
        } else {
          skippedSections.push('職業：' + classes[classId].name);
        }
      }
      if (classes[original.activeClassId]) restored.activeClassId = original.activeClassId;
      else if (original.activeClassId !== null) skippedSections.push('已選職業');

      const candidateTalent = cloneProgress(restored);
      candidateTalent.characterTalentProgress = normalizeTalentProgress(original.characterTalentProgress, characterId, characterLevel);
      if (validateProgress(candidateTalent) === true) {
        restored.characterTalentProgress = JSON.parse(JSON.stringify(original.characterTalentProgress));
      } else {
        skippedSections.push('角色天賦');
      }

      if (skippedSections.length) {
        restored.recovery = {
          schemaVersion: 1,
          reason: '已復原可通過驗證的部分；部分資料仍有異常，請確認後再放棄復原紀錄。',
          originalProgress: JSON.parse(JSON.stringify(original)),
          skippedSections
        };
      }
      return {
        ok: true, progress: restored, partial: skippedSections.length > 0,
        recoveredClassIds: Object.keys(classes).filter(id =>
          validateClassProgress(id, original.classProgress && original.classProgress[id]) === true),
        skippedSections
      };
    }

    function discardRecovery(progress) {
      if (!progress || typeof progress !== 'object' || !progress.recovery) {
        return { ok: false, reason: '目前沒有待處理的復原資料。' };
      }
      const next = cloneProgress(progress);
      delete next.recovery;
      return { ok: true, progress: next };
    }

    function setActiveClass(progress, classId) {
      if (!classes[classId]) return { ok: false, reason: '職業不存在。' };
      if (!progress || !classes[progress.activeClassId] && progress.activeClassId !== null) {
        return { ok: false, reason: '目前職業進度無效。' };
      }
      if (progress.activeClassId && progress.activeClassId !== classId) {
        return { ok: false, reason: '職業已選定，無法更改。' };
      }
      const next = cloneProgress(progress);
      next.activeClassId = classId;
      return { ok: true, progress: next };
    }

    function masteryExpRequired(level) {
      if (!Number.isInteger(level) || level < 1 || level > 100) return 0;
      return masteryProgression[level].expRequired;
    }

    function applyMasteryExperience(progress, classId, amount, characterLevel = 1) {
      if (!classes[classId]) return { ok: false, reason: '職業不存在。' };
      if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, reason: '熟練度經驗必須是正整數。' };
      const next = cloneProgress(progress), data = next.classProgress[classId];
      const levelCap = Math.max(1, Math.min(classes[classId].masteryCap, integer(characterLevel, 1)));
      if (!data || data.masteryLevel >= levelCap) {
        return { ok: false, reason: '職業熟練度不可超過角色等級。' };
      }
      let remaining = amount, levelsGained = 0;
      while (remaining > 0 && data.masteryLevel < levelCap) {
        const required = masteryExpRequired(data.masteryLevel);
        const total = data.masteryExp + remaining;
        if (total < required) {
          data.masteryExp = total;
          remaining = 0;
        } else {
          remaining = total - required;
          data.masteryExp = 0;
          data.masteryLevel += 1;
          data.skillPoints += classes[classId].skillPointsPerLevel;
          levelsGained += 1;
        }
      }
      if (data.masteryLevel >= levelCap) data.masteryExp = 0;
      return {
        ok: true, progress: next, expGained: amount, levelsGained,
        masteryLevel: data.masteryLevel, masteryExp: data.masteryExp,
        expRequired: masteryExpRequired(data.masteryLevel), skillPoints: data.skillPoints
      };
    }

    function grantMasteryLevel(progress, classId, characterLevel = 1) {
      if (!classes[classId]) return { ok: false, reason: '職業不存在。' };
      const next = cloneProgress(progress), data = next.classProgress[classId];
      const levelCap = Math.max(1, Math.min(classes[classId].masteryCap, integer(characterLevel, 1)));
      if (!data || data.masteryLevel >= levelCap) return { ok: false, reason: '職業熟練度不可超過角色等級。' };
      data.masteryLevel += 1;
      data.masteryExp = 0;
      data.skillPoints += classes[classId].skillPointsPerLevel;
      return { ok: true, progress: next, masteryLevel: data.masteryLevel, skillPoints: data.skillPoints };
    }

    function canInvest(progress, classId, nodeId) {
      const node = nodes[nodeId], data = progress && progress.classProgress && progress.classProgress[classId];
      if (!node || node.classId !== classId || !data) return { ok: false, reason: '技能節點或職業進度不存在。' };
      const currentRank = integer(data.nodeRanks[nodeId]);
      if (currentRank >= node.maxRank) return { ok: false, reason: '技能節點已達最高階。' };
      if (data.masteryLevel < node.requiredMasteryLevel) return { ok: false, reason: '職業熟練度不足。' };
      if (data.skillPoints < node.pointCost) return { ok: false, reason: '職業技能點不足。' };
      if (node.prerequisiteNodeId && integer(data.nodeRanks[node.prerequisiteNodeId]) < node.prerequisiteRank) {
        return { ok: false, reason: '尚未滿足前置技能節點。' };
      }
      if (node.branchId === 'a' || node.branchId === 'b') {
        const oppositeBranch = node.branchId === 'a' ? 'b' : 'a';
        const hasOppositeBranch = Object.entries(data.nodeRanks).some(([id, rank]) =>
          rank > 0 && nodes[id] && nodes[id].classId === classId && nodes[id].branchId === oppositeBranch);
        if (hasOppositeBranch) {
          return { ok: false, reason: '已選擇另一條專精分支；A/B 專精必須互斥，請先重置職業技能樹。' };
        }
      }
      if (node.exclusiveGroup && Object.entries(data.nodeRanks).some(([id, rank]) =>
        rank > 0 && nodes[id] && nodes[id].exclusiveGroup === node.exclusiveGroup && id !== nodeId)) {
        return { ok: false, reason: '已選擇互斥的終極技能。' };
      }
      return { ok: true, node, currentRank };
    }

    function investNode(progress, classId, nodeId) {
      const check = canInvest(progress, classId, nodeId);
      if (!check.ok) return check;
      const next = cloneProgress(progress), data = next.classProgress[classId];
      data.skillPoints -= check.node.pointCost;
      data.nodeRanks[nodeId] = check.currentRank + 1;
      return { ok: true, progress: next, rank: data.nodeRanks[nodeId], skillPoints: data.skillPoints };
    }

    function resetClassTree(progress, classId) {
      if (!classes[classId] || !progress.classProgress[classId]) return { ok: false, reason: '職業不存在。' };
      const next = cloneProgress(progress), data = next.classProgress[classId];
      const refunded = investedCost(classId, data.nodeRanks);
      data.skillPoints += refunded;
      data.nodeRanks = {};
      data.builds.forEach(build => { build.activeSkills = []; build.activeSkillsConfigured = false; build.passiveSkills = []; });
      return { ok: true, progress: next, refunded, skillPoints: data.skillPoints };
    }

    function setActiveBuild(progress, classId, buildId) {
      const data = progress && progress.classProgress && progress.classProgress[classId];
      if (!classes[classId] || !data || !['build_1', 'build_2'].includes(buildId) ||
          !data.builds.some(build => build && build.buildId === buildId)) {
        return { ok: false, reason: '指定的職業 Build 不存在。' };
      }
      const next = cloneProgress(progress);
      next.classProgress[classId].activeBuildId = buildId;
      return { ok: true, progress: next, activeBuildId: buildId };
    }

    function toggleBuildPassive(progress, classId, nodeId) {
      const node = nodes[nodeId], data = progress && progress.classProgress && progress.classProgress[classId];
      if (!classes[classId] || !data || !node || node.classId !== classId || node.type !== 'passive' ||
          integer(data.nodeRanks[nodeId]) < 1) {
        return { ok: false, reason: '只能配置已投資的本職業被動技能。' };
      }
      const next = cloneProgress(progress), nextData = next.classProgress[classId];
      const build = nextData.builds.find(item => item && item.buildId === nextData.activeBuildId);
      if (!build) return { ok: false, reason: '目前啟用的 Build 不存在。' };
      const index = build.passiveSkills.indexOf(nodeId);
      if (index >= 0) build.passiveSkills.splice(index, 1);
      else build.passiveSkills.push(nodeId);
      return { ok: true, progress: next, enabled: index < 0, buildId: build.buildId };
    }

    function canInvestTalent(progress, characterLevel, talentId) {
      const talent = talents[talentId], current = progress && progress.characterTalentProgress;
      if (!talent || !current || talent.characterId !== current.characterId) return { ok: false, reason: '角色天賦不存在或角色不符。' };
      const rank = integer(current.nodeRanks[talentId]);
      if (rank >= talent.maxRank) return { ok: false, reason: '角色天賦已達最高階。' };
      if (integer(characterLevel) < talent.requiredCharacterLevel) return { ok: false, reason: '角色等級不足。' };
      if (current.points < talent.pointCost) return { ok: false, reason: '角色天賦點不足。' };
      if (talent.prerequisiteTalentId && integer(current.nodeRanks[talent.prerequisiteTalentId]) < talent.prerequisiteRank) {
        return { ok: false, reason: '尚未滿足前置天賦。' };
      }
      return { ok: true, talent, rank };
    }

    function investTalent(progress, characterLevel, talentId) {
      const check = canInvestTalent(progress, characterLevel, talentId);
      if (!check.ok) return check;
      const next = cloneProgress(progress), data = next.characterTalentProgress;
      data.points -= check.talent.pointCost;
      data.nodeRanks[talentId] = check.rank + 1;
      return { ok: true, progress: next, rank: check.rank + 1, points: data.points };
    }

    function grantTalentPoints(progress, characterLevel) {
      const level = integer(characterLevel, -1);
      if (!progress || !progress.characterTalentProgress || level < 1 || level > 200) {
        return { ok: false, reason: '角色等級或天賦進度無效。' };
      }
      const data = progress.characterTalentProgress;
      const targetEarned = talentProgression[level].cumulativePoints;
      const alreadyEarned = integer(data.earnedPoints, -1);
      if (alreadyEarned < 0 || data.points + investedTalentCost(data.nodeRanks) !== alreadyEarned) {
        return { ok: false, reason: '天賦點數帳目不一致。' };
      }
      if (targetEarned <= alreadyEarned) return { ok: true, progress: cloneProgress(progress), pointsGranted: 0, points: data.points };
      const next = cloneProgress(progress), nextData = next.characterTalentProgress;
      const granted = targetEarned - alreadyEarned;
      nextData.points += granted;
      nextData.earnedPoints = targetEarned;
      return { ok: true, progress: next, pointsGranted: granted, points: nextData.points };
    }

    function resetTalentTree(progress) {
      const data = progress && progress.characterTalentProgress;
      if (!data || !characterIds.has(data.characterId)) return { ok: false, reason: '角色天賦進度不存在。' };
      const refunded = investedTalentCost(data.nodeRanks);
      const next = cloneProgress(progress);
      next.characterTalentProgress.points += refunded;
      next.characterTalentProgress.nodeRanks = {};
      return { ok: true, progress: next, refunded, points: next.characterTalentProgress.points };
    }

    return Object.freeze({
      classes: Object.freeze(classes), nodes: Object.freeze(nodes), talents: Object.freeze(talents),
      nodesByClass: Object.freeze(nodesByClass), talentsByCharacter: Object.freeze(talentsByCharacter),
      createProgress, normalizeProgress, validateProgress, validateClassProgress, restoreRecovery, discardRecovery, setActiveClass, grantMasteryLevel,
      masteryExpRequired, applyMasteryExperience, masteryProgression: Object.freeze(masteryProgression), talentProgression: Object.freeze(talentProgression),
      canInvest, investNode, resetClassTree, setActiveBuild, toggleBuildPassive, canInvestTalent, investTalent, grantTalentPoints, resetTalentTree, investedCost
    });
  }

  root.TalesWeaverSkillTreeSystem = Object.freeze({ create });
})(window);
