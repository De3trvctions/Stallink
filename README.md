# 集市坊（Stallink）

多商户创作者市集与线下展会摊位管理系统：以独立店铺链接作为摊位入口，支持多店铺隔离、按展会活动场次管理库存、多件阶梯优惠与固定组合套餐、现场收银开单与收款码核销，以及销售日报与 CSV 导出。

当前架构采用 **原 Go 后端（`server/`，Kratos + PostgreSQL + Redis + Nacos）** + **新版 Next.js 16 现代市集前端（`web/`，`.mh-shell` 视觉体系）**。

本机已有环境时，请先读[本地运行手册](docs/README-LOCAL-RUNTIME.md)，核对正在使用的数据库并复用 Nacos 和 Google Drive 配置。

---

## 目录结构

```text
Stallink/
├── server/                 # Go 后端服务（API、SQL 自动迁移、种子数据工具、Nacos 配置副本）
├── web/                    # Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 前端
├── docs/                   # 架构与前端设计文档
├── archive/                # 历史归档（原 v1 前端 archive/web、v2 后端方案 archive/server-v2 等）
├── docker-compose.yml      # 本地一键拉起 PostgreSQL 16 / Redis 7 / Nacos 2.4
└── Makefile                # 常用构建与启动快捷命令
```

---

## 环境要求

- **Docker & Docker Compose**（用于一键运行 PostgreSQL 16、Redis 7、Nacos 2.4；若复用已有环境可跳过 Compose）
- **Go 1.24+**（运行 `server/`）
- **Node.js 20+ & npm**（运行 `web/`）
- **Python 3**（仅在执行 `make nacos-publish` 解析 Nacos 登录 token 时需要）

---

## 启动前需要准备的资料清单

把项目交给别人或在新机器部署时，先对照下面清单准备好资料：

### A. 必填资料（缺一不可，否则后端启动校验不通过）

| 资料项 | 用途 | 对应配置 / 环境变量 |
| :--- | :--- | :--- |
| **PostgreSQL 数据库连接串** | 业务主库（需先建好空库 `stallink`，表结构由后端启动时自动迁移） | `STALLINK_DATABASE_SOURCE`，格式如 `postgres://postgres:stallink@127.0.0.1:5432/stallink?sslmode=disable` |
| **Nacos 地址与鉴权账号** | 后端启动时必须从 Nacos 拉取运行配置 `stallink.yaml` | 地址填在 `server/configs/local/stallink.yaml`（默认 `127.0.0.1:8848`）；账号密码通过 `STALLINK_NACOS_USERNAME` / `STALLINK_NACOS_PASSWORD` 传入（本地 compose 默认 `nacos` / `nacos`） |
| **Redis 地址（及密码）** | 存放平台“商品自动过审开关”状态 | 填在 Nacos 配置 `redis.addr`（默认 `127.0.0.1:6379`）；Redis 临时不可用时后端仍可启动，开关默认关闭 |
| **平台管理员口令** | 启动配置必填校验项（至少 8 位字符） | `STALLINK_PLATFORM_ADMIN_PASSWORD` |
| **本地演示种子密码**（仅初始化演示数据时必填） | 运行 `make -C server seed-local` 创建 6 个演示账号的统一密码（至少 8 位） | `STALLINK_LOCAL_SEED_PASSWORD` |

### B. 可选资料（不配置也可完整启动，按需准备）

| 资料项 | 用途 | 准备方式 |
| :--- | :--- | :--- |
| **Google Drive 图片存储凭据** | 上传/读取真实商品图、套餐图和收款码图片（不配时图片接口返回 `503`，前端自动回退为本地占位图，不影响其余功能） | 1. 准备 Google Drive 目标文件夹 ID，填入 Nacos 的 `storage.drive_root_folder_id`<br>2. 认证二选一：<br>• **方式 1（优先）**：将 `authorized_user` 或 `service_account` JSON 保存在仓库外，设置 `STALLINK_DRIVE_CREDENTIALS_FILE=/绝对路径/credentials.json`<br>• **方式 2**：在 Nacos 填 `storage.drive_oauth_web.client_id`，环境变量传 `STALLINK_DRIVE_OAUTH_WEB_CLIENT_SECRET` 与 `STALLINK_DRIVE_OAUTH_WEB_REFRESH_TOKEN` |
| **后端代理地址** | 前端服务端转发 `/api/*` 的目标地址（仅当后端不在 `127.0.0.1:8080` 时需要） | `API_ORIGIN`（默认 `http://127.0.0.1:8080`） |

---

## Nacos 配置指南

### 1. 配置加载机制（必读）

