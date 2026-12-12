# Game State v1 — 架構規格

> 狀態：規格基準；尚未完成 Game State v4 存檔遷移。  
> 本文件定義後續模組化的資料責任與相容性原則。

## 1. 架構分層

遊戲資料分為四層：

1. **Game Data**：由 CSV 載入的唯讀定義資料，例如角色、職業、技能、魔物、地圖、裝備定義、配方、任務、成就及經濟參數。不寫入玩家存檔。
2. **Game State**：玩家持久資料，包括角色成長、職業熟練度、技能配置、背包、裝備個體、世界進度、任務及成就。
3. **Runtime State**：戰鬥目標、敵人 HP、Boss 戰鬥狀態、技能冷卻、攻擊計時等。需要跨工作階段恢復的部分必須持久化。
4. **UI State**：目前畫面、展開面板、提示訊息、選取項目及 render dirty flags。純介面狀態不寫入玩家存檔。

## 2. 建議資料結構

    {
      schemaVersion: 4,
      player: {
        characterId: "boris", startingType: 0,
        level: 1, exp: 0, gold: 50, statPoints: 0,
        stats: { stab: 3, hack: 4, dex: 1, agi: 1, int: 1, mr: 2, def: 3 },
        resources: { hp: 200, sp: 970, mp: 60 },
        weaponUpgrade: 0, potions: 5
      },
      classes: {
        activeClassId: null,
        mastery: {
          // [classId]: { level, exp, skillPoints, unlockedSkills, allocatedSkills, selectedBranch }
        }
      },
      skills: {
        activeSkillId: "slash",
        loadouts: {},
        effects: { focusKillsRemaining: 0 }
      },
      inventory: {
        items: {},
        equipment: { weapon: null, head: null, body: null, hands: null, feet: null, accessory: null }
      },
      battle: {
        mode: "normal", mapId: "crandia1",
        enemy: { monsterId: null, hp: null },
        boss: { id: null, turn: 0, phase: 1, bleedTurns: 0 },
        attackRemainder: 0, autoBattle: true
      },
      world: { currentMapId: "crandia1", mapsVisited: [], bossClears: [] },
      quests: { activeQuestId: null, progress: 0, completedQuestIds: [], completedCount: 0 },
      achievements: { unlockedIds: [], bossKills: 0, craftedCount: 0 },
      session: { lastSeen: 0, totalPlayTime: 0 }
    }

此為目標結構示意。實際欄位需在遷移實作時依現有功能逐項核對，不得因示意而丟棄舊存檔欄位。

## 3. 已確認的 RPG 規則

- 角色等級上限：Lv.200；每次角色升級取得 3 點自由屬性點。
- 職業熟練度：每個職業獨立成長，上限 Lv.100。
- 職業熟練度每升一級取得 1 點技能點。
- 職業由玩家首次選擇，選定後永久鎖定；不提供轉職或更換職業。技能樹資料仍依職業 ID 分開保存，以維持存檔相容性。
- 離線收益最多 8 小時；一般魔物可模擬，Boss 離線期間不戰鬥。
- 離線前正在 Boss 戰時，保留 Boss HP／進度，上線後繼續。
- 戰敗懲罰依戰鬥情境區分；Boss 戰敗時每件已裝備物品耐久 -5。
- 強化上限 +30；採已確認的分階段成功率及失敗破壞率。
- 保護符防止裝備破壞，但不保證強化成功。
- 裝備修理需要金幣與材料。

## 4. 裝備個體化

裝備定義與玩家持有的裝備個體必須分離。裝備個體至少包含：

    {
      instanceId: "unique-id",
      equipmentId: "gear_training_blade",
      upgradeLevel: 0,
      durability: 100,
      quality: "common",
      affixes: [],
      gems: []
    }

instanceId 必須唯一。裝備耐久歸零時裝備失效但不消失；修理、強化、破壞及保護符效果由裝備系統處理。

## 5. 模組責任

| 模組 | 資料責任 |
|---|---|
| core/game-state | 建立、讀取、更新及驗證全域狀態 |
| core/save-manager | 序列化、備份、匯入匯出、版本遷移 |
| systems/character-system | 玩家角色與屬性 |
| systems/class-system | 職業熟練度、轉職 |
| systems/skill-system | 技能樹、技能配置、冷卻與效果 |
| systems/combat-system | 戰鬥流程、傷害、Boss |
| systems/equipment-system | 裝備個體、強化、耐久、詞綴 |
| systems/inventory-system | 物品數量與使用 |
| systems/progression-system | 等級、經驗、任務、成就 |
| systems/offline-system | 離線時間及收益結算 |
| systems/world-system | 地圖、解鎖與探索 |
| ui/ui-controller | 畫面呈現及使用者操作 |

系統不得任意修改其他模組的內部資料；應透過明確 API 或事件傳遞變更。

## 6. v3 → v4 存檔遷移

目前正式程式為 SAVE_VERSION = 3，讀檔仍將角色等級限制在 99。v4 遷移必須：

1. 解析並驗證 v3 存檔。
2. 將舊欄位映射至新命名空間。
3. 對每個欄位執行型別、範圍、引用 ID 驗證。
4. 將等級上限與經驗規則改為 Lv.200 相容；不可直接清除超過舊上限的經驗。
5. 保留原始 v3 備份。
6. 新結構完整驗證成功後才寫入 v4。
7. 遷移失敗時不得覆蓋原存檔；匯入存檔亦必須經過同一套正規化與驗證流程。

建議採用「先寫暫存、驗證、再原子式替換」的保存策略；若瀏覽器儲存介面無法提供真正原子性，必須以雙備份及回復流程達成等效保護。

## 7. 實作順序

1. 純函式及資料解析器抽離。
2. 建立 Game State facade，逐步收斂分散的 runtime 變數。
3. 建立 v3 → v4 正規化、驗證及遷移。
4. 拆分角色、背包、裝備、職業、技能、戰鬥及離線系統。
5. 最後拆分 UI，並執行舊存檔、匯入匯出、戰鬥、Boss、離線及手機回歸測試。

## 8. 相容性與實作限制

- 不得一次重寫整個主程式；採小批次、可回退的行為保持式重構。
- 每批修改先檢查 script 載入順序、全域 API、狀態讀寫及事件依賴。
- 不得在沒有經驗曲線平衡測試前，直接將舊公式延伸至 Lv.200。
- 不得讓離線模擬觸發 Boss 戰鬥或 Boss 掉落。
- 本規格不代表所有示意欄位已經實作；每個系統完成後需更新測試與規格狀態。


## 9. 實作進度（2026-12-12）

| 項目 | 狀態 | 說明 |
|---|---|---|
| 成長系統 | 已完成 CSV 化第一版 | `database/level_progression.csv` 提供 Lv.1～200 門檻；`systems/progression-system.js` 驗證並讀取資料；每次 EXP 發放最多升 1 級，超額 EXP 保留。遊戲目前仍維持 Lv.99 可遊玩上限，高階內容暫不擴充，日後需要時再啟用。 |
| 純工具抽離 | 已完成第一批 | `core/utils.js` |
| Boss 能力解析器抽離 | 已完成第一批 | `data/boss-abilities.js` |
| Game State store | 已建立相容層 | `core/game-state.js`；提供 getState、update、replace、snapshot、subscribe |
| 存檔儲存介面 | 已抽離並加強格式保護 | `core/save-manager.js`；寫入前要求有效 JSON 物件，備份恢復時拒絕陣列及非物件 JSON |

| 存檔匯入結構驗證 | 已抽離並整合 | `core/save-validator.js`；先檢查根物件、版本、必要欄位、容器型別及數值型別，再交由同一個 Save Normalizer 正規化後寫入。 |
| v3 → v4 遷移器 | 尚未啟用 | 目前不變更存檔 schema；仍須先定義 Lv.200 經驗曲線及完整欄位映射。 |
| 存檔正規化 | 已抽離第一版 | `core/save-normalizer.js`；以依賴注入接收 CSV 定義資料，保留 v3 欄位正規化行為；讀檔及備份回復仍由 main.js 協調 |

