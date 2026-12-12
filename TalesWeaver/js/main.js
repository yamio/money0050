// TalesWeaver - extracted game logic from TalesWeaver_第二階段_擴充版.html
// Phase 0: behavior-preserving extraction. Logic is intentionally kept together
// until each subsystem can be separated and regression-tested safely.

(async function () {
      'use strict';
      const SAVE_KEY = 'talesweaver_idle_prototype_v1';
      const SAVE_BACKUP_KEY = SAVE_KEY + '_backup';
      const SAVE_VERSION = 2;
      const MAX_OFFLINE_MS = 8 * 60 * 60 * 1000;
      // CSV 共用解析器：支援雙引號欄位、欄位內逗號與 BOM。
      function parseCSV(text) {
        const input = String(text || '').replace(/^\uFEFF/, '');
        const rows = [];
        let row = [], field = '', quoted = false;
        for (let i = 0; i < input.length; i++) {
          const ch = input[i];
          if (quoted) {
            if (ch === '"' && input[i + 1] === '"') { field += '"'; i++; }
            else if (ch === '"') quoted = false;
            else field += ch;
          } else if (ch === '"' && field === '') quoted = true;
          else if (ch === ',') { row.push(field); field = ''; }
          else if (ch === '\n') {
            row.push(field.replace(/\r$/, ''));
            if (row.some(value => value !== '')) rows.push(row);
            row = [];
            field = '';
          } else field += ch;
        }
        if (field !== '' || row.length) {
          row.push(field.replace(/\r$/, ''));
          if (row.some(value => value !== '')) rows.push(row);
        }
        if (rows.length < 2) throw new Error('CSV 沒有資料列');
        const headers = rows.shift().map(value => value.trim());
        return rows.map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])));
      }
      async function loadCSV(fileName) {
        const response = await fetch('./database/' + fileName, { cache: 'no-cache' });
        if (!response.ok) throw new Error(fileName + ' 載入失敗：HTTP ' + response.status);
        return parseCSV(await response.text());
      }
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
      const [characters, monsterRows, questRows, recipeRows, achievementRows] = await Promise.all([
        loadCharacters(),
        loadCSV('monsters.csv'),
        loadCSV('quests.csv'),
        loadCSV('recipes.csv'),
        loadCSV('achievements.csv')
      ]);
      const monstersById = Object.fromEntries(monsterRows.map(row => [row.monster_id, row]));
      const maps = [
        { id: 'crandia1', name: '克蘭迪平原1', image: 'crandia-plain-1.gif', requirement: 1, foes: [
          { name: '果凍雞', level: 1, hp: 110, dex: 1, agi: 1, atk: 2, exp: 10, gold: 4, drop: '果凍', image: 'jelly-chicken.gif' },
          { name: '綠葉果凍雞', level: 2, hp: 95, dex: 2, agi: 2, atk: 2, exp: 13, gold: 5, drop: '果凍葉', image: 'green-leaf-jelly-chicken.gif' },
          { name: '布布', level: 4, hp: 255, dex: 4, agi: 4, atk: 4, exp: 24, gold: 8, drop: '布布的殼', image: 'bubu.gif' },
          { name: '咕嚕咕布布', level: 4, hp: 200, dex: 5, agi: 6, atk: 4, exp: 24, gold: 8, drop: '布布的頭巾', image: 'gulugubu.gif' },
          { name: '黑貓', level: 6, hp: 40, dex: 6, agi: 6, atk: 5, exp: 16, gold: 7, drop: '黑貓蝴蝶結', image: 'black-cat.gif' },
          { name: '蠍子', level: 7, hp: 550, dex: 7, agi: 7, atk: 6, exp: 34, gold: 11, drop: '蠍殼', image: 'scorpion.gif' }
        ] },
        { id: 'crandia12', name: '克蘭迪平原1-2', image: 'crandia-plain-1-2.gif', requirement: 5, foes: [
          { name: '果子樹', level: 1, hp: 500, dex: 1, agi: 1, atk: 2, exp: 12, gold: 4, drop: '果子', image: 'fruit-tree.gif' },
          { name: '嘟嘟', level: 5, hp: 300, dex: 6, agi: 6, atk: 5, exp: 30, gold: 10, drop: '羽毛', image: 'dudu.gif' },
          { name: '黑貓', level: 6, hp: 40, dex: 6, agi: 6, atk: 5, exp: 16, gold: 7, drop: '黑貓蝴蝶結', image: 'black-cat.gif' },
          { name: '紅貓', level: 12, hp: 1755, dex: 5, agi: 5, atk: 9, exp: 52, gold: 18, drop: '紅貓蝴蝶結', image: 'red-cat.gif' },
          { name: '鴨戰士', level: 10, hp: 1430, dex: 5, agi: 5, atk: 8, exp: 44, gold: 16, drop: '鴨戰士的羽毛', image: 'duck-warrior.gif' },
          { name: '蠍子', level: 7, hp: 550, dex: 7, agi: 7, atk: 6, exp: 34, gold: 11, drop: '蠍殼', image: 'scorpion.gif' }
        ] },
        { id: 'crandia13', name: '克蘭迪平原1-3', image: 'crandia-plain-1-3.gif', requirement: 10, foes: [
          { name: '綠葉毒果凍雞', level: 9, hp: 800, dex: 5, agi: 9, atk: 7, exp: 38, gold: 13, drop: '毒果凍葉', image: 'green-poison-jelly-chicken.gif' },
          { name: '黑貓', level: 6, hp: 40, dex: 6, agi: 6, atk: 5, exp: 16, gold: 7, drop: '黑貓蝴蝶結', image: 'black-cat.gif' },
          { name: '庫洛米濃', level: 11, hp: 1560, dex: 9, agi: 16, atk: 9, exp: 48, gold: 17, drop: '庫洛米濃的毛', image: 'kuromino.gif' },
          { name: '明庫斯', level: 11, hp: 1200, dex: 9, agi: 18, atk: 9, exp: 48, gold: 17, drop: '明庫斯的毛', image: 'mingkus.gif' },
          { name: '千年樹精', level: 10, hp: 1365, dex: 5, agi: 5, atk: 8, exp: 44, gold: 16, drop: '樹精嫩芽', image: 'millennium-tree-spirit.gif' },
          { name: '羅克貝克', level: 14, hp: 2015, dex: 10, agi: 5, atk: 11, exp: 62, gold: 21, drop: '羅克貝克的羽毛', image: 'rockbeak.gif' },
          { name: '毒蠍', level: 17, hp: 2150, dex: 10, agi: 5, atk: 13, exp: 75, gold: 25, drop: '毒蠍尾', image: 'poison-scorpion.gif' }
        ] }
        ,{ id: 'mistwood', name: '霧影森林', image: 'crandia-plain-1-3.gif', requirement: 18, foes: [
          { name: '霧林幼狼', level: 18, hp: 5200, dex: 16, agi: 18, atk: 38, exp: 160, gold: 35, drop: '森林精華', image: 'black-cat.gif' },
          { name: '苔甲菇怪', level: 19, hp: 6100, dex: 14, agi: 12, atk: 42, exp: 175, gold: 38, drop: '苔甲孢子', image: 'green-poison-jelly-chicken.gif' },
          { name: '月影妖精', level: 21, hp: 5700, dex: 22, agi: 24, atk: 45, exp: 195, gold: 42, drop: '月光粉塵', image: 'kuromino.gif' },
          { name: '古藤守衛', level: 22, hp: 8200, dex: 18, agi: 10, atk: 52, exp: 220, gold: 48, drop: '古藤木芯', image: 'millennium-tree-spirit.gif' }
        ], boss: { id: 'mistwood_guardian', name: '千年古樹守衛', level: 24, hp: 24000, atk: 78, exp: 900, gold: 260, drop: '首領核心', image: 'millennium-tree-spirit.gif' } },
        { id: 'crystalcave', name: '水晶洞窟', image: 'crandia-plain-1-2.gif', requirement: 25, foes: [
          { name: '晶殼蟲', level: 25, hp: 10500, dex: 20, agi: 16, atk: 68, exp: 290, gold: 55, drop: '水晶碎片', image: 'scorpion.gif' },
          { name: '洞窟蝙蝠', level: 27, hp: 9800, dex: 25, agi: 29, atk: 72, exp: 320, gold: 60, drop: '蝙蝠翼膜', image: 'black-cat.gif' },
          { name: '晶化魔偶', level: 28, hp: 14800, dex: 18, agi: 12, atk: 80, exp: 355, gold: 68, drop: '魔偶齒輪', image: 'bubu.gif' },
          { name: '深層水晶獸', level: 30, hp: 16500, dex: 22, agi: 18, atk: 88, exp: 390, gold: 75, drop: '純淨晶核', image: 'poison-scorpion.gif' }
        ], boss: { id: 'crystal_colossus', name: '深層晶窟魔像', level: 32, hp: 62000, atk: 120, exp: 1800, gold: 480, drop: '首領核心', image: 'bubu.gif' } },
        { id: 'emberwastes', name: '赤焰荒原', image: 'crandia-plain-1-3.gif', requirement: 35, foes: [
          { name: '焦土蜥蜴', level: 35, hp: 22500, dex: 28, agi: 22, atk: 112, exp: 520, gold: 95, drop: '熔岩礦石', image: 'scorpion.gif' },
          { name: '灰燼魔犬', level: 37, hp: 24800, dex: 31, agi: 34, atk: 120, exp: 570, gold: 105, drop: '灰燼毛皮', image: 'black-cat.gif' },
          { name: '熔火甲蟲', level: 39, hp: 31000, dex: 26, agi: 18, atk: 132, exp: 640, gold: 115, drop: '熔火甲殼', image: 'bubu.gif' },
          { name: '火山巨人', level: 40, hp: 36000, dex: 20, agi: 14, atk: 145, exp: 690, gold: 125, drop: '火山岩心', image: 'rockbeak.gif' }
        ], boss: { id: 'ember_behemoth', name: '熔核巨獸', level: 42, hp: 135000, atk: 190, exp: 3800, gold: 850, drop: '首領核心', image: 'poison-scorpion.gif' } },
        { id: 'frostvalley', name: '冰封山谷', image: 'crandia-plain-1-2.gif', requirement: 48, foes: [
          { name: '雪原獵犬', level: 48, hp: 47000, dex: 40, agi: 44, atk: 190, exp: 900, gold: 150, drop: '寒霜毛皮', image: 'black-cat.gif' },
          { name: '冰晶妖', level: 50, hp: 52000, dex: 43, agi: 38, atk: 205, exp: 980, gold: 165, drop: '冰晶粉末', image: 'kuromino.gif' },
          { name: '霜甲巨蟹', level: 52, hp: 68000, dex: 35, agi: 20, atk: 220, exp: 1080, gold: 180, drop: '霜甲碎片', image: 'scorpion.gif' },
          { name: '冰原守望者', level: 54, hp: 76000, dex: 42, agi: 28, atk: 235, exp: 1180, gold: 195, drop: '寒冰核心', image: 'millennium-tree-spirit.gif' }
        ], boss: { id: 'frost_queen', name: '永霜女王', level: 56, hp: 265000, atk: 285, exp: 6800, gold: 1350, drop: '首領核心', image: 'kuromino.gif' } },
        { id: 'ancientruins', name: '失落古代遺跡', image: 'crandia-plain-1-3.gif', requirement: 60, foes: [
          { name: '遺跡石像', level: 60, hp: 92000, dex: 45, agi: 20, atk: 285, exp: 1450, gold: 230, drop: '古代碎片', image: 'bubu.gif' },
          { name: '符文守衛', level: 62, hp: 105000, dex: 48, agi: 32, atk: 305, exp: 1580, gold: 250, drop: '符文石', image: 'rockbeak.gif' },
          { name: '封印術士', level: 64, hp: 88000, dex: 52, agi: 40, atk: 320, exp: 1660, gold: 270, drop: '封印墨水', image: 'mingkus.gif' },
          { name: '古代戰偶', level: 66, hp: 135000, dex: 43, agi: 25, atk: 345, exp: 1820, gold: 290, drop: '古代齒輪', image: 'duck-warrior.gif' }
        ], boss: { id: 'ancient_sentinel', name: '失落王陵守墓者', level: 68, hp: 520000, atk: 410, exp: 11500, gold: 2200, drop: '首領核心', image: 'rockbeak.gif' } },
        { id: 'magicrift', name: '魔力裂谷', image: 'crandia-plain-1-2.gif', requirement: 75, foes: [
          { name: '裂隙獵影', level: 75, hp: 185000, dex: 58, agi: 62, atk: 430, exp: 2450, gold: 360, drop: '裂隙精華', image: 'black-cat.gif' },
          { name: '混沌晶獸', level: 77, hp: 210000, dex: 54, agi: 45, atk: 455, exp: 2650, gold: 390, drop: '混沌晶片', image: 'poison-scorpion.gif' },
          { name: '魔力吞噬者', level: 80, hp: 235000, dex: 60, agi: 50, atk: 480, exp: 2900, gold: 420, drop: '魔力殘渣', image: 'green-poison-jelly-chicken.gif' },
          { name: '虛空巡狩者', level: 82, hp: 265000, dex: 64, agi: 55, atk: 505, exp: 3150, gold: 450, drop: '虛空核心', image: 'rockbeak.gif' }
        ], boss: { id: 'rift_watcher', name: '裂隙監視者', level: 84, hp: 920000, atk: 560, exp: 20500, gold: 3600, drop: '首領核心', image: 'green-poison-jelly-chicken.gif' } },
        { id: 'finalaltar', name: '終焉祭壇', image: 'crandia-plain-1-3.gif', requirement: 88, foes: [
          { name: '終焉侍從', level: 88, hp: 320000, dex: 68, agi: 60, atk: 590, exp: 3650, gold: 520, drop: '龍鱗碎片', image: 'duck-warrior.gif' },
          { name: '深淵翼龍', level: 91, hp: 380000, dex: 72, agi: 70, atk: 625, exp: 3950, gold: 560, drop: '龍翼膜', image: 'rockbeak.gif' },
          { name: '終末術士', level: 93, hp: 345000, dex: 75, agi: 64, atk: 650, exp: 4200, gold: 590, drop: '終末符文', image: 'mingkus.gif' },
          { name: '黑曜守衛', level: 95, hp: 455000, dex: 70, agi: 52, atk: 680, exp: 4550, gold: 620, drop: '黑曜核心', image: 'poison-scorpion.gif' }
        ], boss: { id: 'world_ender', name: '終焉巨龍', level: 99, hp: 1850000, atk: 760, exp: 50000, gold: 7500, drop: '首領核心', image: 'rockbeak.gif' } }
      ];
      // 以 monsters.csv 對應地圖魔物，讓魔物 ID、掉落物與掉落率由資料庫控制。
      maps.forEach(map => map.foes.forEach(foe => {
        const monster = monsterRows.find(row => row.name === foe.name);
        if (!monster) throw new Error('maps.csv／monsters.csv 魔物資料不一致：' + foe.name);
        foe.id = monster.monster_id;
        foe.dropItemId = String(monster.drop_item_ids || '').split(';').map(value => value.trim()).filter(Boolean)[0] || null;
        foe.dropRate = Math.max(0, Math.min(1, Number(monster.drop_rates) || 0));
      }));
      // 物品資料庫：素材售價為本原型的初版經濟設定，可在後續平衡調整。
      const itemDefinitions = {
        health_potion: { name: '生命藥水', category: '消耗品', description: '使用後恢復最大 HP 的 35%。', sellPrice: 0, sellable: false, maxStack: 99 },
        jelly: { name: '果凍', category: '素材', description: '果凍雞身上取得的黏稠素材。', sellPrice: 2, sellable: true, maxStack: 999999 },
        jelly_leaf: { name: '果凍葉', category: '素材', description: '帶有葉片紋理的果凍素材。', sellPrice: 3, sellable: true, maxStack: 999999 },
        bubu_shell: { name: '布布的殼', category: '素材', description: '布布掉落的硬質外殼。', sellPrice: 4, sellable: true, maxStack: 999999 },
        bubu_scarf: { name: '布布的頭巾', category: '素材', description: '布布掉落的頭巾。', sellPrice: 5, sellable: true, maxStack: 999999 },
        black_cat_bow: { name: '黑貓蝴蝶結', category: '素材', description: '黑貓身上取得的蝴蝶結。', sellPrice: 6, sellable: true, maxStack: 999999 },
        scorpion_shell: { name: '蠍殼', category: '素材', description: '蠍子掉落的堅硬外殼。', sellPrice: 8, sellable: true, maxStack: 999999 },
        fruit: { name: '果子', category: '素材', description: '果子樹產出的果實。', sellPrice: 3, sellable: true, maxStack: 999999 },
        feather: { name: '羽毛', category: '素材', description: '嘟嘟掉落的羽毛。', sellPrice: 4, sellable: true, maxStack: 999999 },
        red_cat_bow: { name: '紅貓蝴蝶結', category: '素材', description: '紅貓身上取得的蝴蝶結。', sellPrice: 10, sellable: true, maxStack: 999999 },
        duck_feather: { name: '鴨戰士的羽毛', category: '素材', description: '鴨戰士掉落的羽毛。', sellPrice: 9, sellable: true, maxStack: 999999 },
        poison_jelly_leaf: { name: '毒果凍葉', category: '素材', description: '帶有毒性的果凍葉。', sellPrice: 8, sellable: true, maxStack: 999999 },
        kuromino_fur: { name: '庫洛米濃的毛', category: '素材', description: '庫洛米濃掉落的毛。', sellPrice: 10, sellable: true, maxStack: 999999 },
        mingkus_fur: { name: '明庫斯的毛', category: '素材', description: '明庫斯掉落的毛。', sellPrice: 10, sellable: true, maxStack: 999999 },
        tree_spirit_bud: { name: '樹精嫩芽', category: '素材', description: '千年樹精掉落的嫩芽。', sellPrice: 9, sellable: true, maxStack: 999999 },
        rockbeak_feather: { name: '羅克貝克的羽毛', category: '素材', description: '羅克貝克掉落的羽毛。', sellPrice: 13, sellable: true, maxStack: 999999 },
        poison_scorpion_tail: { name: '毒蠍尾', category: '素材', description: '毒蠍掉落的尾刺。', sellPrice: 16, sellable: true, maxStack: 999999 },
        gear_training_blade: { name: '新手短刃', category: '武器', description: '適合初期冒險者使用的輕型短刃。', sellPrice: 18, sellable: true, maxStack: 999999, equipSlot: 'weapon', requiredLevel: 1, stats: { stab: 1, hack: 2 } },
        gear_iron_sword: { name: '鐵製長劍', category: '武器', description: '經過鍛造的長劍，能穩定提升物理攻擊。', sellPrice: 55, sellable: true, maxStack: 999999, equipSlot: 'weapon', requiredLevel: 6, stats: { stab: 3, hack: 4 } },
        gear_mage_staff: { name: '學徒法杖', category: '武器', description: '適合魔法入門者使用的法杖。', sellPrice: 70, sellable: true, maxStack: 999999, equipSlot: 'weapon', requiredLevel: 10, stats: { int: 4, mr: 2 } },
        gear_cloth_band: { name: '旅人頭巾', category: '頭部', description: '輕便的頭部防具。', sellPrice: 15, sellable: true, maxStack: 999999, equipSlot: 'head', requiredLevel: 1, stats: { def: 1 } },
        gear_leather_cap: { name: '皮革帽', category: '頭部', description: '具有基本防護能力的皮帽。', sellPrice: 40, sellable: true, maxStack: 999999, equipSlot: 'head', requiredLevel: 6, stats: { def: 2, mr: 1 } },
        gear_scout_hood: { name: '斥候兜帽', category: '頭部', description: '不妨礙視線與行動的輕型兜帽。', sellPrice: 60, sellable: true, maxStack: 999999, equipSlot: 'head', requiredLevel: 10, stats: { dex: 2, agi: 1 } },
        gear_leather_armor: { name: '皮革胸甲', category: '身體', description: '初期冒險者常用的胸甲。', sellPrice: 30, sellable: true, maxStack: 999999, equipSlot: 'body', requiredLevel: 1, stats: { def: 3 } },
        gear_chain_armor: { name: '鎖子甲', category: '身體', description: '以金屬環編成，提供較高防護。', sellPrice: 70, sellable: true, maxStack: 999999, equipSlot: 'body', requiredLevel: 6, stats: { def: 5, mr: 1 } },
        gear_scale_armor: { name: '鱗片護甲', category: '身體', description: '以重疊鱗片製成的進階護甲。', sellPrice: 100, sellable: true, maxStack: 999999, equipSlot: 'body', requiredLevel: 10, stats: { def: 7 } },
        gear_cloth_gloves: { name: '旅人手套', category: '手部', description: '方便操作武器的輕便手套。', sellPrice: 15, sellable: true, maxStack: 999999, equipSlot: 'hands', requiredLevel: 1, stats: { dex: 1 } },
        gear_hunter_gloves: { name: '獵人護手', category: '手部', description: '提升握持與瞄準穩定度的護手。', sellPrice: 40, sellable: true, maxStack: 999999, equipSlot: 'hands', requiredLevel: 6, stats: { dex: 2, stab: 1 } },
        gear_precision_gauntlets: { name: '精準護臂', category: '手部', description: '適合熟練戰士使用的精準護臂。', sellPrice: 70, sellable: true, maxStack: 999999, equipSlot: 'hands', requiredLevel: 10, stats: { dex: 3, agi: 1 } },
        gear_traveler_boots: { name: '旅人長靴', category: '腳部', description: '耐走的基本長靴。', sellPrice: 15, sellable: true, maxStack: 999999, equipSlot: 'feet', requiredLevel: 1, stats: { agi: 1 } },
        gear_wind_boots: { name: '疾風短靴', category: '腳部', description: '輕量化設計，有助於快速移動。', sellPrice: 45, sellable: true, maxStack: 999999, equipSlot: 'feet', requiredLevel: 6, stats: { agi: 2, dex: 1 } },
        gear_swift_boots: { name: '迅捷長靴', category: '腳部', description: '為敏捷型冒險者打造的長靴。', sellPrice: 75, sellable: true, maxStack: 999999, equipSlot: 'feet', requiredLevel: 10, stats: { agi: 3, dex: 2 } },
        gear_copper_ring: { name: '銅製靈力戒指', category: '飾品', description: '蘊含微弱靈力的戒指。', sellPrice: 25, sellable: true, maxStack: 999999, equipSlot: 'accessory', requiredLevel: 1, stats: { int: 1, mr: 1 } },
        gear_mana_pendant: { name: '魔力項鍊', category: '飾品', description: '能增強魔力運行的項鍊。', sellPrice: 55, sellable: true, maxStack: 999999, equipSlot: 'accessory', requiredLevel: 6, stats: { int: 3 } },
        gear_guard_amulet: { name: '守護護符', category: '飾品', description: '具有防護魔力的護符。', sellPrice: 80, sellable: true, maxStack: 999999, equipSlot: 'accessory', requiredLevel: 10, stats: { mr: 3, def: 2 } },
        forest_essence: { name: '森林精華', category: '素材', description: '霧影森林凝聚的自然能量。', sellPrice: 18, sellable: true, maxStack: 999999 },
        moss_spore: { name: '苔甲孢子', category: '素材', description: '帶有韌性的苔甲孢子。', sellPrice: 14, sellable: true, maxStack: 999999 },
        moon_dust: { name: '月光粉塵', category: '素材', description: '夜間妖精留下的微光粉塵。', sellPrice: 22, sellable: true, maxStack: 999999 },
        vine_core: { name: '古藤木芯', category: '素材', description: '古老藤木的堅硬核心。', sellPrice: 24, sellable: true, maxStack: 999999 },
        crystal_shard: { name: '水晶碎片', category: '素材', description: '洞窟晶殼生物掉落的碎片。', sellPrice: 28, sellable: true, maxStack: 999999 },
        bat_membrane: { name: '蝙蝠翼膜', category: '素材', description: '輕薄而堅韌的翼膜。', sellPrice: 26, sellable: true, maxStack: 999999 },
        automaton_gear: { name: '魔偶齒輪', category: '素材', description: '古代魔偶使用的精密齒輪。', sellPrice: 32, sellable: true, maxStack: 999999 },
        pure_crystal: { name: '純淨晶核', category: '素材', description: '高純度的魔力結晶。', sellPrice: 38, sellable: true, maxStack: 999999 },
        ember_ore: { name: '熔岩礦石', category: '素材', description: '蘊含高熱的礦石。', sellPrice: 40, sellable: true, maxStack: 999999 },
        ash_pelt: { name: '灰燼毛皮', category: '素材', description: '經火焰淬鍊的魔物毛皮。', sellPrice: 36, sellable: true, maxStack: 999999 },
        molten_shell: { name: '熔火甲殼', category: '素材', description: '耐熱的厚重甲殼。', sellPrice: 44, sellable: true, maxStack: 999999 },
        volcano_core: { name: '火山岩心', category: '素材', description: '凝固的火山能量核心。', sellPrice: 52, sellable: true, maxStack: 999999 },
        frost_pelt: { name: '寒霜毛皮', category: '素材', description: '帶有寒氣的厚實毛皮。', sellPrice: 58, sellable: true, maxStack: 999999 },
        ice_dust: { name: '冰晶粉末', category: '素材', description: '低溫結晶研磨而成。', sellPrice: 54, sellable: true, maxStack: 999999 },
        frost_plate: { name: '霜甲碎片', category: '素材', description: '霜甲巨蟹脫落的甲片。', sellPrice: 62, sellable: true, maxStack: 999999 },
        ice_core: { name: '寒冰核心', category: '素材', description: '封存冷冽魔力的核心。', sellPrice: 70, sellable: true, maxStack: 999999 },
        ancient_fragment: { name: '古代碎片', category: '素材', description: '遺跡中發現的古代金屬碎片。', sellPrice: 76, sellable: true, maxStack: 999999 },
        rune_stone: { name: '符文石', category: '素材', description: '刻有古代文字的石片。', sellPrice: 82, sellable: true, maxStack: 999999 },
        seal_ink: { name: '封印墨水', category: '素材', description: '可用於刻印魔法符文的墨水。', sellPrice: 78, sellable: true, maxStack: 999999 },
        ancient_gear: { name: '古代齒輪', category: '素材', description: '遺跡戰偶的核心傳動零件。', sellPrice: 88, sellable: true, maxStack: 999999 },
        rift_essence: { name: '裂隙精華', category: '素材', description: '空間裂隙凝聚的能量。', sellPrice: 110, sellable: true, maxStack: 999999 },
        chaos_crystal: { name: '混沌晶片', category: '素材', description: '不穩定的混沌結晶。', sellPrice: 120, sellable: true, maxStack: 999999 },
        mana_residue: { name: '魔力殘渣', category: '素材', description: '魔力吞噬者留下的殘留物。', sellPrice: 125, sellable: true, maxStack: 999999 },
        void_core: { name: '虛空核心', category: '素材', description: '虛空巡狩者的核心。', sellPrice: 140, sellable: true, maxStack: 999999 },
        dragon_scale: { name: '龍鱗碎片', category: '素材', description: '終焉龍族脫落的堅硬鱗片。', sellPrice: 155, sellable: true, maxStack: 999999 },
        dragon_membrane: { name: '龍翼膜', category: '素材', description: '深淵翼龍的翼膜。', sellPrice: 165, sellable: true, maxStack: 999999 },
        end_rune: { name: '終末符文', category: '素材', description: '帶有終末魔力的符文。', sellPrice: 175, sellable: true, maxStack: 999999 },
        obsidian_core: { name: '黑曜核心', category: '素材', description: '黑曜守衛的能量核心。', sellPrice: 185, sellable: true, maxStack: 999999 },
        boss_core: { name: '首領核心', category: '素材', description: '區域首領留下的高濃度核心，可用於高階製作。', sellPrice: 250, sellable: true, maxStack: 999999 },
        gear_forest_blade: { name: '森影長刃', category: '武器', description: '以古藤木芯與森林精華鍛造的長刃。', sellPrice: 180, sellable: true, maxStack: 999999, equipSlot: 'weapon', requiredLevel: 18, stats: { stab: 7, hack: 9, dex: 2 } },
        gear_crystal_hood: { name: '晶紋兜帽', category: '頭部', description: '鑲嵌純淨晶核的法術兜帽。', sellPrice: 260, sellable: true, maxStack: 999999, equipSlot: 'head', requiredLevel: 25, stats: { int: 5, mr: 4, mp: 20 } },
        gear_ember_armor: { name: '熔火胸鎧', category: '身體', description: '以熔火甲殼鍛造的重型護甲。', sellPrice: 420, sellable: true, maxStack: 999999, equipSlot: 'body', requiredLevel: 35, stats: { def: 12, mr: 3, hp: 80 } },
        gear_frost_boots: { name: '霜行長靴', category: '腳部', description: '以寒霜毛皮與冰晶製成的輕靴。', sellPrice: 560, sellable: true, maxStack: 999999, equipSlot: 'feet', requiredLevel: 48, stats: { agi: 8, dex: 5 } },
        gear_ancient_staff: { name: '古代符文杖', category: '武器', description: '能引導古代符文能量的法杖。', sellPrice: 900, sellable: true, maxStack: 999999, equipSlot: 'weapon', requiredLevel: 60, stats: { int: 12, mr: 8, hack: 4 } },
        gear_rift_gauntlets: { name: '裂隙護手', category: '手部', description: '以裂隙核心穩定空間能量的護手。', sellPrice: 1450, sellable: true, maxStack: 999999, equipSlot: 'hands', requiredLevel: 75, stats: { dex: 10, agi: 10, int: 5 } },
        gear_dragon_circlet: { name: '終焉龍冠', category: '頭部', description: '以龍鱗與首領核心打造的終階頭冠。', sellPrice: 2600, sellable: true, maxStack: 999999, equipSlot: 'head', requiredLevel: 88, stats: { int: 14, mr: 12, def: 8, hp: 120 } }
      };
      const itemIdByName = Object.create(null);
      Object.entries(itemDefinitions).forEach(([id, item]) => { itemIdByName[item.name] = id; });
      const equipmentSlots = [
        ['weapon', '武器'], ['head', '頭部'], ['body', '身體'],
        ['hands', '手部'], ['feet', '腳部'], ['accessory', '飾品']
      ];
      const equipmentDropPools = [
        { maxFoeLevel: 7, ids: ['gear_training_blade','gear_cloth_band','gear_leather_armor','gear_cloth_gloves','gear_traveler_boots','gear_copper_ring'] },
        { maxFoeLevel: 12, ids: ['gear_iron_sword','gear_leather_cap','gear_chain_armor','gear_hunter_gloves','gear_wind_boots','gear_mana_pendant'] },
        { maxFoeLevel: 99, ids: ['gear_mage_staff','gear_scout_hood','gear_scale_armor','gear_precision_gauntlets','gear_swift_boots','gear_guard_amulet'] }
      ];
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
        completed_quests: st => st.completedQuests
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
      const emptyEquipment = () => Object.fromEntries(equipmentSlots.map(([slot]) => [slot, null]));
      const defaults = {
        character: 'boris', startingType: 0, level: 1, exp: 0, gold: 50, kills: 0, statPoints: 0,
        stats: { stab: 3, hack: 4, dex: 1, agi: 1, int: 1, mr: 2, def: 3 },
        weapon: 0, potions: 5, map: 'crandia1', skill: 'slash', autoBattle: true,
        inventory: {}, equipment: emptyEquipment(), focusKillsRemaining: 0, lastSeen: Date.now(), currentHp: null, currentSp: null, currentMp: null,
        foeIndex: null, enemyHp: null, attackRemainder: 0, currentEnemyKind: 'normal', bossId: null, bossTurn: 0, bossPhase: 1, bossBleedTurns: 0,
        bossClears: [], mapsVisited: ['crandia1'], activeQuestId: null, questProgress: 0, completedQuests: 0, completedQuestIds: [], craftedCount: 0, bossKills: 0, achievementsUnlocked: []
      };
      const $ = (id) => document.getElementById(id);
      let state = loadState();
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
      let enemyHp = (restoredBoss || restoredFoe) && Number.isFinite(state.enemyHp)
        ? Math.max(1, Math.min(currentFoe.hp, state.enemyHp))
        : currentFoe.hp;
      let attackRemainder = Number.isFinite(state.attackRemainder)
        ? Math.max(0, Math.min(attackInterval() - 1, state.attackRemainder))
        : 0;
      let lastTick = Date.now();
      let lastSaveAt = 0;
      let inventoryNeedsRender = true;
      let equipmentNeedsRender = true;
      let craftingNeedsRender = true;
      let questNeedsRender = true;
      let achievementNeedsRender = true;
      let toastTimer;
      let suppressLog = true;
      let lastResourceFallbackMessage = '';

      function cloneDefaults() {
        return { ...defaults, stats: { ...defaults.stats }, inventory: {}, equipment: emptyEquipment() };
      }
      function isRecord(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
      }
      function safeInt(value, fallback, min, max) {
        const number = Number(value);
        if (!Number.isFinite(number)) return fallback;
        return Math.max(min, Math.min(max, Math.trunc(number)));
      }
      let attemptedBackupRestore = false;
      function loadState() {
        try {
          const raw = localStorage.getItem(SAVE_KEY);
          if (!raw) return cloneDefaults();
          const saved = JSON.parse(raw);
          if (!isRecord(saved)) return cloneDefaults();

          const character = characters[saved.character] ? saved.character : defaults.character;
          const characterData = characters[character];
          const validStartingType = Number.isInteger(saved.startingType) && Boolean(characterData.starts[saved.startingType]);
          const startingType = validStartingType ? saved.startingType : 0;
          const level = safeInt(saved.level, defaults.level, 1, 99);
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

          let exp = safeInt(saved.exp, 0, 0, 1_000_000_000);
          let normalizedLevel = level;
          let statPoints = safeInt(saved.statPoints, 0, 0, 1_000_000);
          while (normalizedLevel < 99 && exp >= 30 + normalizedLevel * normalizedLevel * 18) {
            exp -= 30 + normalizedLevel * normalizedLevel * 18;
            normalizedLevel += 1;
            statPoints = Math.min(1_000_000, statPoints + 3);
          }
          if (normalizedLevel >= 99) exp = 0;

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
            equipmentSlots.forEach(([slot]) => {
              const itemId = saved.equipment[slot];
              const item = typeof itemId === 'string' ? itemDefinitions[itemId] : null;
              if (item && item.equipSlot === slot) equipment[slot] = itemId;
            });
          }
          // 舊版未限制藥水持有量；讀取時保留既有數量，新購買才套用 99 瓶上限。
          const savedPotionCount = safeInt(saved.potions, defaults.potions, 0, 1_000_000);
          const now = Date.now();
          const lastSeenValue = Number(saved.lastSeen);
          const lastSeen = Number.isFinite(lastSeenValue) && lastSeenValue > 0
            ? Math.min(now, lastSeenValue) : now;
          const foeIndex = Number.isInteger(saved.foeIndex)
            ? safeInt(saved.foeIndex, -1, -1, map.foes.length - 1) : -1;
          const validFoeIndex = foeIndex >= 0 ? foeIndex : null;
          const enemyHpValue = typeof saved.enemyHp === 'number' ? saved.enemyHp : NaN;

          return {
            saveVersion: SAVE_VERSION,
            character,
            startingType,
            level: normalizedLevel,
            exp,
            gold: safeInt(saved.gold, defaults.gold, 0, 1_000_000_000_000),
            kills: safeInt(saved.kills, 0, 0, 1_000_000_000_000),
            statPoints,
            stats,
            weapon: safeInt(saved.weapon, defaults.weapon, 0, 10),
            potions: savedPotionCount,
            map: map.id,
            skill: ['slash', 'quick', 'focus', 'magic'].includes(saved.skill) ? saved.skill : defaults.skill,
            autoBattle: typeof saved.autoBattle === 'boolean' ? saved.autoBattle : defaults.autoBattle,
            inventory,
            equipment,
            focusKillsRemaining: safeInt(saved.focusKillsRemaining, 0, 0, 3),
            lastSeen,
            currentHp: typeof saved.currentHp === 'number' && Number.isFinite(saved.currentHp) ? saved.currentHp : null,
            currentSp: typeof saved.currentSp === 'number' && Number.isFinite(saved.currentSp) ? saved.currentSp : null,
            currentMp: typeof saved.currentMp === 'number' && Number.isFinite(saved.currentMp) ? saved.currentMp : null,
            foeIndex: validFoeIndex,
            enemyHp: Number.isFinite(enemyHpValue) && enemyHpValue > 0 ? enemyHpValue : null,
            attackRemainder: typeof saved.attackRemainder === 'number' && Number.isFinite(saved.attackRemainder)
              ? Math.max(0, Math.min(2500, saved.attackRemainder)) : 0,
            currentEnemyKind: saved.currentEnemyKind === 'boss' && map.boss ? 'boss' : 'normal',
            bossId: typeof saved.bossId === 'string' && map.boss && saved.bossId === map.boss.id ? saved.bossId : null,
            bossTurn: safeInt(saved.bossTurn, 0, 0, 1000000),
            bossPhase: safeInt(saved.bossPhase, 1, 1, 2),
            bossBleedTurns: safeInt(saved.bossBleedTurns, 0, 0, 3),
            bossClears: Array.isArray(saved.bossClears) ? [...new Set(saved.bossClears.filter((id) => maps.some((m) => m.boss && m.boss.id === id)))].slice(0, 20) : [],
            mapsVisited: Array.isArray(saved.mapsVisited) ? [...new Set(saved.mapsVisited.filter((id) => maps.some((m) => m.id === id)))].slice(0, maps.length) : [map.id],
            activeQuestId: questDefinitions.some((q) => q.id === saved.activeQuestId) && !(Array.isArray(saved.completedQuestIds) && saved.completedQuestIds.includes(saved.activeQuestId)) ? saved.activeQuestId : null,
            questProgress: safeInt(saved.questProgress, 0, 0, Math.max(0, (questDefinitions.find((q) => q.id === saved.activeQuestId) || { amount: 0 }).amount)),
            completedQuests: safeInt(saved.completedQuests, 0, 0, 1000000),
            completedQuestIds: Array.isArray(saved.completedQuestIds) ? [...new Set(saved.completedQuestIds.filter((id) => questDefinitions.some((q) => q.id === id)))].slice(0, questDefinitions.length) : [],
            craftedCount: safeInt(saved.craftedCount, 0, 0, 1000000),
            bossKills: safeInt(saved.bossKills, 0, 0, 1000000),
            achievementsUnlocked: Array.isArray(saved.achievementsUnlocked) ? [...new Set(saved.achievementsUnlocked.filter((id) => achievementDefinitions.some((a) => a.id === id)))] : []
          };
        } catch (_) {
          if (!attemptedBackupRestore) {
            attemptedBackupRestore = true;
            try {
              const backup = localStorage.getItem(SAVE_BACKUP_KEY);
              if (backup) {
                JSON.parse(backup);
                localStorage.setItem(SAVE_KEY, backup);
                return loadState();
              }
            } catch (_) { /* 備份也無法讀取時保留預設狀態，不覆寫備份。 */ }
          }
          return cloneDefaults();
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
      function equipmentBonuses() {
        const bonuses = { stab: 0, hack: 0, dex: 0, agi: 0, int: 0, mr: 0, def: 0, hp: 0, mp: 0, sp: 0, atk: 0, matk: 0, mdef: 0 };
        equipmentSlots.forEach(([slot]) => {
          const item = itemDefinitions[state.equipment && state.equipment[slot]];
          if (!item || !item.stats) return;
          Object.entries(item.stats).forEach(([key, value]) => {
            if (Object.prototype.hasOwnProperty.call(bonuses, key) && Number.isFinite(value)) bonuses[key] += value;
          });
        });
        return bonuses;
      }
      function effectiveStat(key) {
        const bonus = equipmentBonuses()[key] || 0;
        return (state.stats[key] || 0) + bonus;
      }
      function currentMap() { return maps.find((m) => m.id === state.map) || maps[0]; }
      function pickFoe(map) {
        const inRange = map.foes.filter((foe) => foe.level >= (map.minLevel || 1) && foe.level <= (map.maxLevel || 99));
        const candidates = inRange.filter((foe) => foe.level <= state.level + 3);
        const pool = candidates.length ? candidates : (inRange.length ? inRange : map.foes);
        return pool[Math.floor(Math.random() * pool.length)];
      }
      function expMultiplierFor(foeLevel) {
        const gap = state.level - foeLevel;
        if (gap <= -6) return 1.2;
        if (gap <= 5) return 1;
        if (gap <= 10) return .6;
        if (gap <= 15) return .3;
        if (gap <= 20) return .1;
        if (gap <= 25) return .03;
        return 0;
      }
      function expPenaltyLabel(foe) {
        const rate = expMultiplierFor(foe.level);
        return rate === 0 ? '等級差距過大：無法獲得一般經驗值。' : '等級差距經驗倍率：' + Math.round(rate * 100) + '%';
      }
      function maxHp() { return startFor(state.character, state.startingType).hp + (state.level - 1) * 10 + effectiveStat('def') * 4 + equipmentBonuses().hp; }
      function maxSp() { return startFor(state.character, state.startingType).sp + effectiveStat('int') * 20 + equipmentBonuses().sp; }
      function maxMp() { return startFor(state.character, state.startingType).mp + effectiveStat('int') * 10 + equipmentBonuses().mp; }
      function attackPower() { return 6 + state.level * 2 + (effectiveStat('stab') + effectiveStat('hack')) * 2 + state.weapon * 3 + characters[state.character].bonus + equipmentBonuses().atk; }
      function magicAttackPower() { return 8 + state.level * 2 + effectiveStat('int') * 4 + equipmentBonuses().matk; }
      function defense() { return 1 + Math.floor(effectiveStat('def') / 3) + Math.floor(state.weapon / 2) + equipmentBonuses().def; }
      function magicDefense() { return 1 + Math.floor(effectiveStat('mr') / 3) + equipmentBonuses().mdef; }
      function advanceResources(ms) {
        if (!Number.isFinite(ms) || ms <= 0) return;
        const seconds = ms / 1000;
        currentSp = Math.min(maxSp(), currentSp + (3 + effectiveStat('mr') * .2) * seconds);
        currentMp = Math.min(maxMp(), currentMp + (1 + effectiveStat('mr') * .1) * seconds);
      }
      function expNeeded() { return 30 + state.level * state.level * 18; }
      function attackInterval() {
        const haste = Math.min(.7, (effectiveStat('agi') + effectiveStat('dex') * .5) * .015);
        return Math.max(850, 2500 * (1 - haste));
      }
      function save() {
        const savedAt = Date.now();
        state.lastSeen = savedAt;
        state.currentHp = Number.isFinite(currentHp) ? Math.max(1, Math.min(maxHp(), currentHp)) : maxHp();
        state.currentSp = Number.isFinite(currentSp) ? Math.max(0, Math.min(maxSp(), currentSp)) : maxSp();
        state.currentMp = Number.isFinite(currentMp) ? Math.max(0, Math.min(maxMp(), currentMp)) : maxMp();
        state.focusKillsRemaining = safeInt(state.focusKillsRemaining, 0, 0, 3);
        state.foeIndex = currentFoe.isBoss ? null : Math.max(0, currentMap().foes.indexOf(currentFoe));
        state.enemyHp = Number.isFinite(enemyHp) ? Math.max(1, Math.min(currentFoe.hp, enemyHp)) : currentFoe.hp;
        state.attackRemainder = Math.max(0, Math.min(attackInterval() - 1, attackRemainder));
        state.currentEnemyKind = currentFoe.isBoss ? 'boss' : 'normal';
        state.bossId = currentFoe.isBoss ? currentFoe.id : null;
        state.bossTurn = safeInt(state.bossTurn, 0, 0, 1000000);
        state.bossPhase = safeInt(state.bossPhase, 1, 1, 2);
        state.bossBleedTurns = safeInt(state.bossBleedTurns, 0, 0, 3);
        try {
          const previousSave = localStorage.getItem(SAVE_KEY);
          if (previousSave) {
            try { localStorage.setItem(SAVE_BACKUP_KEY, previousSave); }
            catch (_) { /* 備份空間不足時仍嘗試寫入最新存檔。 */ }
          }
          state.saveVersion = SAVE_VERSION;
          localStorage.setItem(SAVE_KEY, JSON.stringify(state));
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
        if (!Number.isFinite(amount) || amount <= 0 || state.level >= 99) return;
        state.exp += amount;
        while (state.exp >= expNeeded() && state.level < 99) {
          state.exp -= expNeeded();
          state.level += 1;
          state.statPoints = Math.min(1_000_000, state.statPoints + 3);
          currentHp = maxHp();
          pushLog('等級提升！現在是 Lv. ' + state.level + '，獲得 3 點素質點數。');
          toast('等級提升！Lv. ' + state.level);
        }
        if (state.level >= 99) state.exp = 0;
        craftingNeedsRender = true;
      }
      function itemIdForDrop(name) {
        return itemIdByName[name] || 'legacy:' + String(name).slice(0, 60);
      }
      function addInventoryItem(itemId, quantity) {
        const item = itemDefinitions[itemId];
        if (!item || !Number.isInteger(quantity) || quantity < 1) return false;
        const owned = safeInt(state.inventory[itemId], 0, 0, 1_000_000);
        const maxStack = Number.isInteger(item.maxStack) ? item.maxStack : 1_000_000;
        if (owned + quantity > maxStack) return false;
        state.inventory[itemId] = owned + quantity;
        inventoryNeedsRender = true;
        craftingNeedsRender = true;
        return true;
      }
      function formatEquipmentStats(stats) {
        const labels = { stab: 'STAB', hack: 'HACK', dex: 'DEX', agi: 'AGI', int: 'INT', mr: 'MR', def: 'DEF', hp: 'HP', mp: 'MP', sp: 'SP', atk: 'ATK', matk: 'MATK', mdef: 'MDEF' };
        return Object.entries(stats || {}).filter(([, value]) => Number.isFinite(value) && value !== 0)
          .map(([key, value]) => labels[key] + ' +' + value).join('／');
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
      function equipItem(itemId) {
        const item = itemDefinitions[itemId];
        const quantity = safeInt(state.inventory[itemId], 0, 0, 1_000_000);
        if (!item || !item.equipSlot || quantity < 1) return false;
        if (state.level < item.requiredLevel) {
          toast('需要 Lv.' + item.requiredLevel + ' 才能裝備「' + item.name + '」。');
          return false;
        }
        const slot = item.equipSlot;
        const previousId = state.equipment[slot];
        if (previousId === itemId) { toast('這件裝備已經穿戴。'); return false; }
        if (previousId && !addInventoryItem(previousId, 1)) {
          toast('背包堆疊已滿，無法替換裝備。');
          return false;
        }
        state.inventory[itemId] = quantity - 1;
        if (state.inventory[itemId] <= 0) delete state.inventory[itemId];
        preserveResources(() => { state.equipment[slot] = itemId; });
        inventoryNeedsRender = true;
        equipmentNeedsRender = true;
        const statText = formatEquipmentStats(item.stats);
        toast('已裝備「' + item.name + '」。');
        pushLog('裝備「' + item.name + '」' + (statText ? '（' + statText + '）。' : '。'));
        return true;
      }
      function unequipItem(slot) {
        if (!equipmentSlots.some(([validSlot]) => validSlot === slot)) return false;
        const itemId = state.equipment[slot];
        if (!itemId) return false;
        if (!addInventoryItem(itemId, 1)) { toast('背包堆疊已滿，無法卸下裝備。'); return false; }
        preserveResources(() => { state.equipment[slot] = null; });
        inventoryNeedsRender = true;
        equipmentNeedsRender = true;
        const item = itemDefinitions[itemId];
        toast('已卸下「' + (item ? item.name : itemId) + '」。');
        pushLog('卸下裝備「' + (item ? item.name : itemId) + '」。');
        return true;
      }
      function rollEquipmentDrop(foe) {
        const guaranteed = state.kills % 20 === 0;
        const chance = foe.level >= 13 ? .05 : (foe.level >= 8 ? .04 : .03);
        if (!guaranteed && Math.random() >= chance) return;
        const pool = equipmentDropPools.find((entry) => foe.level <= entry.maxFoeLevel) || equipmentDropPools[equipmentDropPools.length - 1];
        const itemId = pool.ids[Math.floor(Math.random() * pool.ids.length)];
        const item = itemDefinitions[itemId];
        if (!addInventoryItem(itemId, 1)) return;
        $('dropLine').textContent = '取得裝備：「' + item.name + '」';
        pushLog('取得裝備：' + item.name + '（' + formatEquipmentStats(item.stats) + '）。');
      }
      function trackQuestKill(foe) {
        if (!state.activeQuestId) return;
        const quest = questDefinitions.find((q) => q.id === state.activeQuestId);
        if (!quest) { state.activeQuestId = null; state.questProgress = 0; return; }
        let matched = false;
        if (quest.type === 'kill_any' && !foe.isBoss) matched = true;
        if (quest.type === 'kill_name' && !foe.isBoss && (foe.id === quest.target || foe.name === quest.target)) matched = true;
        if (quest.type === 'boss' && foe.isBoss && foe.id === quest.target) matched = true;
        if (!matched) return;
        state.questProgress = Math.min(quest.amount, state.questProgress + 1);
        questNeedsRender = true;
        if (state.questProgress >= quest.amount) {
          state.gold = Math.min(1_000_000_000_000, state.gold + quest.gold);
          craftingNeedsRender = true; questNeedsRender = true;
          gainExp(quest.exp);
          state.completedQuests += 1;
          if (!state.completedQuestIds.includes(quest.id)) state.completedQuestIds.push(quest.id);
          pushLog('任務完成：「' + quest.name + '」，獲得 ' + quest.exp + ' EXP、' + quest.gold + ' G。');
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
          pushLog('解鎖成就「' + achievement.name + '」，獲得 ' + achievement.reward + ' G。');
          toast('成就解鎖：' + achievement.name);
        });
      }
      function defeatBoss(foe) {
        const map = currentMap();
        const expRate = expMultiplierFor(foe.level);
        const expBonus = state.focusKillsRemaining > 0 && expRate > 0 ? 1.2 : 1;
        const expAward = Math.floor(foe.exp * expRate * expBonus);
        if (expRate > 0 && state.focusKillsRemaining > 0) state.focusKillsRemaining -= 1;
        state.gold = Math.min(1_000_000_000_000, state.gold + foe.gold);
        craftingNeedsRender = true;
        if (expAward > 0) gainExp(expAward);
        state.bossKills += 1;
        if (!state.bossClears.includes(foe.id)) state.bossClears.push(foe.id);
        const coreAdded = addInventoryItem('boss_core', 1);
        state.gold = Math.min(1_000_000_000_000, state.gold + 350);
        state.bossTurn = 0; state.bossPhase = 1; state.bossBleedTurns = 0;
        pushLog('首領「' + foe.name + '」已被擊敗，' + (coreAdded ? '取得首領核心' : '背包已滿，未能取得首領核心') + '，並獲得額外 350 G。');
        toast('首領討伐成功！');
        trackQuestKill(foe);
        checkAchievements();
        currentFoe = pickFoe(map); enemyHp = currentFoe.hp;
        return expAward;
      }
      function defeatEnemy(foe) {
        if (foe.isBoss) return defeatBoss(foe);
        const map = currentMap();
        state.kills += 1;
        state.gold = Math.min(1_000_000_000_000, state.gold + foe.gold);
        craftingNeedsRender = true;
        const expRate = expMultiplierFor(foe.level);
        const expBonus = state.focusKillsRemaining > 0 && expRate > 0 ? 1.2 : 1;
        if (expRate > 0 && state.focusKillsRemaining > 0) state.focusKillsRemaining -= 1;
        const expAward = Math.floor(foe.exp * expRate * expBonus);
        if (expAward > 0) gainExp(expAward);
        else if (!suppressLog) toast('等級差距過大，沒有獲得經驗值。');
        if (foe.dropItemId && Math.random() < foe.dropRate) {
          const itemId = foe.dropItemId;
          const itemMeta = Object.prototype.hasOwnProperty.call(itemDefinitions, itemId) ? itemDefinitions[itemId] : null;
          if (itemMeta && addInventoryItem(itemId, 1)) {
            $('dropLine').textContent = '拾獲了「' + itemMeta.name + '」';
            pushLog('拾獲道具：' + itemMeta.name + '。');
          } else if (itemMeta) {
            pushLog('「' + itemMeta.name + '」已達堆疊上限，未能拾取。');
          }
        }
        if (state.kills % 5 === 0) {
          const coin = 10 + Math.floor(Math.random() * 16);
          state.gold = Math.min(1_000_000_000_000, state.gold + coin);
          craftingNeedsRender = true;
          pushLog('發現銀幣袋，額外獲得 ' + coin + ' G。');
        }
        rollEquipmentDrop(foe);
        trackQuestKill(foe);
        checkAchievements();
        currentFoe = pickFoe(map);
        enemyHp = currentFoe.hp;
        return expAward;
      }
      function strike(multiplier, isMagic) {
        const foe = currentFoe;
        const basePower = isMagic ? magicAttackPower() : attackPower();
        let damage = Math.max(1, Math.floor(basePower * multiplier * (.9 + Math.random() * .2)));
        if (foe.isBoss && state.bossTurn > 0 && state.bossTurn % 4 === 3) {
          damage = Math.max(1, Math.floor(damage * .7));
          if (!suppressLog) $('battleStatus').textContent = '首領架起護盾，你造成 ' + damage + ' 點傷害。';
        }
        enemyHp -= damage;
        if (foe.isBoss && state.bossPhase === 1 && enemyHp <= foe.hp * .5) {
          state.bossPhase = 2;
          pushLog('首領「' + foe.name + '」進入狂暴階段！攻擊力提升。');
          if (!suppressLog) toast('首領進入第二階段！');
        }
        if (!suppressLog && !(foe.isBoss && state.bossTurn > 0 && state.bossTurn % 4 === 3)) $('battleStatus').textContent = '你對 ' + foe.name + ' 造成 ' + damage + ' 點' + (isMagic ? '魔法' : '物理') + '傷害。';
        if (enemyHp <= 0) {
          const expAward = defeatEnemy(foe);
          pushLog((foe.isBoss ? '擊敗首領 ' : '擊退 ') + foe.name + '，獲得 ' + expAward + ' EXP、' + foe.gold + ' G。');
          if (!suppressLog) $('battleStatus').textContent = (foe.isBoss ? '首領 ' : '') + foe.name + ' 已被擊敗！';
          return { defeated: true, target: foe, expAward };
        }
        return { defeated: false, target: foe, damage };
      }
      function enemyRetaliates(target) {
        // 一般魔物使用普通攻擊；首領另有階段、重擊與持續流血機制。
        let incoming;
        if (target.isBoss) {
          state.bossTurn = safeInt(state.bossTurn, 0, 0, 1000000) + 1;
          const isHeavy = state.bossTurn % 3 === 0;
          const phaseMultiplier = state.bossPhase >= 2 ? 1.3 : 1;
          const heavyMultiplier = isHeavy ? 1.65 : 1;
          incoming = Math.max(1, Math.floor(target.atk * phaseMultiplier * heavyMultiplier - defense()));
          if (isHeavy) {
            state.bossBleedTurns = 3;
            if (!suppressLog) toast('首領施放重擊！');
            pushLog('首領「' + target.name + '」施放重擊。');
          }
          if (state.bossBleedTurns > 0) {
            const bleed = Math.max(1, Math.floor(maxHp() * .025));
            currentHp -= bleed;
            state.bossBleedTurns -= 1;
            if (!suppressLog) $('battleStatus').textContent = '受到首領流血效果，額外損失 ' + bleed + ' HP。';
          }
        } else {
          incoming = Number.isFinite(target.matk) && target.matk > 0
            ? Math.max(1, target.matk - magicDefense())
            : Math.max(1, target.atk - defense());
        }
        currentHp -= incoming;
        if (currentHp <= 0) {
          currentHp = maxHp();
          if (currentFoe.isBoss) {
            // 首領戰保留已造成的傷害，避免死亡後首領完全重置而形成無法通關的循環。
            state.bossPhase = enemyHp <= currentFoe.hp * .5 ? 2 : 1;
          } else {
            enemyHp = currentFoe.hp;
            state.bossPhase = 1;
          }
          state.bossTurn = 0; state.bossBleedTurns = 0;
          pushLog(currentFoe.isBoss ? '你暫時撤退並恢復 HP；首領已受傷勢仍保留。' : '你在戰鬥中暫時退開，整理好狀態後再次迎戰。');
          if (!suppressLog) $('battleStatus').textContent = '稍作休息後，你重新回到戰場。';
        }
      }
      function performSelectedSkill(showFeedback) {
        let retaliationTarget = currentFoe;
        const basic = () => { retaliationTarget = currentFoe; strike(1, false); };
        const fallback = (resource) => {
          const message = resource + ' 不足，已改用普通攻擊。';
          if (showFeedback) toast(message);
          else if (lastResourceFallbackMessage !== message) $('battleStatus').textContent = message;
          lastResourceFallbackMessage = message;
          basic();
        };
        if (state.skill === 'slash') {
          if (currentSp >= 60) { currentSp -= 60; lastResourceFallbackMessage = ''; retaliationTarget = currentFoe; strike(1.65, false); }
          else { fallback('SP'); }
        } else if (state.skill === 'quick') {
          if (currentSp >= 50) {
            currentSp -= 50;
            lastResourceFallbackMessage = '';
            const lockedTarget = currentFoe;
            for (let i = 0; i < 2; i++) {
              if (currentFoe !== lockedTarget) break;
              retaliationTarget = lockedTarget;
              strike(.75, false);
            }
          } else { fallback('SP'); }
        } else if (state.skill === 'focus') {
          if (state.focusKillsRemaining <= 0 && currentSp >= 80) {
            currentSp -= 80;
            lastResourceFallbackMessage = '';
            state.focusKillsRemaining = 3;
            if (!suppressLog) { pushLog('施展專注：接下來 3 次擊殺獲得 20% 額外經驗。'); if (showFeedback) toast('專注已啟動！'); }
          } else if (state.focusKillsRemaining <= 0 && currentSp < 80) {
            if (showFeedback) toast('SP 不足，改以普通攻擊。');
            else $('battleStatus').textContent = 'SP 不足，專注未啟動，改以普通攻擊。';
          }
          basic();
        } else if (state.skill === 'magic') {
          if (currentMp >= 40) { currentMp -= 40; lastResourceFallbackMessage = ''; retaliationTarget = currentFoe; strike(1.6, true); }
          else { fallback('MP'); }
        } else {
          basic();
        }
        // 只有最後受擊且仍存活的同一隻魔物會反擊；被擊倒的魔物不會在死後反擊。
        if (currentFoe === retaliationTarget && enemyHp > 0) enemyRetaliates(retaliationTarget);
      }
      function simulate(ms) {
        if (!Number.isFinite(ms) || ms <= 0) return 0;
        if (!state.autoBattle) { advanceResources(ms); return 0; }
        const interval = attackInterval();
        let remaining = ms;
        let untilNext = Math.max(0, interval - attackRemainder);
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
            if (remaining < interval) break;
            advanceResources(interval);
            remaining -= interval;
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
        if (state.bossClears.includes(map.boss.id)) { toast('此區域首領已完成討伐。'); return; }
        state.map = map.id;
        if (!state.mapsVisited.includes(map.id)) state.mapsVisited.push(map.id);
        currentFoe = { ...map.boss, isBoss: true };
        enemyHp = currentFoe.hp;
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
        if (!output || !output.equipSlot) return false;
        if (state.gold < recipe.gold) { toast('銀幣不足，無法製作。'); return false; }
        for (const [id, quantity] of Object.entries(recipe.ingredients)) {
          if (safeInt(state.inventory[id], 0, 0, 1_000_000) < quantity) { toast('素材不足：' + itemDefinitions[id].name); return false; }
        }
        if (safeInt(state.inventory[recipe.output], 0, 0, 1_000_000) >= output.maxStack) { toast('成品已達背包堆疊上限。'); return false; }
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
      function acceptQuest(questId) {
        const quest = questDefinitions.find((entry) => entry.id === questId);
        if (!quest || state.activeQuestId || state.completedQuestIds.includes(questId)) return;
        if (state.level < (quest.requiredLevel || 1)) { toast('需要 Lv.' + quest.requiredLevel + ' 才能接受此任務。'); return; }
        state.activeQuestId = questId;
        state.questProgress = 0; questNeedsRender = true;
        pushLog('接受任務：「' + quest.name + '」。');
        toast('已接受任務：' + quest.name);
        save(); render();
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
        questDefinitions.forEach((quest) => {
          const card = document.createElement('div'); card.className = 'feature-card';
          const title = document.createElement('div'); title.className = 'feature-title'; title.textContent = quest.name;
          const meta = document.createElement('div'); meta.className = 'feature-meta'; meta.textContent = quest.description + ' 獎勵：' + quest.exp + ' EXP、' + quest.gold + ' G。';
          const actions = document.createElement('div'); actions.className = 'feature-actions';
          const button = document.createElement('button');
          const complete = state.completedQuestIds.includes(quest.id);
          button.textContent = complete ? '已完成' : (state.activeQuestId === quest.id ? '進行中' : '接受任務');
          button.disabled = complete || Boolean(state.activeQuestId) || state.level < (quest.requiredLevel || 1);
          button.dataset.questId = quest.id;
          actions.append(button); card.append(title, meta, actions); root.append(card);
        });
      }
      function renderAchievements() {
        const root = $('achievementList'); root.replaceChildren();
        achievementDefinitions.forEach((achievement) => {
          const done = state.achievementsUnlocked.includes(achievement.id);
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
        button.disabled = !boss || state.level < map.requirement || state.bossClears.includes(boss.id) || inBossFight;
        button.textContent = !boss ? '此區域沒有首領' : (state.bossClears.includes(boss.id) ? '已完成首領討伐' : (inBossFight ? '首領戰進行中' : '挑戰首領｜' + boss.name + ' Lv.' + boss.level));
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
      function renderEquipment() {
        const root = $('equipmentList');
        root.replaceChildren();
        equipmentSlots.forEach(([slot, label]) => {
          const itemId = state.equipment[slot];
          const item = itemId ? itemDefinitions[itemId] : null;
          const row = document.createElement('div'); row.className = 'equipment-slot';
          const info = document.createElement('div'); info.className = 'equipment-slot-info';
          const slotLabel = document.createElement('div'); slotLabel.className = 'equipment-slot-label'; slotLabel.textContent = label;
          const name = document.createElement('div'); name.className = 'equipment-slot-name'; name.textContent = item ? item.name : '尚未裝備';
          info.append(slotLabel, name);
          if (item) {
            const bonus = document.createElement('div'); bonus.className = 'equipment-slot-bonus'; bonus.textContent = formatEquipmentStats(item.stats) || '無素質加成';
            info.append(bonus);
          }
          row.append(info);
          if (item) {
            const button = document.createElement('button'); button.type = 'button'; button.dataset.equipAction = 'unequip'; button.dataset.slot = slot; button.textContent = '卸下';
            row.append(button);
          }
          root.append(row);
        });
      }
      function renderInventory() {
        const root = $('inventoryList'); root.replaceChildren();
        const entries = [['health_potion', state.potions], ...Object.entries(state.inventory).filter((entry) => entry[1] > 0)];
        if (entries.length === 1 && entries[0][1] <= 0) {
          const empty = document.createElement('span'); empty.className = 'empty'; empty.textContent = '尚無其他物品；可透過擊退魔物取得素材。'; root.append(empty);
        }
        entries.forEach(([itemId, count]) => {
          const item = Object.prototype.hasOwnProperty.call(itemDefinitions, itemId) ? itemDefinitions[itemId] : { name: itemId.startsWith('legacy:') ? itemId.slice(7) : itemId, category: '舊存檔物品', description: '保留自舊版存檔，暫無物品資料。', sellPrice: 0, sellable: false };
          const row = document.createElement('div'); row.className = 'inventory-item';
          const info = document.createElement('div');
          const name = document.createElement('div'); name.className = 'item-name'; name.textContent = item.name + ' ×' + count;
          const meta = document.createElement('div'); meta.className = 'item-meta';
          const equipHint = item.equipSlot ? '｜需求 Lv.' + item.requiredLevel + '｜部位：' + (equipmentSlots.find(([slot]) => slot === item.equipSlot) || ['', '裝備'])[1] : '';
          meta.textContent = item.category + '｜' + item.description + equipHint + (item.sellable ? '｜收購價 ' + item.sellPrice + ' G／個' : '｜不可出售');
          info.append(name, meta);
          const actions = document.createElement('div'); actions.className = 'item-actions';
          const addAction = (action, label, disabled, className) => {
            const button = document.createElement('button'); button.type = 'button'; button.dataset.action = action; button.dataset.itemId = itemId;
            button.textContent = label; button.disabled = Boolean(disabled); if (className) button.className = className; actions.append(button);
          };
          if (itemId === 'health_potion') {
            addAction('use-potion', '使用', count < 1 || currentHp >= maxHp(), 'use-item');
          } else {
            if (item.equipSlot) addAction('equip', '裝備', count < 1 || state.level < item.requiredLevel, 'use-item');
            addAction('sell-one', '出售 1 個', !item.sellable || count < 1 || state.gold >= 1_000_000_000_000, '');
            addAction('sell-all', '全部出售', !item.sellable || count < 1 || state.gold >= 1_000_000_000_000, '');
          }
          row.append(info, actions); root.append(row);
        });
      }
      function render() {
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
        $('enemyLevel').textContent = (currentFoe.isBoss ? '區域首領 · 階段 ' + state.bossPhase + ' · ' : '魔物 ') + 'Lv. ' + currentFoe.level + ' · HP ' + currentFoe.hp + (currentFoe.isBoss ? ' · 護盾／重擊機制' : ' · DEX ' + currentFoe.dex + ' / AGI ' + currentFoe.agi);
        $('enemyCount').textContent = '本區 ' + (state.kills % 37) + ' 隻';
        $('enemyImage').src = 'assets/' + currentFoe.image;
        $('enemyImage').alt = currentFoe.name;
        $('enemyHpText').textContent = Math.max(0, Math.ceil(enemyHp)) + ' / ' + currentFoe.hp;
        $('enemyFill').style.width = Math.max(0, Math.min(100, enemyHp / currentFoe.hp * 100)) + '%';
        $('mapImage').src = 'assets/' + map.image;
        $('mapImage').alt = map.name + '地圖';
        $('mapCaption').textContent = '地圖導覽｜' + map.name;
        $('upgradeButton').textContent = '強化武器 +' + state.weapon + ' · ' + (45 * (state.weapon + 1)) + ' G';
        $('upgradeButton').disabled = state.gold < 45 * (state.weapon + 1) || state.weapon >= 10;
        $('potionButton').textContent = '補給藥水 ×' + state.potions + ' · 25 G';
        $('potionButton').disabled = state.gold < 25 || state.potions >= 99;
        $('toggleBattle').textContent = state.autoBattle ? '暫停冒險' : '繼續冒險';
        $('battleStatus').style.opacity = state.autoBattle ? '1' : '.65';
        $('characterSelect').value = state.character;
        $('skillSelect').value = state.skill;
        updateMapListState();
        $('expPenalty').textContent = expPenaltyLabel(currentFoe);
        updateBossButton();
        if (craftingNeedsRender) { renderCrafting(); craftingNeedsRender = false; }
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
        state.map = id; currentFoe = pickFoe(map); enemyHp = currentFoe.hp; attackRemainder = 0;
        currentFoe.isBoss = false; state.bossTurn = 0; state.bossPhase = 1; state.bossBleedTurns = 0;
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
      $('toggleBattle').addEventListener('click', () => { state.autoBattle = !state.autoBattle; attackRemainder = 0; pushLog(state.autoBattle ? '你繼續踏上旅途。' : '你在安全處稍作休息。'); save(); render(); });
      $('manualAttack').addEventListener('click', attackNow);
      $('characterSelect').addEventListener('change', (event) => { applyBuild(event.target.value, 0); attackRemainder = 0; pushLog('角色記錄已切換為 ' + characters[state.character].name + '。'); save(); render(); });
      $('skillSelect').addEventListener('change', (event) => { state.skill = event.target.value; attackRemainder = 0; pushLog('自動技能設定已更新。'); save(); render(); });
      document.querySelectorAll('[data-stat]').forEach((button) => button.addEventListener('click', () => {
        const stat = button.dataset.stat;
        if (!state.statPoints) return;
        state.stats[stat] += 1; state.statPoints -= 1;
        if (stat === 'def') currentHp = Math.min(maxHp(), currentHp + 4);
        pushLog('將 1 點素質分配至 ' + stat.toUpperCase() + '。'); save(); render();
      }));
      $('upgradeButton').addEventListener('click', () => {
        const cost = 45 * (state.weapon + 1);
        if (state.gold < cost || state.weapon >= 10) return;
        state.gold -= cost; state.weapon += 1; craftingNeedsRender = true;
        toast('武器強化成功！攻擊力提升。'); pushLog('武器強化至 +' + state.weapon + '。'); save(); render();
      });
      $('potionButton').addEventListener('click', () => {
        if (state.gold < 25) { toast('銀幣不足，無法補給。'); return; }
        if (state.potions >= 99) { toast('生命藥水已達持有上限（99 瓶）。'); return; }
        state.gold -= 25; state.potions += 1; inventoryNeedsRender = true; craftingNeedsRender = true; toast('補給生命藥水 ×1'); pushLog('在旅店補充了一瓶生命藥水。'); save(); render();
      });
      $('inventoryList').addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action]');
        if (!button || button.disabled) return;
        const action = button.dataset.action;
        const itemId = button.dataset.itemId;
        if (action === 'equip') {
          if (equipItem(itemId)) { save(); render(); }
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
        const button = event.target.closest('button[data-equip-action="unequip"]');
        if (!button || button.disabled) return;
        if (unequipItem(button.dataset.slot)) { save(); render(); }
      });

      // 離線期間以同一套戰鬥規則結算，最多累積八小時。
      const now = Date.now();
      const lastSeen = Number.isFinite(state.lastSeen) ? state.lastSeen : now;
      const elapsed = Math.max(0, Math.min(MAX_OFFLINE_MS, now - lastSeen));
      if (elapsed > 0) {
        const beforeKills = state.kills;
        const beforeGold = state.gold;
        simulate(elapsed);
        const earnedKills = state.kills - beforeKills;
        if (elapsed > 60_000) {
          const minutes = Math.floor(elapsed / 60_000);
          const notice = $('offlineNotice');
          notice.style.display = 'block';
          notice.textContent = state.autoBattle
            ? '角色離線了 ' + minutes + ' 分鐘，擊退 ' + earnedKills + ' 隻魔物，獲得 ' + (state.gold - beforeGold) + ' G；SP、MP 已依時間恢復。離線收益最多計算 8 小時。'
            : '角色離線了 ' + minutes + ' 分鐘；冒險已暫停，SP、MP 已依時間恢復。離線恢復最多計算 8 小時。';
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
        const current = Date.now();
        // 以實際經過時間結算；單次最多八小時，與離線收益上限一致。
        const delta = Math.min(MAX_OFFLINE_MS, Math.max(0, current - lastTick));
        lastTick = current;
        simulate(delta);
        render();
        if (current - lastSaveAt >= 5000) save();
      }, 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') save();
      });
      window.addEventListener('pagehide', save);
    })();
