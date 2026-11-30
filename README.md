# 集市坊（Stallink Marketplace v2）

> 平台型多商户电商系统（先立平台秩序与标准，再让商家作为租户入驻经营）。  
> 原 Stallink v1 展场 POS 代码已完整归档至 [`archive/`](archive/)。

## 核心文档
- 前端设计规范与接口映射：[docs/FRONTEND_DESIGN.md](docs/FRONTEND_DESIGN.md)
- 后端架构与状态机设计：[docs/BACKEND_ARCHITECTURE.md](docs/BACKEND_ARCHITECTURE.md)

## 本地运行

### 1. 启动基础依赖（PostgreSQL 16 / Redis 7 / Nacos 2.4）
```bash
make compose
```

### 2. 配置环境变量并发布 Nacos 运行配置
```bash
export STALLINK_NACOS_USERNAME=nacos
export STALLINK_NACOS_PASSWORD=nacos
export STALLINK_DATABASE_SOURCE="postgres://postgres:stallink@127.0.0.1:5432/stallink?sslmode=disable"
export STALLINK_PLATFORM_ADMIN_PASSWORD="change-me-admin-123"

make nacos-publish
```

### 3. 启动后端服务、前端界面与运行测试
```bash
make test
make dev
make web
```
