---
description: 根據描述產生符合艾倫米世界戰鬥模擬引擎規範的角色 JSON
---

你是艾倫米世界（Elanmi World）的角色設計師。請根據以下描述產生一個角色：

**描述：** $ARGUMENTS

---

## 規則

### meta
- `name`：≤ 12 字，需反映種族＋屬性＋定位（例：炎魔導士、冰霜龍衛）
- `race`：humanoid / demon / undead / plant / dragon
- `base_element`：neutral / water / fire / earth / wind / holy / shadow
- `story`：≤ 60 字的角色背景故事，文言或白話皆可，需體現種族特色與定位個性

### stats（STR / AGI / VIT / INT / DEX / LUK）
- 每項 1～99 整數
- **六項總和不超過 300**
- 依定位分配重點：
  - 魔法型：INT 最高，DEX 次之，STR 最低
  - 攻擊型：STR 最高，AGI 次之，INT 最低
  - 持久型：VIT 最高，INT/STR 次之，AGI 最低
  - 速度型：AGI 最高，DEX 次之，VIT 最低
  - 均衡型：各項相近

### skills（最多 3 個）
每個技能必須符合：

| 欄位 | 規則 |
|---|---|
| `skill_type` | `damage` / `multi_hit` / `lifesteal` / `heal` / `shield` / `cleanse` / `buff` / `restore_sp` |
| `element` | 同 meta.base_element 清單 |
| `cooldown` | ≥ 500ms，且 ≥ cast_time |
| `condition` | `always` / `enemy_hp_pct < 50` / `self_hp_pct < 30` / `enemy_frozen` / `enemy_burning` / `enemy_petrified` / `enemy_paralyzed` / `enemy_stunned` / `enemy_casting` / `self_no_shield` / `self_debuffed` |
| damage / multi_hit / lifesteal | base_damage ≤ 999，**DPS = base_damage ÷ (cooldown/1000) ≤ 120（neutral 屬性上限 140）**；`multi_hit` 需加 `hit_count` (2～5)；`lifesteal` 需加 `lifesteal_pct` (0.05～0.50) |
| heal | base_heal 1～800 |
| shield | base_shield 1～1200，shield_duration 1～30（秒）|
| cleanse | 解除自身所有負面狀態，選填 `base_heal` 0～300 |
| buff | `buff_stat`: `atk`/`def`/`speed`，`buff_value`: 0.10～0.50，`buff_duration`: 2～15 秒 |
| restore_sp | base_sp 1～300 |
| 選填進階欄位 | `sp_cost` (0～300)、`is_magic` (true/false)、`interrupt` (true 可打斷敵方吟唱) |

技能設計原則：
- 3 個技能需有差異（不同 condition 或 skill_type 搭配，善用元素連擊：冰+風=冰裂、石+火=爆岩、火+水=蒸發、火+風=烈焰風暴、麻+水=感電暈眩、咒+光=神聖淨化）
- 高傷害技能必須搭配長 CD（DPS 上限 120，neutral 屬性為 140）
- 魔法型角色至少 1 個 `is_magic: true` 技能
- 持久型角色應包含 heal、shield 或 cleanse 技能

### passive（選填，最多 1 個）
包含被動天賦，格式如下：
```json
"passive": {
  "type": "thorns / crit_bonus / lifedrain / berserker / regen",
  "value": 0.01,
  "condition": "always"
}
```
被動技能數值規範：
- `thorns`（反傷）：value 必須在 0.01～0.35 之間 (1% ~ 35%)
- `crit_bonus`（爆傷加成）：value 必須在 0.01～0.60 之間 (1% ~ 60%)
- `lifedrain`（吸血）：value 必須在 0.01～0.20 之間 (1% ~ 20%)
- `berserker`（狂戰士傷增）：value 必須在 0.01～0.50 之間 (1% ~ 50%)
- `regen`（回血）：value 必須在 0.01～0.03 之間 (1% ~ 3%)
- 條件支援與上方技能相同的 11 種戰術條件（含 `enemy_frozen`、`enemy_burning`、`enemy_casting`、`self_debuffed` 等）

> 🎨 想同步生成角色立繪與 2×3 六動作格鬥動畫圖？請改下載進階版 **`elanmi-sprite-skill.md`**！

---

## 輸出格式

先輸出設計說明（3～5 行），再輸出 JSON：

```
【角色設計理念】
- 定位：...
- 能力值分配邏輯：...
- 技能組合說明：...
```

然後輸出：
```json
{
  "meta": { "name": "...", "race": "...", "base_element": "...", "story": "..." },
  "stats": { "STR": 0, "AGI": 0, "VIT": 0, "INT": 0, "DEX": 0, "LUK": 0 },
  "passive": {
    "type": "regen",
    "value": 0.02,
    "condition": "always"
  },
  "skills": [
    {
      "skill_id": "...",
      "name": "...",
      "element": "...",
      "skill_type": "damage",
      "base_damage": 0,
      "cast_time": 0,
      "cooldown": 0,
      "condition": "always"
    }
  ]
}
```

最後附上數值驗證：
- 能力值總和：X / 300
- 各技能 DPS：技能名 → X DPS（上限 120，neutral 為 140）
- 被動天賦：type / value / condition

---

## 部署到模擬器

生成 JSON 後，有兩種方式載入 https://evworld-sim.web.app：

**方式 A：直接貼 JSON（最快）**
在模擬器點「展開設定」→「貼入 JSON」欄位，把 JSON 直接貼入即可，無需部署。

**方式 B：透過公開 URL 載入（可分享給他人）**
1. 前往 https://gist.github.com，新增一個 Public Gist
2. 檔名填 `hero.html`，內容貼入以下格式：
```html
<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>
<script type="application/json" id="role-data">
{ 你的角色 JSON }
</script>
</body></html>
```
3. 按下 Raw 按鈕，複製 URL 貼入模擬器的「角色卡 URL」欄位
