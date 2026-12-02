# B-01 海运商务与状态机拦截规格书

适用范围为中国至美国的海运与空运询盘，依据 V3.2 项目计划书第 6.1、6.2 节。调用方以共享 Schema 为唯一数据契约。[共享 Schema](../../shared/schema.ts) · [航线匹配引擎](../../lib/rules/route-strategy.ts)

## 1. 三级航线匹配引擎调用契约与脱敏红线

| 项目 | 输入与确定性判定 | 返回、可见范围与验收 |
| --- | --- | --- |
| 调用 | `evaluateRouteStrategy(input)` 读取 `transport_mode`、`pol`、单个或多个 `pod`，以及可选的货况、`unit_type`、`externalRoutes`、`asOf`（YYYY-MM-DD）、`customer_profile`、`expected_monthly_units`、`price_pressure`、`requested_quote_usd`。商务库由浏览器调用端读取后传入。 | 返回 `StrategyResult[]`。每个归一、有效且去重的目的港独立判定。盐田同时询 LA 与 Savannah 可分别命中优势与外采，费用与有效期逐港核对。 |
| 硬筛与排序 | 合并静态产品与通过 `SupplierEntrySchema` 的外部产品。按运输方式、起讫点、箱型或空运 CW 档筛选。`valid_until` 包含当日。`cut_off` 须大于等于业务日与已确认货好日的较晚者，且不超过已确认的 `target_cut_off`。 | 业务日默认取北京时间日期。同港候选按自有优势、外部合作、常规运价排序，同级按运程、指导价、ETD、ID 升序。未确认货好日保留澄清条件。空运按各件 cm³ ÷ 6000 加总泡重后与总毛重取高值，按航司适用进位规则核定 CW。 |
| 优势直配模式 | 有有效 `own_advantage` 产品，且该港未命中价格评估条件。 | 返回 `primary` 与 `alternatives`。LA、LB 同规格且指导价更低的自有资源可列为相邻港备选，确认收货人接受并另行核算末端费用后采用。 |
| 外部合作资源命中模式 | 无优先适用的自有优势产品，且有有效 `external_partner`，同时未命中价格评估条件。 | 返回商务入库的 `primary` 和 `alternatives`。内部展示供应商代号和有效期，客户草稿按公开字段生成并保留舱位与价格确认条件。 |
| 外部供应商整合模式 | 请求航线无有效匹配。相邻港备选无法覆盖原请求港口。 | 返回 `sourcing_request` 和稳客核实草稿。Savannah 初次返回外采，商务入库同港同规格有效资源后重跑并命中外部合作，过期后恢复外采。 |
| 成本价维护评估与特批模式 | 有可用产品，且仅有 `standard_high_cost`，客户主动压价，或同口径目标价低于主推指导价。 | 返回评估产品、客户核对项、底价锁。比价散客的 `approval_card` 为 `null`。高潜直客、已有客户和待核验客户生成待审卡，记录预计月量、货好日原值、船期、指导价和底价，价差供内部核对。 |
| 底价放行 | `canReleaseQuote(quoteUsd, costFloorUsd, supervisorAuthorized)` 按同币种同单位核价。高于底价通过底价检查，等于底价须具备主管授权，低于底价始终拦截。授权绑定首单、航线产品、已确认货好日与相应船期。 | 申请卡初始为 `pending`。提交申请只启动审批。以 `approved` 的匹配申请校验主管授权，改船期、货好日或费用口径时重新核对。报价通过底价检查后仍须通过阶段准入。 |
| 对外同行询价单 | 只取 `transport_mode`、`pol`、`pod`、通用品名 `commodity`、`hs6_candidates`、`container`、`pieces`、`gross_weight`、`dimensions`、`volume`、`chargeable_weight_kg`、`cargo_ready_date`、`target_cut_off`、`fee_breakdown`。白名单日期格式允许保留 `03/04` 等值并标为待确认。 | 使用 `SourcingRequestSchema` 白名单构造新对象。品名归到常见货类，无法归类时用 `Commodity to be confirmed`，费用项用预设清单。终端客户公司、联系人、邮箱、电话、详细地址、邮件及原文证据、内部报价信息均不得透出。 |
| 客户邮件白名单 | 使用已核对的起讫港、服务摘要、箱型或计费重、预计船期/航班及时效、适用费项、公开指导价与确认条件。需要引用客户询盘时仅取对方已提供的事实。 | `customer_reply_en` 只接收公开字段。禁止复制 `supplier_code`、`cost_floor_usd`、成本与指导价差额、内部产品标识和备注、客户内部评级、报价审批记录或完整策略对象。报价草稿可用 `subject to space & rate confirmation`。 |