后端进程 **不会直接读取** `server/configs/nacos/stallink.yaml`：
- 本地启动入口固定是 [`server/configs/local/stallink.yaml`](server/configs/local/stallink.yaml)，里面**只写 Nacos 地址、命名空间与凭据变量**；
- 真正的全部运行参数由后端启动时从 Nacos 拉取，并支持运行中修改 Nacos 配置后热更新（若新配置校验失败会自动拒绝并保留上一份可用配置）。

Nacos 中必须存在以下坐标的配置：

| 字段 | 固定值 | 说明 |
| :--- | :--- | :--- |
| **Namespace（命名空间 ID）** | `stallink` | **注意不是 `public`**，需先建好 ID 为 `stallink` 的命名空间 |
| **Data ID** | `stallink.yaml` | 运行配置文件名 |
| **Group** | `DEFAULT_GROUP` | 默认分组 |
| **配置格式** | `YAML` | 内容以 [`server/configs/nacos/stallink.yaml`](server/configs/nacos/stallink.yaml) 为准 |

> **重要语法规则**：
> 1. Nacos YAML 里引用环境变量**必须写成 `$NAME`**（例如 `"$STALLINK_DATABASE_SOURCE"`），**不要写成 `${NAME}`**，否则 Kratos 会将其当成内部配置引用并清空。
> 2. **不要把真实数据库密码或密钥直接写进 Nacos YAML 或 Git 仓库**，保持 `$STALLINK_*` 占位符，由启动进程时通过环境变量展开。
> 3. 如果你的 Nacos **未开启鉴权**，请将 `server/configs/local/stallink.yaml` 的 `nacos.username` 与 `nacos.password` 同时置空（两者必须同时为空或同时非空）。

### 2. 三种发布 Nacos 配置的方式

- **方式一：全新本地环境（推荐）**  
  执行 `make compose` 时，`nacos-publish` 容器会自动等待 Nacos 就绪，自动创建 `stallink` 命名空间并上传 `server/configs/nacos/stallink.yaml`，无需手动操作。

- **方式二：命令行一键发布（复用已有 Nacos 或改完配置后）**  
  先导出 Nacos 账号密码，再执行：
  ```bash
  export STALLINK_NACOS_USERNAME=nacos
  export STALLINK_NACOS_PASSWORD=nacos
  make nacos-publish
  ```

- **方式三：在 Nacos Web 控制台手动配置（对接外部 / 测试环境 Nacos）**  
  1. 浏览器打开 `http://<你的Nacos地址>:8848/nacos` 并登录；
  2. 左侧进入 **命名空间** → 点击 **新建命名空间**，填写：
     - 命名空间 ID：`stallink`
     - 命名空间名：`Stallink`
  3. 左侧进入 **配置管理 → 配置列表** → 顶部切换到 `stallink` 命名空间 → 点击 **+** 新建配置：
     - Data ID：`stallink.yaml`
     - Group：`DEFAULT_GROUP`
     - 配置格式：`YAML`
     - 配置内容：复制 [`server/configs/nacos/stallink.yaml`](server/configs/nacos/stallink.yaml) 全文，按你的环境调整 `redis.addr`、`reports.timezone`、`auth.secure_cookies`、`storage.drive_root_folder_id` 等字段后点击 **发布**；
  4. 若 Nacos 不在 `127.0.0.1:8848`，同步修改 [`server/configs/local/stallink.yaml`](server/configs/local/stallink.yaml) 中的 `nacos.host` 与 `nacos.port`。

### 3. Nacos 运行配置核心字段说明

| 配置节 | 关键字段 | 默认值 / 说明 |
| :--- | :--- | :--- |
| `server` | `http.addr` | `:8080`，后端 HTTP 监听地址 |
| `data.database` | `driver` / `source` | `postgres` / `"$STALLINK_DATABASE_SOURCE"` |
| `storage` | `drive_root_folder_id` / `drive_oauth_web.*` | Google Drive 根目录 ID（必填校验项，非空即可启动）及可选 Web OAuth 凭据 |
| `auth` | `platform_admin_login` / `platform_admin_password` / `secure_cookies` | 本地 HTTP 必须 `secure_cookies: false`；上线 HTTPS 后改为 `true` |
| `redis` | `addr` / `password` / `db` / `key` | 默认 `127.0.0.1:6379`，自动过审开关键名 `stallink:platform:auto_approve` |
| `orders` | `require_idempotency` / `reservations_enabled` / `quote_ttl` / `reservation_ttl` | 开启强幂等、库存预留（15 分钟）与报价过期（60 秒） |
| `catalog` / `pricing` | `bundles_enabled` / `max_states` | 开启组合套餐与阶梯定价动态规划状态上限（`100000`） |
| `reports` | `daily_at` / `timezone` | 每日自动出报时间 `00:10`，默认时区 `Asia/Kuala_Lumpur` |
| `logging` | `level` / `format` / `outputs` / `environment` | 日志级别、格式与输出目标 |