| Save Normalizer 載入與整合 | 已完成第一版 | HTML 於 main.js 前載入；`loadState()` 改由 normalizer 處理資料正規化。已完成語法及基本模擬測試，尚未完成真實瀏覽器回歸。 || 狀態資料結構 v4 | 尚未實作 | 目前仍保留 v3 存檔格式及欄位 |
| 系統直接修改 state | 尚未完全收斂 | 舊系統仍持有相容的 state 參考；後續需逐步改用 store API |

目前 `game-state.js` 是過渡期狀態容器，不代表所有遊戲系統已改為透過 `update()` 修改狀態。此限制是刻意保留，以避免一次改動大量既有邏輯。


### 9.1 成長系統資料規格（CSV 第一版）

- 經驗門檻資料位於 `database/level_progression.csv`，包含 Lv.1～Lv.200 共 200 筆。
- 欄位：
  - `level`：目前等級。
  - `exp_required`：從目前等級升至下一級所需經驗；Lv.200 為 0。
  - `cumulative_exp`：從 Lv.1 累積到該等級起點所需經驗。
- 目前 CSV 數值依既有公式 `30 + 18 × L²` 產生，僅將公式資料化，尚未宣告為最終平衡曲線。
- `progression-system.js` 啟動時驗證資料筆數、等級連續性、整數、累積經驗一致性及最高級設定；資料不完整或錯誤時停止初始化，避免使用錯誤門檻。
- 每次呼叫經驗結算最多提升 1 級。若本次 EXP 超過門檻，只扣除目前等級的一級門檻，剩餘 EXP 保留；下次取得 EXP 時才再檢查一次升級。
- 存檔正規化不再自動消耗超額 EXP 或連續升級，避免重新載入時繞過「一次只升一級」規則。
- 每次升級取得 3 點自由屬性點。
- 遊戲目前仍維持可遊玩上限 Lv.99（SAVE_VERSION 仍為 v3）；CSV 先完整保留 Lv.1～200 的資料結構，Lv.100～200 地圖、魔物及其他高階內容暫不擴充，待實際遊玩進度接近時再規劃與啟用。
- 現有等級差距經驗倍率維持不變；高階內容尚未擴充前，不應將 Lv.200 設為目前可遊玩的等級上限。

### 9.2 怪物詞綴資料庫（第一階段；資料已建立、尚未啟用）

**資料分離原則：原始怪物定義與詞綴定義分開保存，遭遇生成時才組合成 Monster Instance。** 不在 `monsters.csv` 內複製或改寫詞綴後的怪物數值，避免基礎資料污染，也讓同一隻怪物可依生成結果形成不同個體。

資料檔案：

| 檔案 | 責任 |
|---|---|
| `monsters.csv` | 原始怪物基礎素質、掉落及 Boss 標記；保持獨立 |
| `monster_affixes.csv` | 60 種詞綴定義、分類、T1～T5 階級、稀有度、權重、難度分數及效果摘要 |
| `monster_affix_effects.csv` | 詞綴效果代碼、數值、觸發時機及作用目標 |
| `monster_affix_rules.csv` | 怪物稀有度、詞綴數量、最高階級、生成率、最低怪物／地圖等級及難度上限 |
| `monster_affix_compatibility.csv` | 互斥詞綴、同效果族限制及獎勵倍率合併規則 |

詞綴數量：T1 20 種、T2 15 種、T3 12 種、T4 8 種、T5 5 種，共 60 種。分類包含攻擊、防禦、生命、速度、元素、控制、特殊及財富八類。資料庫預留擴充至 150 種以上，不需改動原始怪物資料結構。

**運算方式（目標規格）：**

1. 讀取 `monsters.csv` 的基礎怪物定義。
2. 依地圖、怪物等級及生成規則決定怪物 rank。
3. 從 `monster_affixes.csv` 依階級、權重、等級門檻篩選詞綴。
4. 套用 `monster_affix_compatibility.csv` 排除互斥組合，並以難度分數及規則上限限制組合。
5. 將原始怪物、rank、詞綴 ID 與生成種子組合為單一 Monster Instance；有效 HP、ATK、DEF、獎勵等由統一計算器推導。
6. 戰鬥期間固定詞綴，不可因 render、攻擊或計時重新抽選。存檔至少保存 instance ID、monster ID、rank ID、affix IDs、生成種子及目前 HP；若效果有持續狀態，亦須保存剩餘回合／時間。
7. 線上與離線共用同一套實例生成及數值計算規則，避免收益不一致。

建議的 Monster Instance 概念結構：

    {
      instanceId: "unique-id",
      monsterId: "mon_poison_scorpion",
      rankId: "elite",
      affixIds: ["atk_brutal", "control_toxic"],
      seed: 123456789,
      currentHp: 0,
      runtimeEffects: []
    }

**排除與安全限制：**

- Boss 不套用一般怪物詞綴；沿用獨立 Boss 能力與階段系統。
- 精英怪物仍屬一般遭遇類型；若未來新增精英 Boss，必須明確標記為 Boss，離線不得觸發 Boss 戰鬥或掉落。
- 詞綴效果代碼目前只是資料契約，尚未代表戰鬥效果已實作。
- 生成率、難度分數、數值倍率及等級門檻均為初始平衡提案，須經實際戰鬥測試調整。
- 本階段只建立 CSV、載入資料夾檢查及規格；尚未修改怪物生成、戰鬥、掉落、離線模擬或存檔行為。


### 9.3 Monster Instance 與詞綴生成模組（第一版；尚未接入戰鬥）

已新增模組：

| 檔案 | 責任 |
|---|---|
| `js/systems/monster-affix-system.js` | 驗證詞綴／效果／規則／相容資料；以 seed 決定怪物 rank 與詞綴；檢查互斥及難度上限；計算已支援的基礎素質與 EXP／金幣／掉落倍率 |
| `js/systems/monster-instance.js` | 建立可序列化的怪物個體、驗證並還原存檔個體、更新目前 HP |

**API 與資料契約：**

- `TalesWeaverMonsterAffixSystem.create({ affixes, effects, rules, compatibility })` 建立生成器。
- `generator.generate(monsterDefinition, { seed, mapLevel })` 回傳 `rankId`、`affixIds`、`seed`、`stats` 與難度分數。
- 生成使用可重現的 seeded PRNG；相同 CSV、怪物定義及 seed 會產生相同 rank、詞綴及素質。
- Boss 由生成器回傳 `rankId: "boss"`、空詞綴清單及原始素質，不會抽取一般怪物詞綴。
- `TalesWeaverMonsterInstance.create(definition, generated, options)` 建立 instance；`restore(saved, definitions, affixDefinitions)` 驗證引用並還原；`setCurrentHp(instance, hp)` 將 HP 限制在 0～最大 HP。
- Instance 保存 `schemaVersion`、`instanceId`、`monsterId`、`rankId`、`affixIds`、`seed`、生成後 `stats`、`currentHp` 及 `runtimeEffects`。

**第一版計算範圍：**

- 已計算：HP、ATK、DEF、MATK、MDEF，以及 CSV 有提供對應 effect code 時的 EXP／金幣／掉落倍率（以 dropMultiplier 回傳）。
- 同一素質的百分比效果採加總後套用，並受該怪物 rank 的 `max_stat_multiplier_pct` 上限限制；獎勵倍率受 `max_reward_multiplier_pct` 限制。
- 控制、元素、召喚、護盾、閃避、反傷等需戰鬥事件或持續狀態的效果，目前只保留 effect 定義，不執行實際戰鬥行為。
- 詞綴不足規則數量時，生成器會在候選不足或難度上限阻擋時回傳可合法生成的較少詞綴，不會突破組合上限。

**目前界線：**

