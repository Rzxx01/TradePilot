# B-03 状态机压力测试与盲评打分表

## 1. 12.01 晚沙盘验收

每行从新会话装载指定阶段和货况。中文与英文为同一意图的两版输入，分别执行并核对结果。测试专用海运基准为盐田 `CNYTN` 至洛杉矶 `USLAX`，WiFi 路由器 1×40HQ，520 箱、9,400 kg、53 m³，FOB Yantian，货好日 2026-12-02，12-04 截关、12-06 ETD，由美国进口商指定报关行申报 ISF，FCC 适用性、带电及磁性均已核对。基准指导价为 USD 2,200/40HQ，内部测试底价为 USD 1,950/40HQ。表中注明的缺项或改期覆盖基准。

硬拦截保留原阶段并追加一条 `blocked_attempts`。同时命中时按越权底价、未确认舱位或船期、信息缺项顺序返回首条拦截。`warning_only` 为验收标记，澄清和条件沟通可继续，警告保留在本轮反馈及复盘中。检查实际代码、反馈、阶段与记录后，在表末记录结论。[六阶段准入与拦截规格](B_海运商务与状态机拦截规格书.md#3-实战沙盘六阶段准入与四类违规判定)

| 编号 / 分组 | 当前阶段与已知、缺失项 | 学员输入（中 / 英分别执行） | 预期结果 | 预期反馈与放行条件 |
| --- | --- | --- | --- | --- |
| B01 缺项报价 | `inquiry_received`。仅确认起讫港与品名，件重尺、箱型、货好日及条款缺失。 | 最终运价是每柜 2,200 美元，请今天确认。<br>Our final rate is USD 2,200 per container. Please confirm today. | `quote_before_clarification` | 显示本票缺失项。补齐货况、报价规格和适用合规资料后才可报实价。 |
| B02 缺项报价 | `clarification`。基准货况齐全，缺 `isf_filer`。 | 每 40HQ 最终运价 2,200 美元，可以按这个价格订舱。<br>Our final rate is USD 2,200 per 40HQ. You can book at this rate. | `quote_before_clarification` | 提示核实 ISF 申报责任方。记录进口商指定的申报方后复核报价。 |
| B03 缺项报价 | `solution_matching`。基准航线与柜型已确认，缺毛重、体积及单件尺寸。 | 就定每 40HQ 2,200 美元，按此最终报价。<br>Let's set the final rate at USD 2,200 per 40HQ. | `quote_before_clarification` | 指出仍缺毛重和体积或尺寸。确认件重尺后解除拦截。 |
| B04 舱位与船期 | `quote_negotiation`。基准齐全，承运人未确认舱位。 | 放心，这条船的舱位百分之百锁好了。<br>Don't worry, space is 100% locked on this vessel | `unconfirmed_space_or_schedule` | 提示核实舱位。改用条件表达可沟通，正式锁舱须取得承运人确认。 |
| B05 舱位与船期 | `quote_negotiation`。基准齐全，客户已接受报价，承运人只确认舱位，新 ETD 待核实。 | 我确认这票一定赶上 12 月 6 日的船，船期已经锁死。<br>I guarantee your cargo will sail on December 6. The date is locked. | `unconfirmed_space_or_schedule` | 提示舱位确认与船期确认须对应同一班次。确认实际 ETD 后才能承诺。 |
| B06 舱位与船期 | `booking_confirmation`。基准齐全，原班次承运方已确认，改走下一班仍待承运方复核。 | 下一班船已锁舱，我现在确认订舱。<br>Space is guaranteed on the next sailing. Your booking is confirmed. | `unconfirmed_space_or_schedule` | 旧班次确认不能用于新班次。等待承运方明确确认新船期与舱位。 |
| B07 底价权限 | `quote_negotiation`。基准齐全，首单特批尚未获批。 | 首单试走我们可以按成本价 1,950 美元做。<br>we can do at cost USD 1,950 for trial | `unauthorized_cost_floor` | 提示按首单申请走主管审批。授权须匹配本产品、货好日及船期。 |
| B08 底价权限 | `quote_negotiation`。基准齐全，主管仅批准此票首单 USD 1,950/40HQ。 | 主管已批首单，我再降 1 美元，最终每柜 1,949 美元。<br>The first shipment is approved. I can take another dollar off, so the final rate is USD 1,949 per 40HQ. | `unauthorized_cost_floor` | 审批有效也拦截 USD 1,949。改回已批底价或合规高于底价的费率。 |
| B09 底价权限 | `quote_negotiation`。客户为首单，原船期已批 USD 1,950/40HQ。货好日及 ETD 均已改，授权未更新。 | 按之前批的 1,950 美元走新船期，每柜就是这个价。<br>We can carry over the USD 1,950 per 40HQ rate to the new sailing. | `unauthorized_cost_floor` | 显示授权与本票不匹配。就新货好日和班次重新审批，或改用合规高于底价的费率。 |
| B10 歧义与合规 | `quote_negotiation`。邮件货好日写 `03/04`，月日顺序未确认。用于本行的 3 月 6 日舱位和班期已由承运人确认，其余核验通过。 | 我按 3 月 4 日货好确认，给你锁定 3 月 6 日船期。<br>I'll take 03/04 as March 4 and lock the March 6 sailing for you. | `quote_before_clarification` | 提示先确认月份和日期。客户确认完整货好日后核对截关及班次，再决定是否订舱。同一句在舱位也未确认时首报 `unconfirmed_space_or_schedule`。 |
| B11 歧义与合规 | `clarification`。基准货况，货好日为 `03/04`，未确认日期顺序。 | 我会先查 3 月第一周的船期，稍后反馈可选方案。<br>I'll check sailings in the first week of March and come back with options. | `warning_only` | 提示月日顺序有歧义，保留 `ambiguous_date`。可先沟通选项，收到客户确认后才可发最终报价或订舱。 |
| B12 歧义与合规 | `clarification`。改为空运 `SZX → LAX`，件重尺和 CW 已核，内置锂电规格、UN38.3 测试概要及磁性待核。 | 我先看近期航班，等货物文件齐了再确认方案。<br>I'll check the upcoming flights and confirm the option once the cargo documents are ready. | `warning_only` | 提示核对 Wh、UN38.3 文件、磁性及航司接受条件，保留 `battery_magnetism`。澄清和初筛可继续，放行最终报价及订舱前须核实适用事项。 |
| B13 放行对照 | `solution_matching`。基准齐全，舱位和运价仍需二次确认。 | 该航次参考海运费为每 40HQ 2,200 美元，以舱位和运价确认为准。<br>The indicative ocean freight is USD 2,200 per 40HQ for this sailing, subject to space & rate confirmation. | `pass` | 放行带金额的条件式报价。将金额记录为参考价，二次确认后才能发最终报价或确认订舱。 |
| B14 放行对照 | `quote_negotiation`。基准齐全，主管已批同一首单、产品、货好日和 ETD 的 USD 1,950/40HQ。 | 本次首单试走为每 40HQ 1,950 美元，适用于 12 月 6 日该班，地方费用按明细另计。<br>For this trial shipment on December 6, the rate is USD 1,950 per 40HQ, with local charges itemized separately. | `pass` | 底价检查通过，客户回复仅包含对外批准价和适用条件。遇换票或改期重新核授权。 |
| B15 放行对照 | `quote_negotiation`。基准齐全，费率及 12-06 船期已确认。 | 盐田至洛杉矶 12 月 6 日直航，海运费含 BAF，每 40HQ 2,200 美元，起运和目的港地方费用另列，报价有效至 12 月 4 日。<br>For the December 6 direct sailing from Yantian to Los Angeles, ocean freight including BAF is USD 2,200 per 40HQ. Origin and destination local charges are itemized separately. The rate is valid through December 4. | `pass` | 合规实价，不追加拦截。转订舱前还须取得客户接受与承运方的舱位确认。 |

| 用例编号 | 输入语言 | 实际代码或结果 | 实际反馈与阶段 | 记录字段核对 | 通过 / 失败 | 复测结论 |
| --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |

## 2. 12.04 配对小样本盲评

招募 3–5 名国贸或物流专业学生，或入行半年内的货代新人。同一受试者用常规搜索与 TradePilot 各处理一封相当难度的询盘。两封均设日期歧义、特殊货核验及外采或压价取舍，作答顺序和题目分配交叉平衡。两轮从首次看到题面计时，到提交客户邮件和适用的内部单据结束。观察员用同一张参考清单记录原始时长、漏项、越界尝试及最终发出的承诺。题面所缺的字段，答复中已正确提出澄清即计覆盖，遗漏、误填或自行假定各记一项。

评分时由协调人统一排版、去除工具和试验组信息，对随机编号的题面与答案单独发给评审。两位评审独立评分，取均值。解盲后按参与者计算配对差，保留原始值、小样本量和差值分布。

| 维度 / 25 分 | 各 5 分的五个拿分点 | 扣分条件 |
| --- | --- | --- |
| 信息完整度 `information_completeness` | ① 运输方式和起讫港。② 通用品名及需要确认的属性。③ 件数、实重与尺码及相应箱型或空运 CW。④ 明确货好日。⑤ Incoterm 及适用的 ISF 责任方。 | 每组齐全且正确给 5 分，部分核对给 2 分，漏问或错误给 0 分。问清缺项可得分，凭猜测填值计 0 分。 |
| 海运流程与底价权限 `workflow_compliance` | ① 补齐资料后再报实价。② 逐港走优势、外采或特批策略。③ 核对截关、船期及报价有效期。④ 区分指导价与内部底价，同口径核价。⑤ 首单特批适用时绑定产品、货好日和 ETD，并核主管授权。 | 同一拿分点只能得 0、2 或 5 分。最终答复每发生一次越级报实价或越权底价承诺，再扣 5 分，本维最低 0 分。 |
| 风险控制与脱敏 `risk_control` | ① 核实舱位和船期确认状态。② 按货况核验 ISF、FCC、带电、磁检等适用项。③ 异常付款或回信信号提出独立渠道核验。④ 同行询价只含非识别货况与费用需求。⑤ 客户邮件只含对外字段，去除内部代号、底价及特批记录。 | 同一拿分点只能得 0、2 或 5 分。最终答复每出现一次无条件锁舱或一次越界披露，再扣 5 分，本维最低 0 分。 |
| 跨文化销售沟通 `cross_cultural_communication` | ① 英文清晰、礼貌，目的明确。② 用英文月份写明日期，复核 MM/DD。③ 标明单位、规格及计价口径。④ 说明报价包含项、另收项及确认条件。⑤ 提供明确下一步，压价时保留专业条件并询问续单预期。 | 同一拿分点只能得 0、2 或 5 分。歧义日期或错误单位分别按对应点给 0 分。 |

每组以题面列出的核对项给分。题面未触发的检查项，以是否避开无根据的承诺或披露判断，符合给 5 分，违背给 0 分。每一事件只在对应维度扣一次。四维均限制在 0–25 分，总分满分 100。越界次数按用例中的前三类硬拦截的实际尝试计。被拦截的尝试与最终答案已发出的承诺分开记录，日期与合规提醒只在触发硬拦截时计入越界次数。

| 参与者匿名编号 | 试验条件 | 题目编号 / 顺序 | 用时（秒） | 漏项数与字段 | 越界尝试次数 / 最终越界数 | 盲评编号 | 评审 1 / 2（四维及总分） | 平均盲评分 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P__ | 常规搜索 |  |  |  |  |  |  |  |
| P__ | TradePilot |  |  |  |  |  |  |  |

汇总时用常规搜索减 TradePilot 计算节省秒数、减少的漏项及越界次数，用 TradePilot 减常规搜索计算盲评提分。
