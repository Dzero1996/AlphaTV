# 设计文档：DAG 编排引擎——资源驱动的节点创作工作台

生成方式：/office-hours 工作流
日期：2026-05-21
分支：main
状态：APPROVED
模式：Builder
替代：Administrator-main-design-20260521-104450.md（产品理解错误，已作废）

---

## 一、问题

Pipeline 引擎现在是写死的线性步骤：脚本→分镜→镜头→合成。但你要的不是这个。你要的是按电影创排逻辑自由编排节点——先建世界观，再设计角色，写剧本时引用角色，画分镜时引用角色参考图保证形象一致，生成视频，生成配音配乐。每个节点用哪个模型，创作者自己决定。

**线性 Pipeline 撑不起这个。** 换成 DAG 编排引擎。

## 二、看一个具体例子

别讲抽象概念，直接看一个 4 节点图是怎么跑的：

```
┌─────────────────┐
│ Character 节点    │  id: "char-1"
│                  │  type: "character"
│ 模型: DeepSeek    │  config: { providerId: "deepseek", name: "张远", ... }
│                  │
│                  │  产出 → Character { name, appearance, referenceImages }
└────────┬─────────┘
         │ 连线: source="char-1", target="script-1"
         ▼
┌─────────────────┐
│ Script 节点       │  id: "script-1"
│                  │  type: "script"
│ 模型: DeepSeek    │  config: { providerId: "deepseek", genre: "sci-fi" }
│                  │
│                  │  拿到了 → { character: Character{张远, 35岁程序员...} }
│                  │  产出 → Script { title, lines[] }
└────────┬─────────┘
         │ 连线: source="script-1", target="sb-1"
         │ 连线: source="char-1",  target="sb-1"
         ▼
┌─────────────────┐
│ Storyboard 节点   │  id: "sb-1"
│                  │  type: "storyboard"
│ 模型: fal.ai     │  config: { providerId: "fal", width: 1024, height: 576 }
│                  │
│                  │  拿到了 → { script: Script, character: Character }
│                  │  产出 → Storyboard { frames[] }
└────────┬─────────┘
         │ 连线: source="sb-1", target="shot-1"
         ▼
┌─────────────────┐
│ Shot 节点         │  id: "shot-1"
│                  │  type: "shot"
│ 模型: replicate  │  config: { providerId: "replicate", duration: 5 }
│                  │
│                  │  拿到了 → { storyboard: Storyboard }
│                  │  产出 → VideoClip[]
└─────────────────┘
```

**引擎拿到这张图后：**
1. 检查有没有死循环——没有
2. 排出执行顺序：char-1 → script-1 → sb-1 → shot-1
3. 一个一个执行，每个节点拿到上游的产出后注入自己的生成
4. 全部跑完，返回每个节点的结果

这就是 DAG 编排——不是"先脚本再分镜"的固定流程，而是你连成什么样就按什么样跑。

## 三、图验证——执行前先检查

引擎在执行前做三道检查：

1. **有没有死循环**——有的话直接拒绝
2. **连线类型对不对**——连线上声明的资源类型必须和上游节点的产出类型一致，而且下游节点必须声明了它需要这种资源
3. **模型有没有配**——每个节点的 config.providerId 必须是系统里已注册的 provider

验证失败的话返回结构化的错误信息，告诉创作者哪条连线有问题、哪个节点缺配置。不是运行时炸，是还没跑就知道不行。

## 四、节点模型——每个类型有自己的配置

```typescript
// 节点基础结构
interface WorkflowNode {
  id: string
  type: "world" | "character" | "scene" | "style" | "script" | "storyboard" | "shot" | "audio" | "compose"
  config: NodeConfig  // 按 type 不同
}

// 每个节点类型的配置各不一样：
type NodeConfig =
  | { type: "world";      providerId: string; prompt: string }
  | { type: "character";  providerId: string; name: string; description: string; outputCount: number }
  | { type: "scene";      providerId: string; location: string; mood: string }
  | { type: "style";      providerId: string; stylePrompt: string }
  | { type: "script";     providerId: string; genre?: string; targetDurationMs?: number }
  | { type: "storyboard"; providerId: string; width?: number; height?: number }
  | { type: "shot";       providerId: string; duration?: number; fps?: number }
  | { type: "audio";      providerId: string; voice?: string; speed?: number }
  | { type: "compose";    providerId?: string; outputFormat?: "mp4" }
```

provider 选什么就在节点自己的 config.providerId 里，不在 tRPC 接口参数里。创作者在编辑器节点面板里选好。