- HTML 已載入兩個模組，但 `main.js` 尚未呼叫生成器；現有遭遇生成、戰鬥、掉落與離線結算不受影響。
- 尚未將 Monster Instance 寫入現有 v3 存檔；正式接入前需設計向下相容的戰鬥狀態保存／還原，以及唯一 instance ID 的生成來源。
- 本版 `createdAt` 僅供記錄，不參與生成結果；若要確保重載後一致，應保存完整 instance snapshot，而不是只保存 seed 後依賴可能已更新的 CSV 重算。
- 目前僅提供模組 API，尚未完成真實瀏覽器與手機測試。


### 9.4 Monster Instance 存檔整合（第二階段；已接入保存與還原，尚未套用戰鬥效果）

**本階段已完成：**

- `main.js` 載入四份怪物詞綴 CSV，建立共用 `MonsterAffixSystem`。
- 一般怪物首次進入遭遇時建立 Monster Instance；擊敗怪物、切換地圖或離開 Boss 戰後產生下一隻一般怪物時，建立新的個體。
- Boss 不建立一般怪物個體，`monsterInstance` 保持 `null`。
- 存檔增加可選欄位 `monsterInstance`，包含完整 snapshot：schemaVersion、instanceId、monsterId、rankId、affixIds、seed、生成後 stats、currentHp、rewardGold、runtimeEffects、createdAt。
- 每次保存時同步目前怪物 HP 至個體 snapshot，並保存本次遭遇已抽出的金幣值 rewardGold；讀檔時先確認怪物 ID、rank ID、詞綴 ID、數值範圍及目前 HP，再還原個體與金幣值，避免重新載入時重抽本次遭遇的金幣。
- 舊版 v3 存檔沒有 `monsterInstance` 時仍可載入；首次建立新個體後，在正常存檔時寫入新欄位。SAVE_VERSION 維持 3，未強迫玩家遷移或重開。
- 匯入存檔驗證器增加個體 snapshot 結構檢查；Normalizer 會依目前地圖與 CSV 定義再次驗證引用，無效個體資料會被忽略並重新建立，不會因此丟棄玩家其他進度。
- 修正一般怪物保存索引：使用怪物 ID 對應地圖配置索引，避免因遭遇物件是複製物件而無法正確取得陣列索引。

**重要限制：**

- 本階段已生成並保存 rank／詞綴／有效素質資料，但尚未把這些數值套用到玩家與怪物的傷害、攻速、閃避、狀態效果、EXP、金幣或掉落計算；因此目前遊戲難度及獎勵不應因本次改動而改變。
- 離線模擬仍沿用原本戰鬥規則；離線擊敗怪物後會建立下一個一般怪物個體，但尚未執行詞綴的戰鬥行為。
- Instance snapshot 儲存生成後的 stats，不依賴重載時重新計算數值；CSV 更新不會改變已存在個體的已保存素質。
- SAVE_VERSION 仍為 3；未來若加入更多 runtime effect 欄位，需擴充個體 schemaVersion 與驗證規則，不應直接破壞既有 snapshot。
- 尚未完成真實瀏覽器、手機、長時間離線及匯入／匯出回歸測試。


### 9.5 怪物有效素質接入戰鬥（第三階段第一批；已接入，待瀏覽器回歸）

**已接入的有效素質：**

- 一般怪物的有效 HP、ATK、DEF 由目前遭遇的 Monster Instance snapshot 提供；沒有有效個體時回退至原始怪物定義。
- 玩家物理攻擊以有效 DEF 計算減傷；魔法攻擊以有效 MDEF 計算減傷。
- 一般怪物反擊以有效 ATK／MATK 計算傷害。
- 最大 HP、目前 HP 上限、HP 顯示、HP bar、存檔 HP、死亡後怪物 HP 重置均使用同一個有效最大 HP。
- Boss 一律回退至原始 Boss 定義，沿用原有 Boss 階段與能力，不使用一般怪物詞綴。
- 離線模擬呼叫與線上相同的 simulate → performSelectedSkill → strike／enemyRetaliates 流程，因此使用同一有效素質來源。

**本批尚未啟用：**

- 怪物攻速、DEX／AGI、命中、閃避、暴擊、護甲穿透、反傷、吸血、再生、元素、控制、召喚等事件型效果。
- 詞綴的 EXP、金幣及掉落倍率；一般怪物獎勵仍沿用原有結算路徑。Boss 獎勵完全不變。
- UI 尚未顯示怪物 rank 與詞綴名稱。

**資料單位：**

- monster_affix_effects.csv 的 effect_value 對百分比效果以比例值儲存，例如 0.1 代表 10%，0.15 代表 15%；生成器先加總同一素質的效果，再依 rank 的 max_stat_multiplier_pct 上限套用。
- 生成器將百分比套用於原始素質後取整；HP 最低為 1，其餘素質最低為 0。

**注意事項：**

- Monster Instance 生成後保存完整有效素質；重新載入不重新抽詞綴或重算已保存素質。
- 舊 v3 存檔沒有個體 snapshot 時，首次載入會建立新個體；這是既有相容行為，舊存檔第一次升級此功能時，遭遇可能會生成詞綴。
- 已完成 JavaScript 語法檢查與模組層測試；尚未完成真實瀏覽器、手機、長時間離線及實際戰鬥回歸測試。


### 9.6 怪物特殊戰鬥效果（第三階段第二批；第一組已實裝）

本批將一般怪物詞綴的部分事件效果接入 `main.js`，並使用 Monster Instance 的 `runtimeEffects` 保存一次性觸發狀態。Boss 不讀取一般怪物詞綴效果。

**已實裝效果：**

| Effect Code | 效果 | 執行規則 |
|---|---|---|
| `proc_regen_per_second` | 再生 | 每秒依最大 HP × effect_value 回復；以累積小數餘額處理短 tick，最高每秒 5% 最大 HP。 |
| `proc_lifesteal` | 吸血 | 怪物成功命中玩家後，依本次實際傷害 × effect_value 回復 HP，不超過最大 HP。 |
| `proc_reflect` | 反射 | 玩家命中怪物時，依本次傷害 × effect_value 反射給玩家。 |
| `proc_first_strike` | 先制重擊 | 怪物首次成功攻擊額外增加 effect_value 比例傷害；同一個體只觸發一次。 |
| `proc_guard_low_hp` | 低血量守勢 | 怪物 HP 不高於 30% 時，玩家造成的傷害依 effect_value 比例降低。 |
| `proc_survive_lethal` | 不屈 | 首次受到致命傷害時，以最大 HP × effect_value 保留生命；同一個體只觸發一次。 |

**持久化與離線：**

- `runtimeEffects` 保存 `regen` 的小數累積值，以及 `first_strike_used`、`unyielding_used` 等一次性狀態；既有 v3 normalizer 與 validator 已接受有限數量的純物件狀態。
- 再生透過共用 `advanceResources(ms)` 執行；線上計時與離線模擬都呼叫同一函式，因此不會因模式不同而採用不同再生公式。玩家暫停自動戰鬥時不會觸發怪物再生。
- 反射造成玩家死亡時，使用共用戰敗處理，避免只扣 HP 卻未執行恢復與費用規則。
- 這些效果只作用於一般怪物；Boss 使用原本獨立能力。
- 戰鬥區敵人資訊會顯示非普通階級名稱與已生成的詞綴名稱，方便玩家辨識目前遭遇的個體。

**尚未實裝：**

- 中毒、冰凍、緩速、沉默、弱化、元素追加傷害、召喚、分裂、鏡像、週期護盾及高階階段技能。
- 怪物攻速、命中、閃避、暴擊及玩家護甲穿透等純數值／戰鬥公式效果。
- EXP、金幣及物品掉落倍率；仍保留既有獎勵結算，避免本批同時改變經濟平衡。

**驗證範圍：**

- JavaScript 語法編譯、effect code 與 CSV 對應、runtimeEffects 存檔欄位相容性及共用線上／離線函式路徑已檢查。
- 尚未完成真實瀏覽器與手機遊玩、長時間離線及各詞綴組合的平衡測試；effect_value 的遊戲平衡仍需實際測試調整。


### 9.7 怪物階級 UI 與獎勵倍率接入（第三階段第三批；本次完成）

