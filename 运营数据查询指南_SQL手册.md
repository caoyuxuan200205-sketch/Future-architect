# 《我是一个"建"人》运营数据查询指南（SQL 速查手册）

> 这份手册是写给运营和策划同学的：**不需要懂代码**，想看什么数据，直接复制对应的 SQL 粘贴到 Supabase 后台运行即可。

---

## 一、1 分钟上手：怎么跑这些查询？

1. 打开项目的 **Supabase 后台**，点击左侧菜单的 **SQL Editor**。
2. 点击 **New query**，把下面任意一段灰色代码块复制进去。
3. 点击右下角绿色按钮 **Run**，下方就会立刻出表格；点右上角 **Download CSV** 可以直接导出到 Excel 做图表。

### 你只需要认识 3 个词

所有玩家行为都记在一张叫 `game_events` 的大表里，看数据时记住这三个字段就够了：

- **`anonymous_id`** = **人**（同一个玩家玩了 5 局，也只算 1 个人）
- **`game_id`** = **局**（玩家每重开一局，或者点一次沙盒，都会生成一个新的局号）
- **`event_name`** = **动作**（比如开始游戏、面试结算、开奖、达成结局）

> **关于「正式局」和「沙盒局」**：
> 首页有「直接体验 · 研三秋招日程（4周沙盒）」。下面的 SQL 默认都把**正式局**和**沙盒局**分开统计（或者自动排除了沙盒），避免体验玩家把正式局的通关率搅乱。

---

## 二、运营最常查的 10 个场景（直接复制用）

> 下面所有语句默认查**最近 7 天**。想看最近 30 天，把 `7 days` 改成 `30 days` 即可；想看全部历史数据，把 `and created_at >= now() - interval '7 days'` 这一行删掉就行。

---

### 场景 1：大盘活跃——每天有多少人玩？各渠道占比多少？

**什么时候看**：做每日/每周日报，看拉新、复玩以及各渠道（网页版 / 造化 / TapTap）表现。

```sql
select
  date(created_at at time zone 'Asia/Shanghai') as 日期,
  case platform
    when 'taptap' then 'TapTap'
    when 'zaohua' then '造化'
    when 'mp'     then '小程序'
    else '网页版'
  end                                           as 渠道,
  count(distinct anonymous_id)                  as 活跃人数,
  count(distinct game_id)                       as 总开局数,
  count(distinct case when event_name = 'game_start' then game_id end) as 正式开局数
from game_events
where created_at >= now() - interval '7 days'
group by 1, 2
order by 1 desc, 活跃人数 desc;
```

**怎么看懂**：如果「总开局数 ÷ 活跃人数」大于 1.5，说明很多玩家会反复重开刷不同结局。如果想把所有渠道合在一起看总大盘，把 `case platform ... as 渠道,` 和 `group by 1, 2` 里的 `, 2` 删掉即可。

---

### 场景 2：主流程漏斗——玩家都在哪一步流失了？

**什么时候看**：评估新版本体验，排查“为什么很多人没玩到结局”。（仅统计正式局，不含沙盒）

```sql
with formal_games as (
  select distinct game_id
  from game_events
  where event_name = 'game_start'
    and created_at >= now() - interval '7 days'
)
select
  count(distinct fg.game_id) as "1_开始游戏",
  count(distinct case when e.event_name = 'mentor_select' then e.game_id end) as "2_选完导师",
  count(distinct case when e.event_name = 'autumn_enter'
                      and e.event_params->>'is_sandbox' = 'false' then e.game_id end) as "3_进入研三秋招",
  count(distinct case when e.event_name = 'autumn_complete'
                      and e.event_params->>'is_sandbox' = 'false' then e.game_id end) as "4_走完4周秋招",
  count(distinct case when e.event_name = 'autumn_reveal_complete'
                      and e.event_params->>'is_sandbox' = 'false' then e.game_id end) as "5_看完开奖动画",
  count(distinct case when e.event_name = 'ending_reach'
                      and coalesce(e.event_params->>'is_autumn_sandbox', 'false') = 'false'
                      then e.game_id end) as "6_达成最终结局"
from formal_games fg
left join game_events e on e.game_id = fg.game_id;
```

