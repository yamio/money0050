# TalesWeaver RPG — 技能效果資料規格 v1.0

## 第一階段範圍

- 技能效果資料與技能節點／角色天賦分離，以 `effect_id` 關聯。
- 第一階段執行 `stat_flat` 被動效果，允許目標為角色屬性、戰鬥能力與資源上限。
- 數值 = `min(max_value, base_value + per_rank_value × 投資階級)`。
- 職業被動只讀取目前角色的 `activeClassId`；角色天賦只讀取該角色自己的天賦進度。
- 未啟用職業、未投資節點或無 effect_id 的節點不產生效果。
- 主動、連鎖、輔助及終極技能尚未接入施放流程，不會自動觸發。

## 資料欄位

| 欄位 | 說明 |
|---|---|
| effect_id | 唯一效果 ID |
| effect_type | 第一階段固定為 `stat_flat` |
| target | 受影響的屬性／戰鬥參數 |
| base_value | 基礎效果 |
| per_rank_value | 每投資一階增加值 |
| max_value | 效果上限 |
| description | 效果說明 |

## 執行方式

`skill-effect-system.js` 將目前角色的技能進度轉為數值加成，並由 `main.js` 合併到既有 `equipmentBonuses()`。角色系統與戰鬥系統繼續使用原本的素質計算入口，避免線上／離線各自維護技能效果。

## 尚未完成

- 主動技能、連鎖技能、輔助技能與終極技能的施放與冷卻。
- Build 技能欄位 UI、職業選擇／轉職 UI。
- 職業熟練度 EXP 取得來源與曲線、角色天賦點來源。
- 各職業輸出、生存及資源效率的平衡測試。