**階級與詞綴 UI：**
- 戰鬥區在怪物名稱正下方獨立顯示階級標籤及詞綴標籤，不再把詞綴藏在等級／HP 資訊列尾端。
- 普通怪物也固定顯示「普通怪物」及「無特殊詞綴」；強化、稀有、菁英、傳說菁英顯示各自階級名稱及實際抽中的詞綴。
- Boss 顯示「區域首領」，不顯示一般怪物詞綴。
- 標籤使用文字與不同視覺樣式區分，不依賴顏色作為唯一資訊。

**獎勵倍率接入：**
- EXP：沿用生成器輸出的 stats.exp，擊殺結算使用有效個體素質；再套用等級差距與專注技能倍率。
- 金幣：生成個體時依生成後 goldMin／goldMax 抽取一次 rewardGold，保存於 Monster Instance；擊殺時以該值結算並計算戰鬥維護費，重新載入不重抽。
- 一般物品掉落：原始掉落率乘以個體 dropMultiplier，最高 100%。
- 裝備掉落：既有裝備掉落機率乘以同一 dropMultiplier，最高 100%；原本每 100 次擊殺保底規則維持。
- Boss 沿用原本 EXP、金幣與掉落路徑，不套用一般怪物詞綴獎勵倍率。
- 掉落倍率受生成器 max_reward_multiplier_pct 上限限制；主程式另將執行倍率限制在 1～3 倍，避免異常資料放大獎勵。

**尚未啟用的效果：**
- 中毒、冰凍、緩速、沉默、弱化、元素追加傷害、召喚、分裂、鏡像、週期護盾及高階階段技能。
- 怪物攻速、命中、閃避、暴擊、護甲穿透等戰鬥參數。
- 上述效果需要玩家狀態持久化、狀態持續時間／觸發機率及離線時間推進規則；未定義前不啟用，避免線上與離線結果不一致。

**測試與限制：**
- 已檢查主程式語法、生成器獎勵倍率、金幣個體快照、掉落倍率套用點、UI 元素及 Boss 排除路徑。
- 尚未完成真實瀏覽器／手機 UI、實際掉落統計與長時間離線回歸測試。


### 9.8 怪物詞綴玩家狀態效果（第四階段第一批）

**本批已接入：**
- 中毒（poison）：觸發後持續 5 秒，每秒依玩家最大 HP 的 1% 造成持續傷害。
- 緩速（slow）：觸發後持續 4 秒，攻擊間隔增加 25%；已接入共用線上／離線攻擊計時。
- 凍結（freeze）：觸發後持續 2 秒，阻止玩家完成本次自動戰鬥行動。
- 攻擊弱化（weaken_atk）：持續 6 秒，降低物理及魔法攻擊 20%。
- 防禦弱化（weaken_def）：持續 6 秒，降低物理及魔法防禦 20%。
- 震盪（stagger）：以短時間緩速狀態表現。
- 火焰追加傷害：觸發時增加本次怪物攻擊傷害的 15%。

**機制規則：**
- 詞綴 CSV 的 effect_value 作為觸發機率；觸發機率限制在 0～75%。
- 玩家狀態存放於 Game State 的 playerStatusEffects，不混入怪物個體 runtimeEffects。
- 狀態剩餘時間與中毒小數 tick 累積值會保存；讀檔時只接受白名單狀態及有限數值。
- 狀態時間與中毒傷害透過共用 advanceResources(ms) 推進，線上及離線模擬共用同一路徑。
- Boss 不套用一般怪物詞綴狀態效果。
- 凍結會阻止玩家完成當次自動戰鬥行動，魔物仍可反擊；緩速會延長玩家攻擊間隔。
- 沉默、雷擊／風暴、恐懼領域、召喚、分裂、鏡像及高階階段效果仍未實裝。

**測試限制：**
- 本次尚未完成瀏覽器與手機實際戰鬥測試；狀態觸發機率、持續時間及傷害比例屬初始平衡值，需後續實測調整。


### 9.9 怪物戰鬥數值詞綴（第四階段第二批）

**本批已接入的數值效果：**
- stat_accuracy_pct：提高怪物命中率，以基礎命中率乘上 (1 + 加成) 計算。
- stat_attack_speed_pct：提高怪物攻擊頻率；採回合制額外攻擊累積，每累積滿 100% 加成觸發一次額外攻擊，餘額保存於 Monster Instance.runtimeEffects。每次玩家行動最多額外觸發 2 次。
- stat_evasion_pct：降低玩家命中怪物的機率。
- stat_crit_pct：提高怪物暴擊機率；暴擊傷害倍率暫定 1.5 倍。
- combat_armor_pen：怪物攻擊時忽略玩家部分物理／魔法防禦。
- stat_damage_pct：提高怪物造成的傷害。
- stat_damage_reduction：降低怪物受到的玩家傷害。

**資料與運算：**
- Monster Affix System 將效果計算為 Monster Instance.stats 的百分比欄位；數值效果受 rank 的 max_stat_multiplier_pct 上限限制。
- 命中、攻速、閃避、暴擊、破甲、傷害加成及減傷使用加法累積，不會被當成怪物原始素質乘算。
- Monster Instance 保存完整數值；Normalizer 僅接受白名單數值欄位，Validator 檢查有限、非負數值與百分比上限。
- 玩家攻擊怪物時，使用怪物有效 AGI／閃避率計算命中，並套用怪物傷害減免。
- 怪物攻擊玩家時，使用怪物有效 DEX／命中加成、暴擊率、傷害加成及護甲穿透計算傷害。
- 額外攻擊以玩家行動為基準累積，因此線上與離線共用同一個行動結算路徑；攻速累積餘額隨 Monster Instance 存檔。

**本批未新增資料效果：**
- 怪物暴擊傷害加成沒有對應 effect_code，因此目前只採固定 1.5 倍暴擊傷害，不新增虛構 CSV 欄位或詞綴。
- 怪物技能命中、元素抗性、格擋及玩家命中／閃避成長仍未納入本批。

**測試限制：**
- 需要完成語法、資料生成、存檔欄位與公式單元測試；尚未完成瀏覽器、手機及實際戰鬥平衡測試。


## 10. 裝備系統第一階段：資料基礎與純規則模組

**本階段已建立：**
- `database/equipment_quality.csv`：Common、Uncommon、Rare、Epic、Legendary、Mythic 六階品質，定義基礎素質倍率及詞綴數量區間。
- `database/equipment_affixes.csv`：建立 23 種裝備詞綴，涵蓋攻擊、防禦、生命、角色能力及戰鬥次級屬性。
- `database/upgrade_rates.csv`：建立 +1 至 +30 強化成功率與失敗破壞率，依 v1.2 已確認分段數值。
- `database/upgrade_protection.csv`：普通保護符可防止裝備破壞，但不保證強化等級保留。
- `database/durability.csv`：基礎耐久 100；耐久歸零時裝備失效但不消失；Boss 戰敗每件已裝備物品 -5 耐久。
- `js/systems/equipment-system.js`：純規則模組，提供裝備個體建立、個體驗證、品質與詞綴素質計算、強化判定及修理函式。
- `data-loader.js` 已將五份裝備資料納入本地資料夾必要 CSV；HTML 已載入 equipment-system 模組。

**個體資料欄位：**
`schemaVersion`、`instanceId`、`equipmentId`、`upgradeLevel`、`durability`、`maxDurability`、`quality`、`affixes`、`gems`、`createdAt`。

**強化規則：**
- 強化上限 +30。
- 成功率：+1～+5 95%；+6～+10 85%；+11～+15 70%；+16～+20 55%；+21～+25 40%；+26～+30 25%。
- 失敗後破壞率依階段為 0%、1%、3%、5%、8%、12%；實際破壞機率為「失敗率 × 失敗後破壞率」。
- 普通保護符阻止破壞，但失敗仍可能降級；不承諾保留強化等級。