---

## 快速开始（5 分钟本地启动）

### 1. 准备环境变量文件并启动基础设施（PostgreSQL / Redis / Nacos）

```bash
cp .env.example .env
# 按需修改 .env 中的端口与密码，然后启动依赖容器
make compose
```

`docker compose up -d` 会拉起并检查以下服务健康状态（默认仅监听 `127.0.0.1`）：
- **PostgreSQL 16**：`127.0.0.1:5432`（默认库 `stallink`，用户 `postgres`，密码 `stallink`，数据持久化在 `stallink-postgres` 卷）
- **Redis 7**：`127.0.0.1:6379`（已开启 AOF 持久化 `stallink-redis` 卷，存放平台自动过审开关）
- **Nacos 2.4**：`127.0.0.1:8848`（开启鉴权与健康检查，默认账号密码 `nacos` / `nacos`，数据持久化在 `stallink-nacos` 卷）
- **nacos-publish**：等待 `nacos` 变为 `healthy` 后，自动创建 `stallink` 命名空间并上传 `server/configs/nacos/stallink.yaml`

> 如果本机已有运行中的 Postgres / Redis / Nacos 容器占用上述端口，可以：
> - 直接修改 `.env` 中的 `POSTGRES_PORT` / `REDIS_PORT` / `NACOS_PORT`（并同步调整 `STALLINK_DATABASE_SOURCE` 及 `server/configs/local/stallink.yaml`），或者
> - 跳过 `make compose`，直接按[本地运行手册](docs/README-LOCAL-RUNTIME.md)复用已有容器和已发布配置。

### 2. 加载环境变量

```bash
set -a && source .env && set +a
```

> 如果 Nacos 中缺少目标配置，或确认需要应用模板上的改动，再发布配置：
> ```bash
> make nacos-publish
> # 或通过 Compose 重新执行发布任务：
> docker compose up -d nacos-publish
> ```

### 3. 初始化本地演示数据（首次启动推荐）

```bash
make -C server seed-local
```

该命令会自动执行数据库迁移，并写入演示数据（平台管理员、2 家店铺 `alpha` / `beta`、展会活动、商品与组合套餐，以及各角色测试账号，登录密码统一为 `STALLINK_LOCAL_SEED_PASSWORD`）。

### 4. 启动 Go 后端（默认监听 `:8080`）

```bash
make dev
```

健康检查确认后端已就绪：

```bash
curl http://127.0.0.1:8080/api/health
# 返回：{"ok":true,"service":"stallink"}
```

### 5. 启动 Next.js 前端（默认监听 `:3000`）

新开一个终端窗口：

```bash
cd web
npm install
npm run dev
```

浏览器打开 **http://localhost:3000** 即可访问。前端内置 `/api/[...path]` 动态代理路由，默认将所有 `/api/*` 请求转发至 `http://127.0.0.1:8080`（可通过 `API_ORIGIN` 环境变量修改）。

---

## 页面路由与角色使用说明

| 路由 | 适用角色 | 功能说明 |
| :--- | :--- | :--- |
| `/` | 所有人（C 端） | 集市首页：搜索、按店铺筛选、排序、查看商品详情抽屉与阶梯优惠 |
| `/shop/[slug]` | 所有人（C 端） | 独立店铺主页（如 `/shop/alpha`）：按活动场次浏览在售商品与组合套餐（兼容 `/c/[slug]` 重定向） |
| `/about` | 所有人 | 平台机制与定位说明页 |
| `/onboard` | 所有人 | 创作者开店流程说明页 |
| `/login` | 所有人 | 统一登录与顾客注册入口，登录后按角色自动跳转对应工作台 |
| `/me` | 已登录用户 | 顾客可修改称呼与联系方式；商家/管理员展示账号角色与工作台快捷入口 |
| `/counter` | `shop_admin` / `sales` | **现场收银开单（POS）**：点选单品/套餐、实时最优报价、幂等开单、扫码/现金收款与交付 |
| `/merchant` | `shop_admin` | **商家工作台**：活动管理、商品与多图编辑、组合套餐、订单处理、销售日报与 CSV 导出、收款方式、销售账号、店铺资料与操作日志（兼容 `/admin` 重定向） |
| `/platform` | `platform_admin` | **平台治理后台**：开设/启停店铺、商品与套餐审核、Redis 自动过审开关、平台外观配置 |

### 本地种子演示账号（运行 `seed-local` 后可用）

密码均为你设置的 `STALLINK_LOCAL_SEED_PASSWORD`：

