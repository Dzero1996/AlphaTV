# AlphaTV

开源 AI 视频创作平台 — 节点式工作流，自定义 API 网关，不受任何供应商控制。

## 核心理念

- **开源自由**：全部源代码开放，可自部署、自修改
- **自定义 API**：不绑定任何 AI 供应商，自由接入 OpenAI、Anthropic、Replicate、fal.ai 等任意模型
- **节点式工作流**：可视化画布，从剧本 → 分镜 → 图像生成 → 视频生成 → 最终合成

## 技术栈

| 层面 | 技术 |
|---|---|
| 前端 | Next.js 15 + React 19 + TypeScript |
| 节点编辑器 | React Flow (@xyflow/react) |
| 状态管理 | Zustand |
| UI 组件 | shadcn/ui + Tailwind CSS |
| API 层 | tRPC（端到端类型安全） |
| 认证 | NextAuth.js v5 |
| 数据库 | PostgreSQL + Prisma |
| 任务队列 | pg-boss |
| 构建工具 | Turborepo + pnpm |

## 快速开始

### 前置条件

- Node.js >= 20
- pnpm >= 10
- PostgreSQL（可通过 Docker 提供）

### 开发环境搭建

```bash
# 1. 克隆项目
git clone https://github.com/alphatv/alphatv.git
cd alphatv

# 2. 安装依赖
pnpm install

# 3. 配置环境变量
cp .env.example .env
# 编辑 .env，设置 DATABASE_URL 和其他配置

# 4. 启动 PostgreSQL（使用 Docker）
docker compose -f docker/docker-compose.yml up -d postgres

# 5. 初始化数据库
pnpm run db:push

# 6. 启动开发服务器
pnpm run dev
```

访问 http://localhost:3000

### Docker 一键部署

```bash
docker compose -f docker/docker-compose.yml up -d
```

## 项目结构

```
alphatv/
├── apps/
│   ├── web/          # Next.js 前端 + API
│   └── worker/       # 后台任务处理器
├── packages/
│   ├── core/         # 共享类型、Provider 接口、适配器
│   ├── db/           # Prisma Schema + 数据库客户端
│   └── auth/         # NextAuth 认证配置
├── tooling/          # 共享配置（TypeScript, ESLint, Tailwind）
└── docker/           # Docker 部署文件
```

## 内置 AI 提供商

| 提供商 | 能力 |
|---|---|
| **OpenAI** | GPT-4o（剧本/分镜）、DALL-E 3（图像生成） |
| **Anthropic** | Claude（剧本/分镜） |
| **Replicate** | SDXL、Stable Video Diffusion、CogVideo 等 |
| **fal.ai** | Flux、Fast-SVD（图像/视频） |
| **Custom HTTP** | 自定义 API 端点，模板化请求/响应 |

## 工作流节点

| 节点 | 功能 |
|---|---|
| Script | LLM 生成剧本 |
| Storyboard | 剧本拆分为分镜描述 |
| Image Shot | 文生图 / 图生图 |
| Video Shot | 文生视频 / 图生视频 |
| Compose | FFmpeg 合成最终视频 |

## 添加自定义 AI 提供商

通过 Custom HTTP Provider，无需写代码即可接入任意 API：

```json
{
  "endpoint": "https://your-api.com/generate",
  "method": "POST",
  "headers": { "Authorization": "Bearer {{apiKey}}" },
  "requestTemplate": "{\"prompt\": \"{{prompt}}\", \"width\": {{width}}}",
  "responseMapping": {
    "outputUrls": "$.output.images[*].url",
    "status": "$.status"
  }
}
```

## License

MIT