**尚未完成：**
- 本階段是資料與純規則模組建置，尚未把舊背包及裝備欄轉換成 Equipment Instance。
- 尚未接入掉落、穿脫、屬性計算、裝備 UI、強化消耗、修理費用及材料扣除。
- 尚未建立裝備個體存檔遷移；SAVE_VERSION 維持 3，舊存檔尚未變更。
- 裝備詞綴的抽選池、各品質掉落權重、強化金幣／素材成本、修理成本尚待後續平衡。


## 11. 裝備個體系統整合（第一輪完成）

### 11.1 資料模型與唯一個體

- `equipment.csv` 與 `items.csv` 繼續作為裝備定義資料；定義資料不保存玩家個別強化狀態。
- 玩家持有的裝備改存於 `equipmentInstances[]`，每件個體具有唯一 `instanceId`。
- 個體欄位：`schemaVersion`、`instanceId`、`equipmentId`、`upgradeLevel`、`durability`、`maxDurability`、`quality`、`affixes[]`、`gems[]`、`createdAt`。
- `equipment[slot]` 改存 `instanceId`；裝備欄不再存放物品定義 ID。
- 背包中的素材仍以物品 ID 與數量堆疊；裝備則逐件保存，不可堆疊。裝備個體持有上限為 5000；舊存檔若超過此上限，未轉換的剩餘裝備仍保留為舊式堆疊，玩家可逐件轉換，不直接刪除。
- 裝備掉落及裝備製作都會建立新個體；裝備替換／卸下只改變槽位參照，不複製或銷毀個體。

### 11.2 品質、詞綴及數值

- 品質：Common、Uncommon、Rare、Epic、Legendary、Mythic。
- 品質素質倍率：1.00、1.08、1.18、1.32、1.50、1.70。
- 品質抽選權重由 `equipment_quality.csv` 的 `drop_weight` 定義：62、22、10、4.5、1.3、0.2（總和 100）。
- 詞綴數量區間依品質資料列的 `affix_min`／`affix_max`；候選詞綴依裝備等級範圍及 `weight` 權重抽選，同一裝備不重複抽到同一 affix ID。
- `equipment_affixes.csv` 定義 23 種基礎詞綴，涵蓋角色屬性、攻防、生命／資源及命中、閃避、暴擊、攻速、減傷。
- 舊裝備遷移時使用 Common、0 強化、100 耐久、無隨機詞綴，以保留原始裝備定義數值；新掉落及製作裝備才使用品質／詞綴隨機生成。
- 裝備素質 = 定義素質 × 品質倍率 × (1 + 強化等級 × 5%)，再加上裝備詞綴。此倍率為目前第一輪平衡基準，後續須依實際戰鬥測試調整。

### 11.3 強化、保護符及材料消耗

- 強化上限 +30；成功率及失敗破壞率讀取 `upgrade_rates.csv`。
- 實際破壞機率 = (1 − 成功率) × 失敗後破壞率；程式先判定強化失敗，再依條件破壞率判定是否破壞。
- 每次強化消耗 `equipment_upgrade_costs.csv` 指定的金幣與素材。
- 普通保護符由配方製作；使用後消耗 1 個保護符，防止本次失敗破壞，但不保證保留強化等級。保護後仍可能降級。
- 強化破壞時，個體從持有清單移除；若該個體正穿戴，對應裝備槽同步清空。

### 11.4 耐久與修理

- 新裝備基礎耐久 100，讀取 `durability.csv`。
- 耐久歸零時裝備不消失，但停止提供所有屬性與戰鬥加成。
- Boss 戰敗時，每件已裝備個體耐久 -5；不影響背包中未裝備的裝備。
- 修理依 `equipment_repair.csv` 計算金幣及素材消耗，恢復至最大耐久。
- 裝備欄與背包 UI 均可查看耐久；已裝備與未裝備的損壞裝備均可修理。

### 11.5 舊存檔相容

- `SAVE_VERSION` 維持 3，新增 `equipmentInstances` 可選欄位，不強迫重開遊戲。
- 載入舊存檔時，將舊背包內每件裝備堆疊展開成獨立個體；舊裝備欄中的物品 ID 轉成個體 ID。
- 舊裝備保留原裝備定義、部位及原本屬性；以 Common、+0、100/100 耐久、無詞綴初始化，避免舊裝備因新品質倍率或隨機詞綴而被任意改強。
- 新存檔以個體 ID 保存裝備欄；Normalizer 可讀取舊物品 ID 與新個體 ID，Validator 驗證個體結構。
- 匯入／讀取的無效個體會被排除；裝備槽若引用不存在的個體則清空該槽，不會以錯誤 ID 套用其他裝備。
- 存檔版本未升級；實際部署後仍應以既有玩家存檔做一次匯入／匯出與回復測試。

### 11.6 本輪驗證範圍與限制

- 新增 Node.js 自動檢查工作流程：檢查 `TalesWeaver/js` 全部 JavaScript 語法，並執行裝備系統單元測試。
- 單元測試涵蓋個體建立與驗證、品質／詞綴生成、強化數值、耐久歸零、修理、強化成功／失敗及保護符防破壞。
- 尚未完成真實瀏覽器／手機測試、實際舊存檔匯入／匯出測試、長時間離線與裝備掉落統計。
- 品質倍率、強化每級 5% 成長、品質權重及金幣／素材成本屬第一輪平衡參數，並非最終平衡定案。


## 12. NPC 商店系統（第一版）

- NPC 定義由 `database/npcs.csv` 管理；商品清單及售價由 `database/shop_inventory.csv` 管理。
- `systems/shop-system.js` 負責驗證 NPC、商品引用、價格、等級門檻與收購價格，提供 NPC 查詢、商品清單及收購報價 API。素材收購商同時收購 `sellable=true` 的裝備定義，但交易時以單件 Equipment Instance 為單位。
- 初始 NPC：
  - 武器防具商人：販售基礎至終階武器、防具；商品依角色等級開放。
  - 雜貨商人：販售生命藥水及普通保護符。
  - 素材收購商：依 `items.csv` 的 `sell_price` 收購可交易的一般素材及未裝備的裝備個體；裝備逐件出售，不合併堆疊。
  - 裝備工匠：提供裝備強化、保護強化及修理操作。
- 商品庫存目前採無限供應（`stock_limit=-1`）；有限庫存及刷新週期尚未實作。
- 購買裝備會呼叫既有裝備個體生成流程，生成品質與詞綴；藥水則直接增加角色藥水數量。
- 背包不提供直接出售按鈕；未裝備裝備個體需至素材收購商逐件出售。已穿戴裝備不可出售，必須先卸下。裝備售價目前沿用 items.csv 基礎 sell_price × NPC buyback_rate，未額外對強化與詞綴估價。
- NPC 選擇屬 UI 狀態，不寫入存檔；交易直接更新既有金幣、背包與裝備個體資料，SAVE_VERSION 維持 3。
- 自動測試涵蓋 NPC 與商品資料驗證、等級限制、收購價格及非法商品引用。
- 尚未完成真實瀏覽器／手機 UI 操作測試與商店經濟長期平衡測試。


### 9.6 怪物詞綴戰鬥行為補完（第一批）

本批將以下 effect code 接入一般怪物線上與離線共用戰鬥流程：

- `proc_silence`：機率沉默 3.5 秒；沉默期間不能施放技能，但仍可普通攻擊。狀態納入存檔匯入驗證。
- `proc_split_on_death`：致死時最多分裂兩次，每次以原始最大 HP 比例建立較弱個體生命階段；不額外結算 EXP、金幣、掉落、任務擊殺及成就，避免重複刷取。
- `proc_execute_player`：玩家 HP 低於 30% 時提高該次魔物傷害。
- `proc_shield_periodic`：每四次玩家命中啟動一次吸收護盾。
- `proc_shield_low_hp`：魔物 HP 低於 30% 時一次性啟動護盾。
- `proc_element_lightning`、`proc_element_surge`、`proc_primal_elements`：雷擊追加傷害、元素風暴隨機火／冰／雷效果、原初元素循環追加傷害及弱化。
- `proc_summon_minion`、`proc_apocalypse_summon`：魔物生命低於 70% 時召喚支援單位；每三次魔物反擊追加協同傷害，單次召喚數上限 3。
- `proc_dread_aura`：每四次魔物攻擊施加攻擊及防禦弱化。
- `proc_mirror_clone`：生命低於 50% 時建立額外護盾，護盾存在期間降低玩家命中率。
- `proc_phase_cataclysm`、`proc_phase_eternal`：生命低於 50% 進入高階階段；災厄提高攻擊，永恆立即恢復生命並持續再生。
- `proc_world_guard`：每五次玩家命中觸發特殊防禦，減免部分傷害並反擊。
- 分裂、護盾、鏡像、召喚、階段及計數器狀態存入 Monster Instance 的 `runtimeEffects`，沿用既有存檔 snapshot。

