# 设计文档：Pipeline 闭环 + 国产模型深度适配

生成方式：/office-hours 工作流
日期：2026-05-21
分支：main
仓库：Dzero1996/AlphaTV
状态：已批准
模式：Builder

---

## 一、我们在哪

架构重构（6 阶段、22 个 commit）已经完成了。Pipeline 引擎的四个步骤（脚本→分镜→镜头→合成）全部实现并通过测试，Worker 端的 ffmpeg 视频合成也已经就绪。前端有 React Flow 编辑器和六个节点类型，有 Zustand 状态管理层，有 Provider 配置页面。

**问题是前后端之间少了一根线。** 引擎代码在 core 包里写好了，但没有可以调用的 API 端点。编辑器能拖拽节点，但不能真正运行管线。Kimi 和 MiniMax 这些国产模型的适配器也不存在。作为一个用户，你没有一条路能从"输入一段中文"走到"得到一个视频"。

## 二、我们要做什么

输入一段中文故事，点一个按钮，等一分钟，看到完整的剧本、分镜画面、视频片段。DeepSeek 写剧本，Kimi 润色，MiniMax 配音——国产模型全线贯通，整条链路在前端可见。

## 三、约束条件

- 独立开发者，一个人在干
- 技术栈不动：pnpm + Turborepo + Next.js 15 + tRPC 11 + Zustand 5 + React Flow
- 已有的东西尽量复用：Pipeline 引擎、Provider 配置系统、Zustand stores、editor-controls 组件骨架
- Worker 和 ffmpeg 合成暂时不碰，以后再接

## 四、确认的前提

1. **前后端都要参与。** 不是写个 CLI 脚本自己跑，是真正从浏览器触发、经过 API、返回结果的前端到后端闭环。

2. **视频合成是加分项，不是 MVP 必要项。** ShotStep 通过 AI 提供商的 ImageToVideo API 生成单个视频片段（这是 API 调用，不是 ffmpeg）。ComposeStep 的 ffmpeg 拼接、字幕烧录、转场是锦上添花，MVP 不阻塞于此。**关键区分：ShotStep 有视频输出，ComposeStep 没有最终成片。**

3. **Provider 配置全部在前端 UI 管理。** API key、模型选择、参数调优都在设置页面配置好，存数据库。管线运行时从数据库读取——不写死在 env 文件里。

4. **中文优先。** 界面、剧本、旁白、字幕默认中文。DeepSeek、Kimi、MiniMax 与 OpenAI 是同等质量的一等公民，不是"也支持"而是"优先适配"。

## 五、管线四步（别搞混）

| 步骤 | 干什么 | 用什么 | 产出什么 |
|------|--------|--------|----------|
| ScriptStep | LLM 写剧本 | 大语言模型 | 标题 + 旁白 + 画面描述 + 时长 |
| StoryboardStep | 每句旁白生成一张图 | 文生图模型 | 分镜帧数组，每帧有图片 URL |
| ShotStep | 每张分镜图生成视频片段 | 图生视频 API | 视频片段数组，每个有 videoUrl |
| ComposeStep | 拼接 + 字幕 + 音轨（暂缓） | ffmpeg | 合成配方（MVP 不实际渲染） |

**ShotStep 产出的视频片段来自 AI 提供商的 API，不是 ffmpeg。** 比如用 Replicate 的 Stable Video Diffusion 或 fal.ai 的图生视频模型——调用 API，拿到视频 URL，这就是 VideoClip 的内容。

## 六、API 怎么设计

### `pipeline.run` — 一个端点搞定

**输入：**
```
prompt: string           // 必须。比如"一个程序员在深夜写出了一段能自我进化的代码"
style?: string           // 风格。"赛博朋克"/"宫崎骏"/"纪录片"
language?: "zh" | "en"   // 默认中文
shotCount?: number       // 镜头数，默认 6
providerSelections: {
  llm: string            // 选哪个 LLM：deepseek | openai | kimi
  textToImage: string    // 选哪个文生图：openai | replicate | fal | comfyui
  imageToVideo: string   // 选哪个图生视频：replicate | fal | comfyui
}
```

**成功时返回：**
```
{
  script: {
    title: "自我进化的代码",
    lines: [
      { narration: "凌晨三点，屏幕的光映在张远的脸上...", visualDescription: "昏暗的房间...", durationMs: 5000 },
      ...
    ]
  },
  storyboard: {
    frames: [
      { line: {...}, imageUrl: "https://...", prompt: "...", modelId: "fal" },
      ...
    ]
  },
  clips: [
    { frame: {...}, videoUrl: "https://...", durationMs: 5000, modelId: "replicate" },
    ...
  ]
}
```

