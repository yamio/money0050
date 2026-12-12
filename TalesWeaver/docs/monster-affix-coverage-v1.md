# 怪物詞綴效果覆蓋檢查 v1

## 資料庫統計

- 怪物詞綴定義：60 筆。
- 唯一效果代碼：43 種。
- 效果代碼分組：數值效果 10 種、戰鬥觸發 29 種、獎勵效果 4 種。

## 效果代碼

### 數值效果
- `combat_armor_pen`
- `stat_accuracy_pct`
- `stat_atk_pct`
- `stat_attack_speed_pct`
- `stat_crit_pct`
- `stat_damage_pct`
- `stat_damage_reduction`
- `stat_def_pct`
- `stat_evasion_pct`
- `stat_hp_pct`

### 戰鬥觸發效果
- `proc_apocalypse_summon`
- `proc_dread_aura`
- `proc_element_fire`
- `proc_element_lightning`
- `proc_element_surge`
- `proc_execute_player`
- `proc_first_strike`
- `proc_freeze`
- `proc_guard_low_hp`
- `proc_haste_window`
- `proc_lifesteal`
- `proc_mirror_clone`
- `proc_phase_cataclysm`
- `proc_phase_eternal`
- `proc_poison`
- `proc_primal_elements`
- `proc_reflect`
- `proc_regen_per_second`
- `proc_shield_low_hp`
- `proc_shield_periodic`
- `proc_silence`
- `proc_slow`
- `proc_split_on_death`
- `proc_stagger`
- `proc_summon_minion`
- `proc_survive_lethal`
- `proc_weaken_atk`
- `proc_weaken_def`
- `proc_world_guard`

### 獎勵效果
- `reward_all_pct`
- `reward_drop_pct`
- `reward_exp_drop_pct`
- `reward_gold_pct`

## 執行器分工

- `js/systems/monster-affix-system.js`：詞綴生成、相容規則、怪物基礎數值組合及獎勵數值修正。
- `js/systems/monster-runtime-system.js`：怪物戰鬥階段、護盾、召喚、分裂、世界守護等執行狀態。
- `js/systems/combat-system.js`：敵我攻擊、命中、反傷、控制、元素與 Boss 回合效果。
- `js/systems/character-system.js`：資源回復、怪物再生與玩家狀態相關的時間推進。
- `js/systems/reward-system.js`：EXP、金幣、掉落與裝備掉落倍率。

## 驗證方式與限制

`tests/monster-affix-integration.test.js` 現在會檢查：

1. 60 個詞綴 ID 都有對應效果資料。
2. 43 個唯一效果代碼都能在對應執行器程式中找到實作引用。
3. 關鍵控制、分裂、護盾、階段轉換與離線 Boss 限制仍有整合斷言。

注意：此檢查是靜態覆蓋檢查，不等於 43 種效果都已通過逐項數值模擬。CSV 的 `trigger` 與 `target` 是效果描述資料；實際執行時機仍由上述系統中的明確程式分支決定，新增效果代碼不能只新增 CSV 而不寫執行邏輯。Boss 不套用一般怪物詞綴。