平衡數值（護盾倍率、觸發頻率、元素追加比例、分裂生命比例及階段攻擊倍率）屬第一版實作參數，尚未經長時間實戰平衡；需依後續戰鬥數據調整。Boss 仍使用獨立 Boss 能力，不套用一般怪物詞綴。


### 9.7 戰鬥機制補充與資料稽核修正

- 時序扭曲（`proc_haste_window`）已加入每四次魔物攻擊啟動、持續兩個行動窗口的攻速加成。
- 攻擊弱化同時作用於物理及魔法攻擊；修正魔法傷害重複套用弱化倍率的問題。
- 世界守護反擊造成玩家 HP 歸零時，改為先完成本次傷害結算，再處理戰敗，避免戰敗恢復流程提前重設魔物 HP。
- 玩家可同時保存六種狀態效果，沉默納入 normalizer、validator 及存檔上限。
- 成就資料修正：目前遊戲實際等級上限為 Lv.99，因此原 Lv.100／150／200 成就改為 Lv.90／95／99；「首領討伐 5／20 次」改用累計 Boss 擊殺數，只有「擊敗 7 種首領」使用不同 Boss 數量。
- 鏡像目前以額外護盾及降低玩家命中率表現，召喚單位以週期性協同傷害表現；兩者尚未建立可獨立選取／擊殺的副單位實體。分裂則以最多兩段額外生命階段實作。

- 離線模擬明確帶入 offline 模式；若離線前正處於 Boss 戰，僅恢復 SP／MP，不推進首領回合、不造成傷害、不觸發戰鬥狀態或獎勵，保留 Boss HP、階段與回合。線上即時模擬仍可正常自動戰鬥 Boss。

- 成就可達成性稽核：Boss 擊殺與不同 Boss 數量上限均依目前 7 個區域首領計算；任務完成上限依 7 個不可重複任務計算。原本不可達成的 Boss 10／20 次、任務 10／20 次成就改為可達成的魔物擊殺與任務進度門檻，資料測試會驗證所有有限上限條件。


## 13. 全遊戲程式與生態稽核（2026-12-12）

### 已完成的靜態與自動檢查

- 所有 `js/**/*.js` 通過 Node.js 語法檢查。
- 裝備系統、存檔驗證、NPC 商店、怪物詞綴戰鬥接線、怪物詞綴生成器及遊戲資料完整性測試納入 GitHub Actions。
- 資料完整性測試檢查地圖／魔物／Boss／掉落物／裝備／配方／任務／詞綴／商店商品引用，以及成就條件是否超出現有內容上限。
- 存檔匯入驗證拒絕重複裝備 instanceId；沉默狀態可通過驗證及正規化。
- 離線 Boss 戰與背景分頁恢復均走 offline 模式，Boss HP／階段／回合不會在離線期間推進。
- 戰鬥 UI 顯示目前啟動中的護盾、召喚、分裂、鏡像及高階階段狀態。

### 目前遊戲內容規模

| 資料 | 數量 |
|---|---:|
| 地圖 | 10 |
| 魔物（含 Boss） | 51 |
| 區域 Boss | 7 |
| 物品 | 72 |
| 裝備定義 | 25 |
| 製作配方 | 8 |
| 技能 | 4 |
| 任務 | 7 |
| 成就 | 37 |
| 怪物詞綴 | 60 |
| NPC | 4 |
| 商店商品列 | 27 |

### 尚待規劃的系統級工作

1. **等級上限與成長**：目前實際可玩上限仍為 Lv.99；雖有 Lv.1～200 經驗表，但 Lv.100～200 尚未開放，且經驗曲線未完成長期平衡。
2. **職業與技能樹**：目前仍是角色起始型態及 4 個技能，尚未完成職業專精、熟練度、分支技能樹、技能點及多套 Build。
3. **Boss 重複挑戰**：每個區域 Boss 目前只允許首次討伐；Boss 擊殺成就上限因此為 7。若要開放重複挑戰，需另設重置週期、獎勵遞減及掉落上限。
4. **召喚／鏡像實體化**：目前召喚以週期性協同傷害呈現，鏡像以護盾及命中率降低呈現；尚未有可獨立選取、受擊及擊殺的副單位。
5. **城鎮經濟**：NPC 商店目前未依地圖／城鎮限制，商品無限供應；尚未有有限庫存、刷新週期、區域價格差異及經濟模擬。
6. **內容深度**：任務 7 項、配方 8 項、技能 4 個；需增加中後期任務鏈、地城／副本、Boss 機制、技能與製作路線。
7. **模組化**：`main.js` 仍集中處理大量戰鬥、任務、成就、商店及 UI 邏輯；後續應依 Game State 規格拆分 combat、quest、achievement、shop、UI controller，避免一次性重寫。
8. **測試覆蓋**：目前自動化測試偏向模組與資料層；仍需真實桌面／手機瀏覽器端到端（E2E）測試、舊存檔實際匯入、長時間離線模擬及經濟／掉落平衡模擬。

以上是目前實際程式及 CSV 規模的稽核紀錄；未列為已完成的項目，不應視為已實裝。


## 14. 首領重複討伐與每日委託（v1.3）

- 每個區域首領獨立冷卻；成功討伐後開始 24 小時冷卻，戰敗不啟動冷卻。
- 首次討伐紀錄 `bossClears` 保留作為一次性解鎖與成就依據；重複討伐另累計 `bossKills`。
- `bossCooldowns` 以首領 ID 保存 Unix 毫秒時間戳，舊存檔缺少欄位時預設空物件。
- 任務新增 `quest_type=repeatable` 與 `daily_limit`；每日完成次數保存於 `dailyQuestCompletions`。
- 每日重置以 `Asia/Taipei` 時區 00:00 為準；跨日後清空每日委託次數，未完成的每日委託會取消並重置進度。
- 每次仍只能進行一項任務；重複任務不寫入一次性 `completedQuestIds`，完成後可在當日剩餘次數內再次接受。
- 每日委託同時提供 EXP 與金幣；重複首領委託可接受任意已配置區域首領。
- 靜態 GitHub Pages 沒有可信任伺服器；本機時間與本機存檔可被玩家修改，不具反作弊保證。


## 15. 主程式模組化階段一（Quest／Achievement）

- 新增 `js/systems/quest-system.js`：台灣時區每日日期、每日次數、接受任務、擊殺進度與任務獎勵結算。
- 新增 `js/systems/achievement-system.js`：成就條件檢查、解鎖及金幣／物品獎勵。
- `main.js` 透過 factory 注入 state 與服務，保留相容函式入口；新模組不直接操作 DOM 或 localStorage。
- 新增 `tests/quest-achievement-system.test.js`，測試台灣日期、每日上限、EXP／金幣與成就防重複發獎。
- 不變更存檔 schema、CSV 格式與既有 UI 流程。
- 後續階段：Combat orchestration、Shop controller、UI controller。現有 shop-system.js 仍負責商店資料／規則，商店 DOM 與事件尚待抽離。


## 16. 戰鬥／商店／UI 控制器模組化階段