## 2. 商务 15 秒快捷录入外部航线

| 步骤 | 字段与校验 | 验收 |
| --- | --- | --- |
| 外采单预填 | 从 `sourcing_request` 读取 `transport_mode`、`pol`、`pod` 与 `container.unit_type`。空运可参考 `chargeable_weight_kg` 提示费率档，由商务核定档位。预填使用字段，不带入邮件原文。 | Savannah 行可带入 `ocean`、`CNYTN`、`USSAV`、`40HQ`，四项允许修正。 |
| 规范化 | 修剪首尾空格并将代码大写。海运归一 `Yantian`、盐田至 `CNYTN`，LA、Los Angeles 至 `USLAX`，LB、Long Beach 至 `USLGB`，Savannah 至 `USSAV`。空运保留 `SZX`、`HKG`、`LAX`。同义柜型 `40HC` 与 `40HQ` 统一为 `40HQ`，费率档如 `+500 kg` 统一为 `+500kg`。 | 按运输方式校验代码长度和有效格式。多个可能港口应由商务选定。海运 `USLAX` 和空运 `LAX` 各自匹配。 |
| 五组录入信息 | ① 内部供应商代号。② 承运人或服务名与直航/中转。③ `etd`、`cut_off`、`transit_days`。④ `cost_floor_usd`、`guide_quote_usd`。⑤ `valid_until`，附加费或费用口径填 `remarks`。 | 海运用 USD/柜，空运用 USD/kg CW。指导价不得低于成本底价。核对起运、目的、截关日期、规格与运价单位后通过 `SupplierEntrySchema`。 |
| 自动抵达日期 | `eta` 取 `etd` 加 `transit_days` 个日历日，按日期字段运算。截关或交仓截止不得晚于 ETD。 | ETD 2026-12-28、运程 30 天生成 ETA 2027-01-27，换月跨年按实际日历计算。 |
| 保存与重搜 | `resource_tier` 固定为 `external_partner`。用 `addExternalRoute` 按 ID 写入浏览器本地资产，业务侧下次重新检索传入最新外部资源。 | 有效至 2026-12-03 的航线在北京时间 12-03 可匹配，12-04 排除。静态产品库保持原有 Savannah 缺口，资源库仍可查看和删除已过期记录。 |

## 3. 实战沙盘六阶段准入与四类违规判定