**失败时返回：**
```
{
  error: {
    step: "StoryboardStep",      // 哪个步骤出错
    code: "RATE_LIMIT",          // VALIDATION | PROVIDER | AUTH | RATE_LIMIT | NETWORK
    message: "fal.ai rate limit exceeded, retry after 30s"
  }
}
```

### 超时怎么办

6 个镜头的情况下，LLM 生成约 5 秒 + 6 次文生图约 18 秒 + 6 次图生视频约 60 秒 ≈ **总共约 80-100 秒**。超过了 Next.js API Route 默认的 60 秒限制。

**MVP 方案：** `pipeline.run` 是同步端点。API Route 设置 `maxDuration: 120`（需要 Pro 计划或者自部署；Hobby 计划锁死 60 秒）。如果后续需要更长执行时间，改成 `pipeline.start` + `pipeline.poll` 两步模式。

### 出错了怎么办

- **ScriptStep 失败** → 直接返回错误，后面不跑了
- **StoryboardStep 部分失败** → 已生成的 Script 和已完成的分镜帧都返回，标记哪些帧失败了
- **ShotStep 部分失败** → Script + Storyboard + 已完成的视频片段都返回，标记失败的帧
- **Provider 没配置** → 返回 AUTH 错误，前端引导去设置页面
- **API 限流** → 返回 RATE_LIMIT 错误，建议换模型或等一会

### 权限

复用现有的登录认证。登录用户都可以调用，暂时不加额外限流。

## 七、三种方案对比

### 方案 A：极简闭环
一个端点 + 一个按钮。不新增适配器，不碰 worker。
- 好处：今晚就能跑通
- 坏处：太薄，像后端 demo，不是产品

### 方案 B：节点级独立执行
编辑器中每个节点选中后单独执行，不强制跑完整管线。
- 好处：灵活
- 坏处：前端状态管理复杂，和已有 Pipeline 引擎功能重叠

### 方案 C：Pipeline API + 国产模型（已选择）
Pipeline API 同步执行前三步 + 新增 Kimi/MiniMax 适配器 + 前端 store 接真实 API。
- 好处：复用已有资产（pipeline store、editor-controls、provider router），国产模型深度适配，架构预留了 Compose 接 Worker 的口子
- 坏处：同步执行可能慢，但没有 WebSocket 实时进度——MVP 阶段可以接受

**选了 C。** 已有积木（pipeline 引擎、provider 配置 UI、editor controls 组件、pipeline store）全是方案 C 的零件，不用是浪费。A 太薄 B 太厚，C 刚好。

## 八、成功的标准

- 在设置页面配好 DeepSeek 或 Kimi 的 API key，配好 Replicate 或 fal.ai 的 key
- 在编辑器中点击"运行管线"，输入一段中文提示
- 30-90 秒后看到：完整中文剧本、分镜画面（含图片预览）、视频片段（含链接）
- 能看见每一步正在进行中还是完成了还是失败了
- 没配 Provider 的时候能看到引导，不是白屏报错

## 九、测试策略

- **Kimi/MiniMax 适配器**：写 contract 测试（验证 schema、capability 声明、入参校验），对齐已有的 OpenAI/DeepSeek contract 测试
- **pipeline.run 端点**：tRPC procedure 测试，用 mock 的 ProviderRegistry，验证输入校验和错误路径
- **前端**：手动验证（配好 key → 输入 prompt → 看结果）。web 包暂时没装 vitest

## 十、下一步

### 第 1 步：新增 Kimi + MiniMax 适配器
- 创建 `packages/core/src/provider/adapters/kimi.adapter.ts`
- 创建 `packages/core/src/provider/adapters/minimax.adapter.ts`
- 复用已有的 ProviderHttpClient，对齐 DeepSeek 的写法
- 注册到 ProviderRegistry，加 contract 测试

### 第 2 步：Pipeline tRPC 端点
- 创建 `apps/web/src/server/api/routers/pipeline.ts`
- 从数据库读取用户的 provider 配置
- 构建 ProviderRegistry，跑 ScriptStep → StoryboardStep → ShotStep
- 配好超时设置

### 第 3 步：前端接上
- `usePipelineStore` 接真正的 API 调用
- `editor-controls.tsx` 加"运行管线"按钮和 provider 选择下拉
- 显示每步进度和结果
- 错误时引导用户去设置页面

### 第 4 步：中文化
- 所有界面文案默认中文
- 剧本生成的系统提示要求中文输出
- Provider 列表：国产模型排前面
