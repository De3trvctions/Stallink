# Stallink 本地运行手册

用于接手本机已有的 Stallink、启动前后端和恢复图片存储。直接复用本机配置。需要新的 Google 登录或同意时，在 Chrome 打开对应页面，由用户在 Google 确认。

## 1. 确认服务和数据库

1. 用 `lsof -nP -iTCP:8080 -sTCP:LISTEN` 找到 Go 后端，用 `lsof -a -p <PID> -d cwd -Fn` 确认它来自当前工作区的 `server/`。检查前端 `:3000`，其 `API_ORIGIN` 默认为 `http://127.0.0.1:8080`。端口已有其他服务时，先识别归属。
2. 核对已发布 Nacos 配置中的 `data.database.source`。本机它引用 `$STALLINK_DATABASE_SOURCE`，由 Go 进程展开。读取正在运行的进程环境，解析连接串，只输出数据库名。用同一连接配置执行只读的 `SELECT current_database(), current_schema()` 交叉验证。仅看到库名存在无法判断当前连接。
3. 截至 2026-12-10，本机已核对的连接是 `stallink`，schema 为 `public`。同一 PostgreSQL 实例还存在 `stallink_v2`。每次重新启动前以实际连接为准。检查和启动时保留现有数据库及业务数据，初始化演示库和重置数据是独立操作。

## 2. 读取 Nacos 和准备启动环境

1. 从 [本地启动配置](../server/configs/local/stallink.yaml) 读取 Nacos 地址及命名空间。当前默认坐标是 `127.0.0.1:8848`、命名空间 ID `stallink`、分组 `DEFAULT_GROUP`、Data ID `stallink.yaml`。[仓库内的 Nacos YAML](../server/configs/nacos/stallink.yaml) 用于发布，启动时读取的是 Nacos 中已发布的版本。
2. 重启时优先接续同一工作区现有后端的进程环境。首次启动时用已配置的当前 shell 或可信的本地 `.env`。macOS 可以用 `ps eww -p <PID> -o command=` 在脚本内捕获现有后端环境，筛选所需的 `STALLINK_*` 变量，在重启前传给新进程。环境值只在脚本内处理，终端和日志只显示变量是否存在。重点核对 `STALLINK_DATABASE_SOURCE`、`STALLINK_NACOS_USERNAME`、`STALLINK_NACOS_PASSWORD` 和 `STALLINK_PLATFORM_ADMIN_PASSWORD`。
3. 用已配置的 Nacos 账号进行只读回查。本机可用 `POST /nacos/v1/auth/users/login` 登录，再用 `GET /nacos/v1/cs/configs` 查询上述坐标并传入访问令牌。脚本只报告读取结果、字段是否存在及其引用的环境变量名。保留现有发布配置。空的本地环境需要初始化，或明确要更新模板时，用仓库根目录的 `make nacos-publish`，发布后按同一坐标回读检查。Nacos YAML 用 `$NAME` 引用环境变量，Kratos 会尝试把 `${NAME}` 当作配置项引用。
4. 密码、数据库连接串、OAuth 密钥及令牌留在本机私有配置或进程环境。文档、聊天、命令输出和 Git 只记录变量名、文件位置和检查结果。

## 3. 复用 Google Drive 授权

1. 优先使用启动环境现有的 `STALLINK_DRIVE_CREDENTIALS_FILE`。本机授权已保存到 `$HOME/.config/stallink/google-drive.json`，后端启动时将该文件路径传入 `STALLINK_DRIVE_CREDENTIALS_FILE`。这是仓库外的私有 JSON 文件，权限为 `0600`。AI 只需检查文件存在、可读并设置路径，无需把内容复制到 Nacos。
2. 当没有凭据文件时，后端也支持 Web OAuth。仓库模板通过 `storage.drive_oauth_web.client_id` 和 `STALLINK_DRIVE_OAUTH_WEB_CLIENT_SECRET`、`STALLINK_DRIVE_OAUTH_WEB_REFRESH_TOKEN` 绑定同一个 OAuth 客户端。Drive 目标文件夹取自已发布配置的 `storage.drive_root_folder_id`。启动时验证目标文件夹可写，日志出现 `drive_ready=true` 才表示 Drive 已接上。
3. 如果商品图片接口返回 `503 image_storage_failed`，先检查 Go 进程是否加载了凭据和启动日志中的 `drive_ready`，然后用正确的凭据文件重启。Google 刷新授权返回 `invalid_grant` 时，改为用原 OAuth 客户端发起一次新授权。从本机私有 `authorized_user` 文件或已有启动环境取出 Client ID 和 Client Secret，仅在脚本内使用。由 AI 在 Chrome 打开 Google 授权，用户只需登录及同意。
4. 当前 Web OAuth 客户端已注册的回调是 `https://developers.google.com/oauthplayground`。AI 可以用临时本机脚本生成 OAuth 请求，保留随机 `state` 和 PKCE 验证值，设置 `access_type=offline` 和 `prompt=consent`，只监听本次打开的 Chrome 标签页。Google 回跳后由脚本核对 `state`、使用原客户端交换授权码、验证目标文件夹权限，再把新的 `authorized_user` JSON 原子保存到本机私有路径。使用已注册的准确回调地址，交换授权码由本机脚本完成。临时页面仅监听本机回环地址，完成后关闭。上一次运行的临时目录无需保留。

## 4. 启动和验收

在仓库根目录，加载第 2 节核对过的运行环境，然后执行以下命令。已有健康服务可以直接复用。

```sh
if [ -z "${STALLINK_DRIVE_CREDENTIALS_FILE:-}" ] && [ -r "$HOME/.config/stallink/google-drive.json" ]; then
  export STALLINK_DRIVE_CREDENTIALS_FILE="$HOME/.config/stallink/google-drive.json"
fi
make dev
```

用另一个任务运行前端，依赖已装好时在根目录执行 `make web`。

1. 后端 `GET http://127.0.0.1:8080/api/health` 返回 HTTP 200，前端 `http://127.0.0.1:3000/` 可打开。重启后再次确认数据库名和工作区。
2. 图片功能的验收包括 `drive_ready=true` 与至少一张已公开商品图经前端 `/api/files/goods/<imageID>` 返回 HTTP 200 和图片类型。验证上传时走真实商品接口，使用隔离测试数据，并清理本次产生的测试图片。数据库中的 `good_images.path` 应为 `drive:<文件ID>`。
3. 最后汇报实际数据库、前后端地址、是否重启及 Drive 的验证结果。缺少新授权时，说明需要用户在已打开的 Chrome 页面确认的具体一步。