**怎么看懂**：重点看「3 → 4」的折损。如果进入秋招的人里有一半没走完 4 周，说明秋招日程表节奏偏累或上手门槛高。

---

### 场景 3：秋招 4 周流失定位——玩家最容易在第几周弃坑？

**什么时候看**：怀疑秋招 20 天太长，想看大家具体撑到第几周就不玩了。

```sql
select
  case when event_params->>'is_sandbox' = 'true' then '沙盒局' else '正式局' end as 模式,
  count(distinct case when event_name = 'autumn_enter' then game_id end) as 进入秋招,
  count(distinct case when event_name = 'autumn_week_complete' and event_params->>'week' = '1' then game_id end) as 走完第1周,
  count(distinct case when event_name = 'autumn_week_complete' and event_params->>'week' = '2' then game_id end) as 走完第2周,
  count(distinct case when event_name = 'autumn_week_complete' and event_params->>'week' = '3' then game_id end) as 走完第3周,
  count(distinct case when event_name = 'autumn_week_complete' and event_params->>'week' = '4' then game_id end) as 走完第4周,
  count(distinct case when event_name = 'autumn_complete' and event_params->>'early_finish' = 'true' then game_id end) as 主动提前收官
from game_events
where event_name in ('autumn_enter', 'autumn_week_complete', 'autumn_complete')
  and created_at >= now() - interval '7 days'
group by 1;
```

**怎么看懂**：如果「进入秋招 → 走完第1周」掉人最多，优先优化新手指引；如果「第2周 → 第3周」掉人最多，说明中后期操作重复感太强。

---

### 场景 4：秋招新手指引——大家是认真看完，还是直接跳过？

**什么时候看**：检查新手指引是不是太啰嗦。

```sql
select
  case when event_params->>'completed' = 'true' then '完整看完' else '中途点叉跳过' end as 观看情况,
  count(*)                                         as 次数,
  round(avg((event_params->>'last_step')::int) + 1, 1) as 平均看到第几步,
  count(*) filter (where event_params->>'reopened' = 'true') as 主动重看次数
from game_events
where event_name = 'autumn_guide_close'
  and created_at >= now() - interval '7 days'
group by 1;
```

**怎么看懂**：如果「主动重看次数」很高，说明某个规则玩家第一遍没记住，适合在界面里加一句简短提示。

---

### 场景 5：各赛道 & 各公司面试通过率——算法是不是太难或太水？

**什么时候看**：校准黑盒面试算法，检查有没有哪家公司几乎没人能过，或者哪家太容易白给。

#### 5A. 按赛道看通过率（互联网大厂 / 游戏公司 / 外企等）

```sql
select
  event_params->>'category' as 赛道,
  count(*)                  as 总面试场次,
  round(100.0 * count(*) filter (where event_params->>'passed' = 'true') / count(*), 1) as 实际通过率_百分比,
  round(avg((event_params->>'expected_rate')::numeric), 1) as 理论预期通过率_百分比
from game_events
where event_name = 'autumn_interview_result'
  and created_at >= now() - interval '7 days'
group by 1
order by 总面试场次 desc;
```

#### 5B. 按单个公司看通过率（只看至少被面过 5 次的公司）

```sql
select
  event_params->>'company_name' as 公司,
  event_params->>'category'     as 赛道,
  count(*)                      as 面试场次,
  round(100.0 * count(*) filter (where event_params->>'passed' = 'true') / count(*), 1) as 实际通过率_百分比,
  round(100.0 * count(*) filter (where event_params->>'is_final' = 'true'
                                   and event_params->>'passed' = 'true')
        / nullif(count(*) filter (where event_params->>'is_final' = 'true'), 0), 1) as 终面通过率_百分比
from game_events
where event_name = 'autumn_interview_result'
  and created_at >= now() - interval '7 days'
group by 1, 2
having count(*) >= 5
order by 面试场次 desc;
```

**怎么看懂**：重点看「游戏公司」和「大轩科技」的面试场次与通过率；如果某家公司通过率低于 15% 或高于 85%，可以考虑微调对应门槛。