| 角色 | 账号 | 对应入口 |
| :--- | :--- | :--- |
| 平台管理员（`platform_admin`） | `platform-admin` | `/platform` |
| 店铺管理员（`shop_admin`） | `alpha-boss`、`beta-boss` | `/merchant`、`/counter` |
| 现场销售员（`sales`） | `alpha-sales`、`beta-sales` | `/counter` |
| 顾客（`customer`） | `demo-customer`（也可在 `/login` 自行注册） | `/`、`/me` |

---

## 环境变量一览

| 变量名 | 必填 | 说明 |
| :--- | :--- | :--- |
| `STALLINK_NACOS_USERNAME` | 是 | Nacos 登录用户名（本地默认 `nacos`） |
| `STALLINK_NACOS_PASSWORD` | 是 | Nacos 登录密码（本地默认 `nacos`） |
| `STALLINK_DATABASE_SOURCE` | 是 | PostgreSQL DSN，例如 `postgres://postgres:stallink@127.0.0.1:5432/stallink?sslmode=disable` |
| `STALLINK_PLATFORM_ADMIN_PASSWORD` | 是 | 平台管理员口令配置项（至少 8 位） |
| `STALLINK_LOCAL_SEED_PASSWORD` | 仅 `seed-local` | 本地种子账号统一密码（至少 8 位） |
| `API_ORIGIN` | 否（前端） | Next.js 服务端代理目标地址，默认 `http://127.0.0.1:8080` |
| `STALLINK_DRIVE_CREDENTIALS_FILE` | 否（图片上传） | Google Drive OAuth / Service Account 凭据 JSON 路径 |
| `STALLINK_DRIVE_OAUTH_WEB_CLIENT_SECRET` | 否（图片上传） | 使用 Web OAuth 时的 Client Secret |
| `STALLINK_DRIVE_OAUTH_WEB_REFRESH_TOKEN` | 否（图片上传） | 使用 Web OAuth 时的 Refresh Token |

> **说明**：未配置 Google Drive 凭据时，目录、下单、收银、日报与平台治理等全部核心功能均可正常使用；仅图片上传/读取接口会返回 `503`，前端已自动降级为本地占位图与提示。
>
> **配置语法提醒**：`server/configs/` 下的 YAML 中引用环境变量请使用 `$NAME`（不要写成 `${NAME}`，Kratos 会将花括号解析为缺失配置并清空）。

---

## 常用开发与验证命令

```bash
# 后端单元测试
make test

# 前端代码规范、类型检查与生产构建
cd web && npm run lint && npx tsc --noEmit && npm run build

# 重置本地 stallink 数据库（仅允许连接本机回环数据库，会自动先备份到 /private/tmp/）
make -C server reset-local
make -C server seed-local
```

---

## 迁移到其他电脑

1. **代码与配置**：拉取 Git 仓库即可，Nacos 配置源（`server/configs/nacos/stallink.yaml`）和数据库表结构迁移脚本（`server/internal/data/migrations/`）均已在仓库中，无需单独导出 Nacos 或表结构。
2. **如需保留现有业务数据**：
   - 在旧电脑导出 PostgreSQL 数据库：
     ```bash
     docker exec postgres pg_dump -U postgres -d stallink -F c -f /tmp/stallink.dump
     docker cp postgres:/tmp/stallink.dump ./stallink.dump
     ```
   - 在新电脑启动 PostgreSQL 并创建 `stallink` 库后导入：
     ```bash
     docker cp ./stallink.dump <pg容器名>:/tmp/stallink.dump
     docker exec <pg容器名> pg_restore -U postgres -d stallink --clean --if-exists /tmp/stallink.dump
     ```
3. **环境变量与凭据**：在新电脑重新配置上述 `STALLINK_*` 环境变量（以及可选的 Google Drive 凭据文件），执行 `make nacos-publish`、`make dev`、`make web` 即可。

---

## 常见问题

- **连接数据库报密码错误**：请核对 `STALLINK_DATABASE_SOURCE` 中的密码与本机运行中的 Postgres 容器密码一致（`docker-compose.yml` 默认是 `stallink`；若复用本机已有容器，请改为对应密码）。
- **商品或收款码图片无法上传（HTTP 503）**：说明尚未配置 Google Drive 凭据，按需设置 `STALLINK_DRIVE_CREDENTIALS_FILE` 或 `STALLINK_DRIVE_OAUTH_WEB_*` 后重启后端即可。
- **HTTPS 部署 Cookie 设置**：本地 HTTP 开发时 `server/configs/nacos/stallink.yaml` 中 `auth.secure_cookies` 为 `false`；上线 HTTPS 后请改为 `true` 并重新发布 Nacos 配置。