## 五、资源流转——一致性怎么保证

每个节点声明自己需要什么、产出什么：

| 节点类型 | 需要什么上游资源 | 产出什么资源 |
|---------|----------------|------------|
| world | 无 | "worldSetting" |
| character | "worldSetting" | "character" |
| scene | "worldSetting" | "scene" |
| style | "worldSetting" | "style" |
| script | "character" | "script" |
| storyboard | "script", "character", "scene" | "storyboard" |
| shot | "storyboard" | "videoClip" |
| audio | "script", "character" | "audioTrack" |
| compose | "videoClip", "audioTrack" | "finalVideo" |

**引擎执行每个节点前做资源解析：**

1. 看这个节点的入边——哪些上游节点连向它
2. 从已完成节点的产出里取出对应的资源
3. 检查连线上声明的资源类型和上游实际产出是否匹配
4. 传给 executor：`execute(node, { character: Character对象, script: Script对象 }, ctx)`

**Storyboard 节点拿到 character 资源后**，executor 内部把角色的外貌描写和参考图注入图片生成 prompt：
"在场景中，张远（35岁程序员，瘦削，戴黑框眼镜，深灰色卫衣）正站在..." 
参考图作为图片 API 的参考参数传入。

一致性不是魔法——是结构化数据在节点间有纪律地传递。

## 六、执行方式

### 触发流程

编辑器 → tRPC `graph.run({ graph: 图数据 })` → 引擎验证图 → 拓扑排序 → 逐个执行 → 返回所有节点输出 → 画布展示

### 超时

不含视频的图（角色→剧本→分镜）：约 15-25 秒，没问题。
含 6 个视频节点的图：约 60-100 秒。API Route 设 `maxDuration: 180`。

已知限制：视频节点多的时候可能超时。后期改成 `graph.start`（后台跑）+ `graph.poll`（前端轮询）。MVP 先同步。

### 出错处理

- 图验证不通过 → 返回具体哪里有问题，不执行
- 某个节点执行失败 → 标记失败，依赖它的后续节点跳过
- 前面成功的节点产出保留 → 创作者只重跑失败的
- 用户取消 → 已完成的不丢

### 部分重跑

只重跑失败的节点及其下游。新 endpoint `graph.rerun(executionId, nodeIds[])`，把上次成功的节点输出作为已解析资源传入。

## 七、方案对比

**A：最小扩展**——画布上加资源节点类型，Pipeline 不动。资源节点和生产节点混在一个画布上，一致性靠约定不靠结构。拒绝。

**B：DAG 编排引擎**——替换线性 Pipeline。节点自由连接，资源在图中流转，结构化保证一致性。基础扎实。选择。

**C：资源库独立**——资源放侧边栏，画布只放生产节点。概念清晰但一致性弱于 B。拒绝。

## 八、成功标准

- 编辑器串联 Character → Script → Storyboard → Shot 四个节点
- 每个节点独立选模型
- 点击执行，引擎按拓扑顺序跑完
- Script 引用 Character，Storyboard 里角色形象一致
- 中间节点失败，前面结果保留，只重跑失败的
- 图有环 → 拒绝执行并告知原因

## 九、实现步骤

### 第 1 步：编排引擎核心类型
- 新建 `packages/core/src/orchestration/types.ts`
- 定义图结构、节点模型（带区分联合类型的 config）、边模型
- 定义 NodeExecutor 接口和 ExecutionContext
- 定义所有资源类型
- 定义图验证错误类型

### 第 2 步：OrchestrationEngine
- 新建 `packages/core/src/orchestration/engine.ts`
- 图验证、拓扑排序、资源解析、节点调度、结果收集
- 错误处理、单元测试

### 第 3 步：Executor 实现
- 把现有 4 个 Pipeline Step 迁移为 Executor
- 新增 WorldExecutor、CharacterExecutor、SceneExecutor、StyleExecutor
- 每个写单元测试

### 第 4 步：tRPC + 前端
- 新建 `apps/web/src/server/api/routers/graph.ts`
- `graph.run` 接收图数据，从 DB 读取 provider 配置，执行引擎
- 前端执行按钮 + 结果展示

### 第 5 步：React Flow 格式转换
- ReactFlowGraph → WorkflowGraph（执行时）
- NodeOutput → React Flow node data（展示结果时）
- 节点配置面板加 provider 选择

### 后续独立 spec
- 国产模型适配器（Kimi、MiniMax、豆包）
- 中文化