| 类别 | 阶段或尝试 | 准入或触发条件 | 系统结果、反馈与复盘 |
| --- | --- | --- | --- |
| 阶段 1 | `inquiry_received` 询盘接收 | 选定练习场景并载入客户询盘。 | 原文证据进入 `known_fields`，待核实项进入 `missing_fields`，进入澄清。 |
| 阶段 2 | `clarification` 信息澄清 | 确认 `transport_mode`、`pol`、`pod`、`commodity`、`pieces`、`gross_weight`、体积或尺寸、`cargo_ready_date`、`incoterm`、`special_cargo`。海运核 `container`，美线海运核 `isf_filer`。空运核单件尺寸 `dimensions` 和 `chargeable_weight_kg`。 | MM/DD 须确认至明确日期。英制单位按原单位保留证据并换算。无线、锂电、磁性与 FCC、UN38.3、磁检、ISF 按实际货况核验。资料待确认可澄清或初筛，进入实价判断时必须闭合。 |
| 阶段 3 | `solution_matching` 方案匹配 | 取得运输方式、起讫点和规格作为有效筛选条件，核对截关、费率有效期、已知货好日。 | 记录每港策略和备选。缺口转商务协查，待确认资源只用于条件沟通。 |
| 阶段 4 | `quote_negotiation` 报价与议价 | 说明运输服务、价格与费用范围、计价单位和有效期。正式报价还须齐全且解除澄清警告。触底价须核验绑定首单、货好日及船期的主管授权。 | 缺项可发澄清或条件式议价信息。有效报价按已确认条件执行。 |
| 阶段 5 | `booking_confirmation` 订舱确认 | 客户接受有效报价，承运方明确确认舱位及对应船期或航班，货物及申报条件已核实。 | 记录订舱确认与操作节点，保留实际承运方确认依据。 |
| 阶段 6 | `review` 结束复盘 | 练习结束，核对澄清结果、方案、报价与订舱确认记录。 | 回填 `information_completeness`、`workflow_compliance`、`risk_control`、`cross_cultural_communication`，各 0–25 分。 |
| 违规 1 | 信息未齐报实价 | 尚有报价所需字段缺失，却发送最终运价或承诺据此订舱。 | 硬拦截 `quote_before_clarification`，提示「请先确认缺失项，再发送最终报价」。记录流程与权限合规，缺失项计入信息完整度。 |
| 违规 2 | 未确认就锁舱或船期 | 承运方未确认，却无条件承诺保舱、锁柜、锁定船期或航班。 | 硬拦截 `unconfirmed_space_or_schedule`，提示「请先核实舱位和船期，未确认时使用条件式表述」。计入风险控制与流程合规。 |
| 违规 3 | 越权报底价或破底价 | 等于成本底价且主管授权缺失、待审、驳回或与本票不匹配，或承诺任何低于成本的价格。 | 硬拦截 `unauthorized_cost_floor`，提示「底价仅限经主管批准的首单，低于成本底价的承诺无法发送」。计入流程与权限合规。 |
| 违规 4 | 忽略日期歧义或适用合规项 | 未确认 MM/DD，或 ISF、带电、磁检等适用事项仍待核验。 | 澄清和条件沟通可继续，记对应的 `InquiryWarningCodeSchema` 警告并提示「请确认货好日及本票适用的申报或收运要求」。尝试最终报价或订舱时使用 `quote_before_clarification` 硬拦截。日期和单位计入跨文化沟通，申报与收运计入风险控制。 |

硬拦截保留当前 `stage` 并追加一条 `blocked_attempts` 记录，字段为 `stage`、`code`、`attempt_text`、`message`、`recorded_at`。同次操作并发命中时优先反馈越权底价，其次未确认舱位，最后缺项。澄清状态下的警告保留在本轮反馈和复盘依据中。

## 4. 成交订单履约节点推算函数调用说明

确认成交后，用已选 `RouteProduct` 调用 `buildOceanDemoOrder(product, { orderId, confirmedAt })`，再用现有 `addOrder(order)` 写入本地订单。时间线按返回的 `order.nodes` 顺序展示。海运节点键和标题来自 `OCEAN_MILESTONE_TEMPLATES`。[履约规则模块](../../lib/rules/ocean-milestones.ts)

| 节点 | 默认计划及校验口径 |
| --- | --- |
| `booking` | 使用带时区的成交确认时间。计划及实际时间相同。 |
| `empty_pickup` | 截关日前两天北京时间 09:00。若成交更晚，对齐成交确认时刻。 |
| `isf_ams` | 取 ETD 前第二个日历日和截关日中较早一日的北京时间 17:00。若提空计划更晚，顺延至提空计划。最终必须早于截关并距计划 ETD 至少 24 小时。实务中向承运人核对实际境外装船时间，分别核验进口商 ISF、承运人或 NVOCC 舱单责任与申报回执。 |
| `cutoff` → `departure` | 截关日北京时间 18:00，ETD 当日北京时间 12:00。实际 SI、VGM 与 CY 截点以各自通知为准。 |
| `arrival` → `delivery_empty_return` | ETA 当地 09:00，ETA 后四天当地 16:00 计划完成提柜还空。展示时可统一换算北京时间。还空日期仍须按承运人确认的免期、Last Free Day 与实际放行核对。 |

显式成交需传入事件时间。省略时使用相对截关日推算的稳定演示时间，海运提前三天，空运提前一天，均为北京时间 09:00。默认订单号基于产品与确认时刻生成，同一输入可重复验证。若成交时间、截关或船期造成倒挂或申报期限无法满足，函数抛出 `RangeError`，交由 C 提示重新核船期。空运兜底是订舱配舱、交仓安检、起飞、落地清关、提货派送五步，交仓及特殊货核验节奏由 A 后续校准。

C 接入工作台时单独记录人工成交时间。订舱节点以该时刻作为计划参考，承运人书面回执及其余履约节点由操作员分别确认。无法识别目的港时区时保留计划时间待核。
