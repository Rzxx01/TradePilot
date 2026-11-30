# TradePilot 贸航

面向美线海空运货代的询盘工作台、实战沙盘、知识与外部资源库和履约时间线。

```powershell
npm ci
npm run dev
```

打开 [http://localhost:3000/desk](http://localhost:3000/desk) 即可在 Demo Mode 下操作。真实服务配置见 [.env.example](.env.example)。

M2 `0.2.0` 提供工作台与知识卡的知乎站内入信、[出海实战沙盘](http://localhost:3000/simulator) 和 [B03 压力验收](http://localhost:3000/simulator/cases)。工作台英文草稿保存在当前标签页，可在同一标签页切到知识库采纳话术。

执行 `npm test` 可复跑 M1 解析测试、B01–B15 中英文用例和 A2 四条回放。A、B 的线上核验步骤见 [M2 交接记录](docs/handoff/M2-工程验收与交接.md)。