---

### 场景 6：备面 & 一日三面疲劳——策略机制有没有生效？

**什么时候看**：验证玩家“提前备面”值不值得、“一天排三场面试”惩罚会不会太狠。

```sql
select
  case
    when event_params->>'fatigue_triggered' = 'true' then '触发一日三面脑雾'
    when (event_params->>'prep_bonus')::int > 0      then '做了针对性备面'
    else '普通裸面'
  end as 面试状态,
  count(*) as 场次,
  round(100.0 * count(*) filter (where event_params->>'passed' = 'true') / count(*), 1) as 通过率_百分比
from game_events
where event_name = 'autumn_interview_result'
  and created_at >= now() - interval '7 days'
group by 1
order by 通过率_百分比 desc;
```

**怎么看懂**：理想梯度应该是 **针对性备面 > 普通裸面 > 一日三面脑雾**，拉开 10%～25% 的差距，玩家才会有策略感。

---

### 场景 7：各赛道投递热度——大家最爱投哪些行业？

**什么时候看**：了解玩家偏好，特别是新增的「游戏公司」赛道有没有吸引力。

```sql
select
  cat.key                               as 赛道,
  sum((cat.value)::int)                 as 总投递次数,
  round(avg((cat.value)::int), 1)       as 人均投递家数
from game_events,
     jsonb_each_text(event_params->'applied_by_category') as cat
where event_name = 'autumn_complete'
  and created_at >= now() - interval '7 days'
group by 1
order by 总投递次数 desc;
```

---

### 场景 8：开奖结果与薪资分布——无 HC / 泡池子比例和年包是否合理？

**什么时候看**：检查“漫长横向”和“动态薪资开奖”两个核心玩法的数值健康度。

```sql
select
  case when event_params->>'is_sandbox' = 'true' then '沙盒局' else '正式局' end as 模式,
  count(*) as 开奖局数,
  round(avg((event_params->>'pooled_count')::numeric), 1)  as 局均过终面数,
  round(avg((event_params->>'offered_count')::numeric), 1) as 局均正式OC数,
  round(avg((event_params->>'no_hc_count')::numeric), 1)   as 局均无HC数,
  round(avg((event_params->>'ghosted_count')::numeric), 1) as 局均一直没消息数,
  round(100.0 * sum((event_params->>'ssp_count')::int)
        / nullif(sum((event_params->>'offered_count')::int), 0), 1) as SSP占比_百分比,
  round(100.0 * sum((event_params->>'sp_count')::int)
        / nullif(sum((event_params->>'offered_count')::int), 0), 1) as SP占比_百分比,
  round(avg((event_params->>'max_annual_wan')::numeric), 1) as 平均最高年包_万元
from game_events
where event_name = 'autumn_reveal_complete'
  and created_at >= now() - interval '7 days'
group by 1;
```

**怎么看懂**：
- 如果「局均正式 OC 数」太低（比如 < 1），玩家挫败感会偏强；
- 如果「SSP 占比」太高（比如 > 40%），说明 SSP 门槛偏松，开出 SSP 的惊喜感会变弱。

---

### 场景 9：最终结局 & 热门 Offer 榜——大家最后都去了哪家公司？

**什么时候看**：做版本复盘、社媒传播素材（比如“本周最受欢迎雇主 TOP10”、“多少人去了大轩科技”）。

#### 9A. 结局分布

```sql
select
  event_params->>'ending_title' as 结局名称,
  count(*)                      as 达成次数,
  round(100.0 * count(*) / sum(count(*)) over (), 1) as 占比_百分比
from game_events
where event_name = 'ending_reach'
  and coalesce(event_params->>'is_autumn_sandbox', 'false') = 'false'
  and created_at >= now() - interval '7 days'
group by 1
order by 达成次数 desc;
```

#### 9B. 玩家最终签约公司 TOP 20（含平均开奖年包）