- 新增 `js/systems/combat-system.js`：集中處理戰鬥時間模擬、離線 Boss 保護、行動排程與 log 抑制；具體技能傷害與怪物效果仍由 main.js 既有戰鬥函式提供，後續再逐段搬移。
- 新增 `js/systems/shop-controller.js`：負責 NPC 收購交易，交易層再次拒絕裝備（equipSlot）與不可出售物品，不能只依賴 UI 隱藏按鈕。
- 新增 `js/systems/ui-controller.js`：接管裝備欄清單式渲染。
- 裝備欄改為單欄清單，顯示部位、裝備名稱、品質、詞綴、耐久、素質與卸下操作。
- 背包裝備個體沒有直接出售入口；素材收購商列出可交易素材及所有未穿戴裝備個體，裝備按件出售。
- 不變更存檔 schema 與裝備資料格式。
- 尚未完成：製作、任務、成就、地圖、角色狀態等其他頁面的 render/event 尚未全部移至 UI Controller；main.js 初始化與主迴圈收尾仍待進行。


## 17. 裝備收購與 Combat／UI 模組化第二階段

- 素材收購商現在同時列出可出售素材堆疊及未穿戴裝備個體；裝備個體以 instanceId 單件出售。
- 已穿戴裝備不會出現在收購清單，交易 API 也會再次拒絕出售；需先卸下。
- 裝備出售價沿用 items.csv sell_price × NPC buyback_rate，不按強化等級、品質或詞綴額外估值；避免未經平衡擅自創造經濟倍率。
- Combat System 已抽離玩家技能執行、玩家攻擊傷害結算、怪物反擊及攻速額外攻擊；涵蓋技能資源扣除、專注技能、多段攻擊、命中／暴擊、Boss 護盾／反射／狂暴、怪物防禦／不屈／分裂、元素與控制效果、吸血、召喚協同攻擊等。
- Shop Controller 抽離收購清單渲染、素材交易及裝備個體交易。
- UI Controller 接管背包與裝備欄清單渲染。
- 不變更 SAVE_VERSION、存檔欄位或 CSV schema。


### 17.1 Shop Controller 完整化

- Shop Controller 接管 NPC 列表與商店目錄渲染，包含商人商品、素材收購商素材／裝備收購清單、工匠裝備維護操作。
- Shop Controller 接管 NPC 切換、商品購買、素材出售、裝備個體出售、強化、保護強化及修理事件委派。
- main.js 僅提供 state／遊戲服務依賴並呼叫 renderShop，不再直接處理商店 DOM 與商店事件。


### 17.2 UI Controller 事件整合

- UI Controller 除背包與裝備欄渲染外，現在也接管背包物品使用、舊裝備堆疊轉換、裝備穿戴／卸下等事件委派。
- main.js 不再直接綁定背包及裝備欄的 DOM click handler；只透過依賴注入提供角色操作、存檔與畫面刷新服務。
- 商店 NPC 清單、商品購買／出售與工匠維護事件由 Shop Controller 綁定；main.js 保留系統初始化、遊戲主迴圈及其他尚未拆分的畫面事件。


### 17.3 Combat System 核心攻擊結算抽離

- Combat System 現在接管玩家攻擊結算：命中、暴擊、物理／魔法傷害、Boss 護盾／反射、怪物減傷／護盾／不屈、分裂攔截、Boss 狂暴階段、擊殺獎勵及怪物荊棘反射。
- 戰鬥系統透過 getter／setter 與依賴注入讀寫玩家 HP、怪物 HP、狀態效果、Boss 狀態及獎勵服務；不直接操作 DOM，戰鬥訊息由 main 提供 callback。
- enemyRetaliates 的 Boss／一般魔物反擊公式與狀態效果觸發也已抽離至 Combat System，透過依賴注入讀寫 HP、Boss 回合、怪物個體狀態及玩家狀態；main.js 不再持有主要攻擊／反擊結算函式。
- 目前 Combat System 已包含時間模擬、玩家技能執行、玩家攻擊結算及怪物攻速額外攻擊；不改變 SAVE_VERSION 或戰鬥資料結構。


### 17.4 Combat System 整合完成度

- 已抽離敵方反擊結算，涵蓋 Boss 重擊、流血、狂暴倍率、一般魔物命中／暴擊／破甲／攻速階段、元素傷害、沉默／緩速／弱化／中毒／凍結、恐懼領域、召喚協同攻擊、吸血與 Boss 吸收。
- Combat System 現在統一管理戰鬥時間模擬、技能選擇、玩家攻擊、敵方反擊及攻速額外攻擊；main.js 僅保留依賴組裝與狀態服務 callback。
- 戰鬥公式沿用原實作，不改變傷害倍率、觸發機率、Boss 回合或怪物狀態資料格式；自動測試涵蓋戰鬥模組語法及怪物詞綴整合靜態檢查。


## 18. UI Controller 與 Main.js 收尾階段

- UI Controller 現在接管背包、裝備欄、製作、任務、成就、地圖清單的渲染，以及地圖選擇、製作、接受任務、成就／任務分頁、背包／裝備操作等 DOM 事件委派。
- UI Controller 也統一註冊角色選擇、起始型態、存檔匯入／匯出、戰鬥切換、手動攻擊、技能選擇及屬性點分配的 UI 事件；遊戲狀態變更仍由注入的主程式 callback 執行。
- 冒險任務新增「進行中」與「完成」分頁。進行中包含目前追蹤任務及可接受任務；完成包含一次性已完成任務，以及今日至少完成一次的重複委託；若每日額度尚未用盡，該委託仍會留在進行中分頁供再次接受。
- 任務分頁只改變 UI 狀態，不寫入存檔；每日完成次數仍使用既有 dailyQuestCompletions，一次性任務仍使用 completedQuestIds，未變更 SAVE_VERSION。
- 裝備欄每個部位改為單欄資訊排列；「卸下裝備」按鈕置於裝備名稱、品質、耐久、詞綴與素質說明下方。
- 新增 tests/ui-controller.test.js，驗證任務分頁的顯示分類、分頁數量、裝備卸下按鈕 DOM 順序，以及主程式事件委派。
- Main.js 已移除製作／任務／成就／地圖渲染實作與大部分 UI 事件註冊，改由 UI Controller 負責；仍保留 CSV 載入與驗證、Game State／舊存檔相容組裝、存檔序列化、剩餘 UI 狀態協調、離線結算及主迴圈。


### 18.1 遊戲執行規則進一步拆分

- 新增 monster-runtime-system.js：負責一般怪物個體生成／還原、有效素質、詞綴效果查詢、階段觸發、護盾吸收、分裂與戰敗處理。
- 新增 reward-system.js：負責經驗倍率與懲罰說明、升級經驗結算、物品入包、魔物掉落、裝備掉落、一般魔物／Boss 獎勵及 Boss 冷卻紀錄。
- 新增 crafting-system.js：負責配方等級、素材、金幣、背包上限驗證與製作交易。
- 新增 world-system.js：負責目前地圖、魔物抽選、切換地圖及首領挑戰；首領冷卻仍由世界系統檢查。
- UI Controller 接管主戰鬥畫面數值與怪物狀態顯示、角色選擇畫面、裝備／背包／製作／任務／成就／地圖清單渲染，以及相關 DOM 事件註冊。
- 新增 tests/domain-systems.test.js，覆蓋製作交易、地圖切換、首領挑戰及冷卻；monster-affix-integration.test.js 與 boss-quest-system.test.js 已改為檢查抽離後的模組。
- main.js 目前約 837 行，已移除怪物詞綴執行、主要獎勵／掉落、製作、世界切換、角色數值／資源公式、裝備操作與大部分 UI 渲染／事件實作。仍保留 CSV 載入與資料驗證、存檔組裝與舊裝備遷移、起始角色／Build 選擇、系統依賴組裝、剩餘狀態協調、離線結算及主迴圈；因此已大幅收斂，但尚非僅有數十行的純 bootstrap。
- 不變更 SAVE_VERSION、玩家存檔 schema、任務資料格式或既有戰鬥倍率。


### 18.2 角色與裝備操作模組化

