# Design Copilot V3 Phase 1 — Preserved UI

这是基于 V2.1 原工作台模板的增量版本。顶部栏、三栏布局、原配色、字体、间距、表单和基础视觉文件保持不变；V3 只增加设计意图、方向比较、候选预览、版本采用和分类复查。

## 启动

需要 Node.js 20 或以上版本。在项目根目录运行：

```powershell
npm start
```

默认访问 `http://127.0.0.1:3000`。无需密钥时，在原项目表单底部的 Provider 中选择“本地演示”；演示数据会明确标注，不会冒充真实模型结果。

## 真实模型

复制 `.env.example` 为 `.env`，配置：

```ini
OPENAI_API_KEY=
OPENAI_MODEL=gpt-5-mini
OPENAI_BASE_URL=https://api.openai.com/v1
AI_PROVIDER=llm
```

变量名沿用原项目，可指向 DeepSeek 等 OpenAI-compatible 服务。API Key 只由 `server.mjs` 从服务端环境读取。

DeepSeek 示例：`OPENAI_BASE_URL=https://api.deepseek.com`、`OPENAI_MODEL=deepseek-flash`。图片分析要求模型支持图片输入；DeepSeek Flash 使用 Chat Completions 的图片输入格式。图片仅在用户点击分析时发送给配置的模型服务，大小上限 600,000 字节；原图不存入项目历史，识别出的文字和勾选项会保存在本地项目中。本机未配置真实密钥，尚未验证真实模型输出质量。

## V3 增量流程

1. 使用原项目表单输入需求或选择原有 Preset。
2. 在 Project Context 中编辑设计意图。
3. 查看并修改合并后的设计计划；没有研究证据的洞察标记为待验证假设。
4. 比较共享相同内容和任务的两个移动首页方向。
5. 采用一个方向后，局部修改先进入候选预览。
6. 用户应用后才产生新版本；支持放弃和撤销。
7. 在体验模式中按设计计划逐步模拟主任务，也可体验卡片和导航；不执行真实业务。
8. 对照目标复查约束、假设和审美建议，并记录保留理由。
9. 用户确定版本不代表全部检查通过，未解决项会保留到历史。

## 原模板保护

- `styles.css`、`calibration.css`、`v2.css` 与原 V2.1 逐字节一致。
- `index.html` 保留原工作台结构，增加 V3 资源引用和原版 V2.1 入口。
- 原 `app.js` 保留，V3 控制器存在时只跳过重复事件绑定。
- 窄窗口增加必要的布局适配；桌面基础样式文件保持原样。
- V3 使用独立 localStorage key，不覆盖 V2 项目与历史。

## 验证

```powershell
pnpm run check
```

最近一次自动回归 34/34 通过。新增地址伪造与整体请求上限检查、模拟任务步骤及版本隔离检查。线上已验证两种需求的计划生成、方向、评审、局部修改，以及一张简单图片的识别；复杂参考图、弱网表现与完整无障碍仍需验收。

## 截图

- `baseline-v2-template.png`：原 V2.1 初始模板基准。
- `preview-v3-preserved-template.png`：修正版初始页。
- `preview-v3-preserved-directions.png`：两种首页方向。
- `preview-v3-preserved-revision.png`：未应用候选。
- `preview-v3-preserved-complete.png`：保留真实未解决项的完成状态。

以上截图是早期记录，不代表最新手机预览或窗口适配。

详见“修改说明.md”“测试结果.md”和“尚未完成事项.md”。

## 费用保护与边界

模型调用同时使用每 IP 限流和每实例整体限流（默认每分钟 120 次，可用 `AI_GLOBAL_RATE_LIMIT_PER_MINUTE` 配置）；多实例之间不共享计数，也不代替供应商的账单上限。Render 转发地址的信任方式需要在实际部署环境核验。参考图只作为设计参考，模型对配色的映射属于近似建议，不保证准确复刻。