```sql
select
  event_params->>'offer_name'     as 签约公司,
  event_params->>'offer_category' as 赛道,
  count(*)                        as 签约人数,
  round(avg((event_params->>'offer_annual_wan')::numeric), 1) as 平均年包_万元,
  count(*) filter (where event_params->>'offer_salary_tier' = 'ssp') as 拿到SSP人数
from game_events
where event_name = 'ending_reach'
  and event_params->>'offer_name' is not null
  and created_at >= now() - interval '7 days'
group by 1, 2
order by 签约人数 desc
limit 20;
```

---

### 场景 10：开奖动画体验——玩家是逐个拆封，还是直接跳过？

**什么时候看**：评估新做的“封缄开奖仪式”有没有爽感。

```sql
select
  count(*) as 总开奖次数,
  round(avg((event_params->>'duration_ms')::numeric) / 1000.0, 1) as 平均停留秒数,
  round(100.0 * count(*) filter (where event_params->>'used_auto_reveal' = 'true') / count(*), 1) as 用了一键依次揭晓_百分比,
  round(100.0 * count(*) filter (where event_params->>'used_skip_all' = 'true') / count(*), 1)    as 直接跳过动画_百分比
from game_events
where event_name = 'autumn_reveal_complete'
  and created_at >= now() - interval '7 days';
```

**怎么看懂**：如果「直接跳过动画」超过 60%，说明动画节奏偏慢，可以加快拆封速度；如果平均停留 8～20 秒且跳过率低，说明悬念感做得很成功。

---

## 三、常见小修改速查（照着改就行）

| 你想做什么 | 怎么改 SQL |
| :--- | :--- |
| **改时间范围**（如看最近 30 天） | 把 `interval '7 days'` 改成 `interval '30 days'` |
| **查指定某一天**（如 12 月 16 日） | 把时间条件换成 `created_at >= '2026-12-16 00:00:00+08' and created_at < '2026-12-17 00:00:00+08'` |
| **只看正式局，排除沙盒** | 加上 `and coalesce(event_params->>'is_sandbox', event_params->>'is_autumn_sandbox', 'false') = 'false'` |
| **只看某一个渠道**（TapTap / 造化 / 网页） | 加上 `and platform = 'taptap'`（或 `'zaohua'` / `'web'`） |
| **只看电脑端 / 只看手机端** | 加上 `and is_desktop_layout = true`（电脑端）或 `false`（手机端） |
| **导出做 PPT 图表** | 跑完 SQL 后点表格右上角 **Download CSV**，拖进 Excel / 飞书多维表格即可 |

---

## 四、附：秋招新埋点事件速查表

| 事件名 (`event_name`) | 什么时候触发 | 里面记了哪些核心信息 |
| :--- | :--- | :--- |
| `autumn_enter` | 进入秋招工作台 | `is_sandbox`（是否沙盒）、`internship_count`（已有实习数）、`referral_tokens`（初始内推券） |
| `autumn_guide_close` | 关闭或看完新手指引 | `completed`（是否看完）、`last_step`（停在第几步 0-3）、`reopened`（是否主动点帮助重看） |
| `autumn_interview_result` | 每场面试结算时 | `company_name`、`category`、`round`、`is_final`、`passed`、`expected_rate`、`prep_bonus`、`fatigue_triggered` |
| `autumn_week_complete` | 每推进完 1 周（第 5/10/15/20 天） | `week`（1-4）、`applied_so_far`、`pooled_count`、`rejected_count`、`stress`、`thesis_score` |
| `autumn_complete` | 4 周结束或提前收官 | `early_finish`、`total_applied`、`applied_by_category`、`pooled_count`、`withdrawn_count`（取消/替换面试数）、各类日程格子数 |
| `autumn_reveal_complete` | 看完封缄开奖仪式点下一步 | `pooled_count`、`offered_count`、`no_hc_count`、`ghosted_count`、`ssp_count`、`sp_count`、`max_annual_wan`、`used_auto_reveal`、`used_skip_all`、`duration_ms` |
| `ending_reach`（已增强） | 选定 Offer 达成结局 | 原有字段 + `is_autumn_sandbox`、`offer_category`、`offer_salary_tier`、`offer_annual_wan`、`offer_salary_display` |
