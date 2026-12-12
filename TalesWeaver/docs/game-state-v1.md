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
- 職業轉換消耗金幣；技能樹依職業獨立保存。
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