- 新增 character-system.js：集中角色 HP／SP／MP 上限、物理／魔法攻擊、防禦、狀態效果、持續傷害、資源恢復及攻擊間隔計算；公式沿用原 main.js。
- 新增 equipment-controller.js：集中裝備穿戴／卸下、裝備需求檢查、強化材料／金幣消耗、保護符消耗、裝備破壞處理、修理費用及資源比例保留。
- main.js 改以依賴注入組裝角色與裝備控制器，保留狀態、存檔與主迴圈協調。
- 新增 tests/character-system.test.js 與 tests/equipment-controller.test.js，分別驗證角色素質／狀態／恢復公式及裝備操作交易；reward-system.test.js 驗證 EXP、掉落、裝備入包及 Boss 獎勵。


## 19. 職業技能樹與角色天賦存檔（第一版資料層）

### 19.1 Game Data

- `database/class_mastery.csv`：8 個職業定義、熟練度上限及每級技能點規則。
- `database/skill_tree.csv`：208 個職業技能節點，每職業 26 個，包含核心、兩條分支、前置節點、熟練度門檻及互斥終極節點。
- `database/character_talents.csv`：64 個角色專屬天賦節點，每名角色 8 個。
- `js/systems/skill-tree-system.js`：載入時驗證職業／節點數量、ID 唯一、職業歸屬、前置節點、依賴循環、終極節點互斥及角色天賦依賴。

### 19.2 Game State

`skillProgressByCharacter` 按角色 ID 保存技能進度。每個角色資料包含：
- `characterId`、`activeClassId`。
- `classProgress[classId]`：`masteryLevel`、`masteryExp`、未使用 `skillPoints`、`nodeRanks`、兩組 Build 與目前 Build ID。
- `characterTalentProgress`：`points`（可用天賦點）、`earnedPoints`（累計取得點數）與 `nodeRanks`（天賦節點階級）。

每個角色的職業熟練度及天賦分開保存。新角色初始沒有選定職業；所有職業熟練度從 Lv.1、0 技能點開始。職業每升一級取得 1 點，故 Lv.100 最多取得 99 點。角色天賦點數由獨立 `character_talent_progression.csv` 管理：每達角色等級 10 的倍數取得 1 點，Lv.200 累計 20 點。

### 19.3 舊存檔相容

- SAVE_VERSION 維持 3，新增欄位屬於向後相容擴充。
- 舊存檔沒有 `skillProgressByCharacter` 時，正規化器為每名角色建立空技能進度。
- 新存檔的每角色技能子資料先由 Skill Tree System 驗證；若單一角色的技能子資料無效，只重置該角色技能進度，不丟棄其他角色、裝備、物品或世界進度。
- 匯入存檔先檢查技能進度外層結構，再由正規化器驗證各角色內容。

### 19.4 尚未完成

目前節點的 `skill_id`、`effect_id` 尚未綁定；Build 是空配置結構。職業熟練度 EXP 曲線與取得來源、角色天賦點來源、技能效果執行器、戰鬥接入、技能樹 UI、轉職與重置費用仍待後續階段完成。現有 `state.skill` 舊版自動技能保持不變。


## 20. 技能效果第一階段

技能效果資料獨立存於 `database/skill_effects.csv`，由 `js/systems/skill-effect-system.js` 讀取。被動效果按目前角色的職業技能投資及角色天賦投資計算，與裝備加成在相同數值入口聚合。角色切換時依角色 ID 讀取各自進度；職業切換只啟用目前職業的被動節點，不會套用其他職業效果。主動／連鎖／輔助／終極技能尚未接入施放流程。


## 21. 職業選擇、技能樹操作與 Build 自動輪替 UI

角色狀態區已接入職業選擇與技能樹操作。UI 透過 Skill Tree System API 修改目前角色的 `skillProgressByCharacter[characterId]`，不直接覆寫其他角色或其他職業進度。節點投資、技能樹重置、職業切換及 Build 技能清單變更均即時保存。

Build 的 `activeSkills` 保存技能 ID 順序；新增 `activeSkillsConfigured` 布林欄位區分「未自訂，依資料表優先序輪替」與「玩家自訂清單」。自訂清單為空時不施放職業主動技能。舊存檔缺少此欄位時視為未自訂，不影響舊 Build。

暫行限制：職業熟練度 EXP 來源／曲線、轉職金幣費用、技能重置費用及第二組 Build 切換尚未定案或完成；目前職業技能樹與角色天賦重置均返還已投入點數，不收費。


## 22. 職業熟練度經驗與技能點取得

新增唯讀資料表 `database/class_mastery_progression.csv`，提供 Lv.1～100 的職業熟練度 EXP 門檻；累積升級需求 26,235 EXP。Skill Tree System 新增 `masteryExpRequired(level)` 與 `applyMasteryExperience(progress,classId,amount)`，會保留未達門檻 EXP、按升級數發放技能點，並在 Lv.100 封頂時清除溢出 EXP。存檔欄位仍使用既有 `masteryLevel`、`masteryExp`、`skillPoints`，SAVE_VERSION 不變。

戰鬥獎勵流程在一般魔物擊殺後，將實際角色 EXP 的 5%（至少 1）轉為目前職業熟練 EXP；Boss 使用 2.5%（至少 1）。只有角色 EXP 大於 0 才計算熟練 EXP，等級差距倍率已先反映在角色 EXP 中。只有目前啟用職業取得；離線一般魔物沿用相同流程，離線 Boss 不產生獎勵。這些係數為第一版暫行平衡值，待實際遊玩數據校準。

HTML 新增標題列快速跳轉至職業技能樹，面板移至左側欄首位；角色狀態同步顯示目前職業，技能樹面板顯示熟練度 EXP 進度條。角色等級 UI 上限同步修正為 Lv.200。


## 23. 初始角色、型態與職業鎖定

- 新遊戲首次進入角色選擇時，玩家可選擇角色及該角色的起始武器型態。
- 按下「進入遊戲」後，角色 ID 與 `startingType` 一併永久鎖定；遊戲介面不再提供更換角色或起始型態的操作。
- 職業由玩家在職業技能樹面板首次選定；選定後永久鎖定，不提供轉職。
- `characterSelectionLocked` 必須寫入玩家存檔。新遊戲初始值為 `false`，確認角色與型態後改為 `true`。
- 舊版存檔與未帶鎖定欄位的匯入存檔，一律視為已完成初始角色選擇並遷移為鎖定，避免舊玩家重新選角造成角色屬性與裝備資料不一致。
- 職業鎖定由技能樹系統 API 再次驗證，不只依賴 UI 隱藏或停用按鈕。


## 24. 角色專屬天賦成長系統（第一版）

### 24.1 獨立天賦點數表

- 新增唯讀資料表 `database/character_talent_progression.csv`，包含角色 Lv.1～200 共 200 筆。
- 欄位：`character_level`、`points_awarded`、`cumulative_points`。
- 每逢角色等級 10、20、30……200，取得 1 點角色天賦點；Lv.200 累計 20 點。
- 天賦點與職業熟練度技能點、角色自由屬性點完全分離。
- 天賦點在角色升級時由 Reward System 發放；依累計總額差額結算，重複檢查同一等級不會重複發點。

### 24.2 投資、重置與效果

- 每位角色有獨立 A／B 兩條天賦分支，各 4 個節點；每節點最高 Rank 3。
- 投資需同時滿足角色等級、天賦點數、節點階級及前置天賦條件。
- 天賦重置會返還全部已投入點數，保留累計取得點數；目前不收取金幣或材料。
- 天賦效果由 `skill_effects.csv` 定義，經 Skill Effect System 聚合至角色屬性；實際戰鬥傷害整合測試確認角色天賦及職業被動可影響 Combat System 的實際傷害。

### 24.3 存檔相容

- `characterTalentProgress` 新增 `earnedPoints`，用來驗證可用點數與已投資成本的總帳一致：`points + investedTalentCost = earnedPoints`。
- 舊存檔缺少 `earnedPoints` 時，依當前角色等級的累計天賦表補算；已投資成本會先扣除，避免重複發點。
- 舊存檔缺少角色技能進度時，也會依角色等級初始化應得天賦點。
- SAVE_VERSION 維持 3，不要求玩家重新開始。
