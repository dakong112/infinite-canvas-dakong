---
title: 数据库说明
description: 当前后端主要数据表与字段说明
---

# 数据库说明

本文档只记录后端当前已经使用的主要数据表。

## 数据库

后端使用 GORM 管理数据库连接和表结构迁移。

模型中的短字符串字段通过 `gorm:"size:N"` 明确最大长度，在 MySQL、PostgreSQL 中使用对应的 `varchar`；SQLite 仍使用 `text`。正文、JSON、URL 等长内容继续使用文本类型。

支持的存储驱动：

- `sqlite`
- `mysql`
- `postgresql`

当前启动时执行 `AutoMigrate`，自动维护以下表：

- `users`
- `credit_logs`
- `prompts`
- `agent_skills`
- `agent_skill_files`
- `assets`
- `settings`
- `video_tasks`
- `video_generation_logs`
- `image_generation_logs`
- `canvas_image_tasks`
- `canvas_audio_tasks`
- `comfy_bridges`
- `comfy_bridge_requests`
- `canvas_projects`
- `user_configs`
- `storage_objects`
- `storage_object_refs`

后续新增表时再同步补充本文档，未实际使用的规划表不提前写入。

### users

系统用户表。用户基础信息、角色、算力点余额和第三方登录标识放在该表中。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键 |
| `username` | string | 用户名，最长 64 个字符，唯一索引 |
| `password` | string | 密码哈希 |
| `email` | string | 邮箱 |
| `display_name` | string | 昵称 |
| `avatar_url` | string | 头像地址 |
| `role` | string | 角色：`user`、`admin` |
| `credits` | decimal(20,2) | 算力点余额 |
| `aff_code` | string(32) | 本地账号邀请码，唯一索引 |
| `aff_count` | number | 邀请计数 |
| `inviter_id` | string | 邀请用户 ID |
| `github_id` | string | GitHub 用户 ID |
| `linux_do_id` | string | Linux.do 用户 ID |
| `wechat_id` | string | 微信用户 ID |
| `newapi_id` | string | 关联的 new-api 用户 ID（统一账号），普通索引 |
| `newapi_api_key` | string | 该用户在 new-api 的应用专属 API Key；AES-256-GCM 加密存储，前缀 `enc:v1:`，密钥来自 `DATA_ENCRYPTION_KEY` |
| `newapi_access_token` | string | 该用户在 new-api 的应用专属访问令牌（读余额、会员、充值）；加密方式同上 |
| `newapi_token_expires_at` | number | 访问令牌过期时间（Unix 秒） |
| `permissions` | text(JSON) | new-api 授予本应用的权限码（`canvas.*`，见 `docs/backend/api-response.md`「后台权限码」）；SSO 登录时写入，后台请求与 `/api/auth/me` 发现超过 60 秒即经 `POST /api/sso/permissions` 刷新 |
| `permissions_at` | number | 权限码获取时间（Unix 秒）；刷新失败时旧权限码最多沿用 10 分钟，之后不再放行 |
| `current_team_id` | number | 当前空间：0 为个人空间，否则为 new-api 团队 ID；非空默认 0。每次请求按 new-api 团队列表（缓存 60 秒）校验成员身份，已不在团队时重置为 0 |
| `status` | string | 用户状态：`active`、`ban` |
| `last_login_at` | string | 最近登录时间 |
| `extra` | json | 扩展信息，第三方资料按平台命名空间保存，如 `linuxDo` |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |

### user_configs

用户级配置和同步数据表。每个用户一行，模型配置、用户存储配置及其他同步数据继续保存在原有 text 字段中。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `user_id` | string | 用户 ID，主键 |
| `model_config` | 大文本 | 模型与偏好配置 JSON，个人工作流的 `workflowChannels` 完整条目也暂存在这里；S3/R2 和 WebDAV 的自动同步开关分别为 `syncStorageConfig`、`syncWebDAVStorageConfig` |
| `storage_provider` | text | 用户存储配置 JSON，内部结构为 `{ "s3": {...}, "webdav": {...} }`，两类配置可保留但不能同时启用 |
| `image_history` | text | 用户图片历史同步数据 |
| `asset_data` | text | 用户素材同步数据 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |

`storage_provider.s3` 保存 Endpoint、Region、Bucket、Access Key、Secret、公开域名和路径前缀；`storage_provider.webdav` 保存 WebDAV 地址、远程目录、用户名和密码/应用密码。自动同步开关不重复写入 Provider；后端下载和删除旧媒体时仍会读取已保存但已停用的 Provider。

### storage_objects

S3/R2、WebDAV 与本地磁盘（LOCAL_STORAGE_DIR）共用的媒体文件索引表，不保存画布、素材列表或生成记录。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 文件 ID，前端存储 key 使用 `server:<id>` |
| `provider_id` | string | 创建文件时使用的 S3/R2 或 WebDAV Provider ID；本地磁盘固定为 local |
| `bucket` | string | S3/R2 Bucket；WebDAV 为空 |
| `object_key` | string | Provider 内相对对象路径 |
| `public_url` | string | S3/R2 可选公开地址；WebDAV 为空并通过 `/api/files/:id/content` 读取 |
| `mime_type` | string | 媒体 MIME 类型 |
| `bytes` | number | 文件字节数 |
| `width` | number | 预留字段，当前上传链路未写入，默认 `0` |
| `height` | number | 预留字段，当前上传链路未写入，默认 `0` |
| `sha256` | string | 文件内容摘要 |
| `direct` | boolean | 是否由登录用户的浏览器直接上传至 WebDAV |
| `public` | boolean | 公开文件（模板封面/示例、工具示例图、公共示例素材引用），`/api/files/:id/content` 无需签名；默认 `false` |
| `created_by` | string | 创建用户 ID |
| `space_id` | string(32) | 上传时所在团队空间，个人空间为空；当前团队成员可读取和删除团队文件 |
| `created_at` | string | 创建时间 |
| `deleted_at` | string | 首次领取删除任务的时间，非空时禁止重新引用 |
| `storage_target` | string | 个人配置按账号、管理员配置按配置 ID 区分，同时核对存储类型、地址、桶及 WebDAV 用户名。标识不含密钥或显示名称。旧文件按原配置 ID 和桶名匹配 |
| `gc_at` | bigint | NULL 沿用原删除逻辑，-3 标记已删除的公开链接以拒绝迟到保存，-2 表示执行中，-1 表示后台托管，0 表示待删，正数为下次可领取的 Unix 毫秒时间。待同步引用只暂缓一次，60 秒后按实际引用判断 |
| `attempts` | int | 已失败次数，依次等待 5 秒、1 分钟、5 分钟，后续每次等待 5 分钟；最多尝试 5 次 |

公开的模板、示例和课程素材不进入工作台的自动回收流程，仍由对应业务管理生命周期。

### storage_object_refs

`(object_id, source)` 为联合主键。业务引用与撤销记录分开保存。会话断开 60 秒后释放撤销引用，重连取消释放。

`canvas:<所属空间>:<画布ID>` 跟随个人或团队画布内容；`assets:<所属空间>` 跟随素材列表；`batch:<批次ID>` 持有电商 / 视频批次上下文引用；`generation:<任务ID>` 持有任务输入和作品输出，作品删除或到期清理时在同一事务中释放。个人撤销会话仍按实际编辑者标识，团队文件回收按 `space_id` 判断归属。

### prompts

提示词表。用于保存公开提示词、内置 GitHub 系统提示词、分类和预览内容。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键 |
| `title` | string | 标题 |
| `cover_url` | string | 封面图 |
| `prompt` | string | 提示词内容 |
| `tags` | json | 标签列表 |
| `category` | string | 分类标识 |
| `preview` | text | Markdown 展示内容，可包含文本、图片、视频链接等 |
| `video_url` | string | 视频提示词的预览视频地址（保存时对应存储文件设为公开） |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |

`github_url` 与 `media` 仅用于接口返回，不写入数据库；`media` 由分类决定（视频提示词分类为 `video`），列表接口支持 `media=image|video` 筛选。

### agent_skills

画布 Agent 可选择 Skill 表。系统预设与登录用户上传的 Skill 使用同一张表，通过来源和所有者隔离；未登录用户的 Skill 只保存在浏览器 `localforage`，不写入该表。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键 |
| `owner_user_id` | string | 用户 Skill 的所有者 ID；系统预设为空 |
| `source` | string | 来源：`system`、`user` |
| `name` | string | Skill 名称 |
| `description` | string | Skill 简介 |
| `cover_url` | text | Skill 封面图片地址 |
| `cover_storage_key` | string | 现有图片存储系统中的对象标识；直接填写图片链接时为空 |
| `content` | text | 完整 Markdown 或文本内容，最多 20000 字 |
| `enabled` | boolean | 是否启用；停用的系统预设不向画布返回 |
| `sort` | number | 系统预设排序值 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |

用户接口只能读写和删除当前账号自己的 `source=user` 记录；管理员 Skill 页面只维护 `source=system` 记录。Skill 编辑后直接使用最新内容，不保存历史版本。

### agent_skill_files

系统预设 Skill 的附属目录和文本文件表。根 `SKILL.md` 不在本表重复保存，仍以 `agent_skills.content` 为唯一内容来源。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `skill_id` | string | 所属系统 Skill ID，与 `path` 组成联合主键 |
| `path` | string | Skill 包内安全相对路径 |
| `kind` | string | `folder` 或 `file` |
| `content` | text | 文件正文；文件夹为空，每个文件最多 20000 字 |
| `sort` | number | 同一目录内的显示顺序 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |

后台保存系统 Skill 时会在同一数据库事务中替换该 Skill 的附属目录记录；普通用户 Skill 仍然只允许单文件内容，不写入本表。Agent 只在当前激活的系统 Skill 明确引用附属文件时按路径读取，不会把整个目录每轮注入模型上下文。

### assets

素材表。当前用于后台素材库。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键 |
| `title` | string | 标题 |
| `type` | string | 素材类型：`text`、`image`、`video` 等 |
| `cover_url` | string | 封面图 |
| `tags` | json | 标签列表 |
| `category` | string | 分类标识 |
| `description` | string | 描述 |
| `content` | text | 文本或 Markdown 内容 |
| `url` | string | 图片、视频等媒体地址 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |

### video_tasks

视频生成任务表。后端创建视频任务后写入该表，后台轮询器每 5 秒统一查询未完成任务并更新进度、完成地址或失败详情；前端刷新、切换页面或关闭浏览器不会影响后端继续轮询。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键，本地任务 ID，优先使用上游 task ID |
| `user_id` | string | 用户 ID |
| `user_display_name` | string | 用户显示名 |
| `model` | string | 模型名称 |
| `channel_id` | string | 模型渠道 ID |
| `channel_name` | string | 模型渠道名称 |
| `source` | string | 任务来源：`video-workbench`、`canvas`、`workflow` |
| `source_id` | string | 来源内 ID，画布任务记录画布节点 ID，视频创作台为空 |
| `upstream_task_id` | string | 上游任务 ID |
| `workflow_ref` | text | 仅新工作流任务使用的渠道/条目精确引用；旧视频任务为空 |
| `upstream_video_id` | string | 上游视频 ID，例如 Agnes 的 `video_...` |
| `status` | string | 状态：`queued`、`processing`、`completed`、`failed` |
| `progress` | number | 生成进度，0-100 |
| `seconds` | string | 视频秒数 |
| `size` | string | 视频尺寸 |
| `video_url` | text | 完成后的视频临时 URL |
| `error` | text | 失败摘要 |
| `error_detail` | text | 失败详情或最近一次轮询错误详情 |
| `request_body` | text | 创建任务时的请求摘要 |
| `parameter_translation_snapshot` | text | 自定义转译视频的规则原文、变量、任务 ID 和已完成结果快照；不保存渠道密钥，不通过 JSON 响应返回 |
| `response_body` | text | 创建任务时的响应摘要 |
| `last_response` | text | 最近一次状态响应摘要 |
| `credits` | decimal(20,2) | 创建任务时预扣算力点 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |
| `started_at` | string | 上游开始时间 |
| `completed_at` | string | 完成时间 |
| `last_polled_at` | string | 最近轮询时间 |

后台轮询器按 `status + created_at` 查询未完成任务；旧数据库中如果残留废弃列，不再参与代码查询。

### video_generation_logs

视频创作台成果历史表。该表保存用户视频生成成果卡片的完整 JSON，并用独立字段做多设备去重、软删除和查询；它不是运行态轮询表，运行态仍由 `video_tasks` 负责。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键，对应前端生成记录 ID |
| `user_id` | string | 用户 ID，多用户数据隔离 |
| `task_id` | string | 后端或上游视频任务 ID |
| `video_id` | string | 上游视频 ID 或生成结果 ID |
| `status` | string | 记录状态：`生成中`、`成功`、`失败` |
| `payload_json` | text | 完整成果卡片 JSON。删除记录会清空该字段 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |
| `deleted_at` | string | 软删除时间，空字符串表示未删除 |

删除成果记录时只软删除当前用户对应记录，并清空该行 `payload_json`；软删除记录保留 7 天用于阻止旧浏览器缓存把已删除记录恢复回来。

### image_generation_logs

生图工作台成果历史表。当前先提供后端表和接口，前端生图工作台后续再接入；字段设计和软删除策略与 `video_generation_logs` 一致。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键，对应前端生成记录 ID |
| `user_id` | string | 用户 ID，多用户数据隔离 |
| `task_id` | string | 图片任务 ID，可为空 |
| `image_id` | string | 图片结果 ID、存储 key 或 URL |
| `status` | string | 记录状态 |
| `payload_json` | text | 完整成果卡片 JSON。删除记录会清空该字段 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |
| `deleted_at` | string | 软删除时间，空字符串表示未删除 |

### canvas_image_tasks

画布图片生成任务表。只用于画布节点生成恢复，不影响生图工作台原接口。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键，本地任务 ID |
| `user_id` | string | 用户 ID |
| `source` | string | 固定为 `canvas` |
| `source_id` | string | 画布来源 ID |
| `node_id` | string | 画布节点 ID |
| `model` | string | 模型名称 |
| `channel_id` | string | 模型渠道 ID |
| `workflow_ref` | text | 仅新工作流任务使用的渠道/条目精确引用；旧图片任务为空 |
| `status` | string | 状态：`queued`、`processing`、`completed`、`failed` |
| `progress` | number | 生成进度 |
| `prompt` | text | 提示词 |
| `generation_type` | string | `generation` 或 `edit` |
| `image_url` | text | 完成后图片 URL或第一张图片 URL |
| `image_urls` | JSON | 完成后全部图片 URL，第一项与 `image_url` 一致 |
| `storage_key` | string | 存储对象 key |
| `error` | text | 失败摘要 |
| `error_detail` | text | 失败详情 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |
| `started_at` | string | 开始时间 |
| `completed_at` | string | 完成时间 |

索引：`idx_canvas_image_tasks_user_source_node (user_id, source, source_id, node_id)`

### canvas_audio_tasks

画布音频生成任务表。只用于画布节点生成恢复，不影响原 `/audio/speech` 接口。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键，本地任务 ID |
| `user_id` | string | 用户 ID |
| `source` | string | 固定为 `canvas` |
| `source_id` | string | 画布来源 ID |
| `node_id` | string | 画布节点 ID |
| `model` | string | 模型名称 |
| `channel_id` | string | 模型渠道 ID |
| `workflow_ref` | text | 仅新工作流任务使用的渠道/条目精确引用；旧音频任务为空 |
| `status` | string | 状态：`queued`、`processing`、`completed`、`failed` |
| `progress` | number | 生成进度 |
| `prompt` | text | 提示词 |
| `audio_url` | text | 完成后音频 URL |
| `storage_key` | string | 存储对象 key |
| `error` | text | 失败摘要 |
| `error_detail` | text | 失败详情 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |
| `started_at` | string | 开始时间 |
| `completed_at` | string | 完成时间 |

索引：`idx_canvas_audio_tasks_user_source_node (user_id, source, source_id, node_id)`

### comfy_bridges

ComfyUI Bridge 设备表。每台可访问一处 ComfyUI 的独立程序注册一条设备；工作流配置仍保存在系统设置或用户模型配置 JSON 中，不在此表重复保存。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | Bridge ID，主键 |
| `owner_scope` | string | `system` 或 `personal` |
| `owner_id` | string | 系统设备为 `system`，个人设备为用户 ID |
| `name` | string | 设备显示名称 |
| `token_hash` | string | 专用 Token 的 SHA-256 摘要，唯一索引；不保存明文 Token |
| `enabled` | boolean | Token 有效标记；删除设备时整行移除 |
| `last_seen_at` | datetime | 最近一次心跳时间，用于判断在线状态 |
| `capabilities_json` | 大文本 | ComfyUI 地址、工作流目录及发现的工作流 ID/标题清单 |
| `created_at` | datetime | 创建时间 |
| `updated_at` | datetime | 更新时间 |

索引：`idx_comfy_bridges_owner (owner_scope, owner_id)`。

### comfy_bridge_requests

Bridge 持久化请求队列表。普通执行请求由服务端按设备分配，Bridge 通过短租约领取和续租；ComfyUI 媒体只回传本机结果地址等小型元数据，服务端结算关联业务任务，删除设备或超过一小时硬截止的未完成请求标记失败，Bridge 确认不再需要重传后进入十分钟清理等待期。`inspect_workflow` 检查请求的硬截止为三十秒，调用方读取结果后立即删除；服务异常中断遗留的已完成检查请求由现有后台循环在三十秒后清理。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 请求 ID，主键 |
| `bridge_id` | string | 目标 Bridge ID |
| `owner_scope` | string | `system` 或 `personal` |
| `owner_id` | string | 系统或用户归属 ID |
| `task_id` | string | 对应图片、视频或音频任务 ID；检查请求为空 |
| `kind` | string | 输出用途：`image`、`video`、`audio`，或按需读取工作流的 `inspect_workflow` |
| `status` | string | `pending`、`claimed`、`succeeded`、`failed` |
| `payload_json` | 大文本 | 执行请求的工作流、字段覆盖及媒体输入，或检查请求的工作流 ID/JSON |
| `result_json` | 大文本 | Bridge 回传的本机结果地址、文件名、MIME 等小型媒体元数据，或按需检查得到的工作流 JSON、字段和拓扑 |
| `error` | text | 失败原因 |
| `claimed_at` | datetime | 领取或重新领取时间 |
| `lease_token` | string | 当前领取者的租约令牌；续租、检查点和结果回传必须匹配 |
| `lease_expires_at` | datetime | 短租约到期时间；到期的 `claimed` 请求可以重新领取 |
| `checkpoint_json` | text | Bridge 已持久化的执行检查点，包括提交中状态与 ComfyUI `prompt_id`；提交状态不明确时按失败退款处理，不重复提交 |
| `completed_at` | datetime | 完成或失败时间 |
| `cleanup_ready_at` | datetime | 普通执行请求在业务任务完成结算且 Bridge 已确认结果后写入，超过十分钟由后台循环物理删除；检查请求完成时写入，正常由调用方立即删除，服务异常中断遗留记录在三十秒后由后台循环清理 |
| `expires_at` | datetime | 普通执行请求为一小时硬截止，`inspect_workflow` 为三十秒硬截止，均不因续租延长 |
| `created_at` | datetime | 创建时间 |
| `updated_at` | datetime | 更新时间 |

索引：`idx_comfy_bridge_queue (bridge_id, status)`、`task_id`、`lease_expires_at`、`cleanup_ready_at`、`expires_at`。

### generation_batches

生成任务批次表。一次提交的若干任务归为一个批次，用于整批查询和作品分组。

商品套图（`source=ecommerce-set`）的识图、规划、改写卖点都是该批次下 `kind=vision` 的任务，读取套图时把已结束的任务结果写回 `context_json`，规划缺页最多再请求 3 轮。电商任务在 SSO 关联用户下走账号分组渠道 `newapi@`；通用任务重试会拒绝电商 AI 辅助（vision）任务，需从套图页重新触发。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 批次 ID（`genbatch-` 前缀），主键 |
| `user_id` | string | 所属用户 |
| `space_id` | string(32) | 所属空间：空字符串为个人空间，`team:<团队ID>` 为团队空间；非空默认 `''`，普通索引 |
| `source` | string | 来源：`image`（图片工作台/通用接口）、`ecommerce-set`（商品套图）、`ecommerce-tool`（电商工具）、`template`（模板应用）、`template-example`（管理员模板示例生成，不收模板费，可用任一管理员上传的文件作输入）、`product-video`（带货视频） |
| `title` | string | 批次标题，默认取第一个任务的提示词 |
| `context_json` | 大文本 | 商品套图 / 详情图的流程状态：表单、槽位（SKU 最多 5 个；每个槽位的当前任务 `previewJobId`/`finalJobId` 与全部版本 `previewJobIds`/`finalJobIds`）、识图结果、各槽位方案、待处理的 AI 任务；其他来源为空 |
| `version` | number | 乐观锁版本号，非空默认 0；每次写入 `context_json` 加 1，并发请求以版本号判定，避免重复入队 |
| `created_at` | datetime | 创建时间（UTC） |

索引：`user_id`、`space_id`。团队空间查询 `space_id = 'team:<ID>'`（成员共享），个人空间查询 `user_id = ? AND space_id = ''`。

### generation_jobs

数据库生成任务队列与服务端作品库。worker 以短租约领取任务（事务内 `SELECT … FOR UPDATE` + 带状态条件的更新，三库通用，不依赖 `SKIP LOCKED`），每 30 秒续租；租约过期的任务被重新排队，次数用尽则失败。网络错误、408、429、5xx 按 15s/30s/60s… 退避重试，其余错误直接失败。图片结果写入存储后只记录文件 ID 与地址；请求体不保存图片，输入图片以存储文件 ID 记录。到期作品每小时清理（删除存储文件并软删除记录）。

视频任务（`kind=video`）走 `POST /videos` 同一条代理路径提交（渠道选择、协议归一化、本地积分扣还），提交成功即释放租约进入 `polling`，不占并发名额；worker 领取到期的轮询（把 `next_run_at` 推后 10 分钟作轮询租约，进程中途退出只会延后），用视频任务轮询器查询上游，完成后把视频下载转存（≤200MB）。提交后只会重试查询、绝不重新提交：对应 `video_tasks` 行 ID 固定为 `client_video_task_<任务ID>`、来源 `generation`（不进视频工作台列表、全局轮询器跳过），提交后进程退出再次执行时找到该行直接转入轮询。轮询间隔随已等待时间递增（前 2 分钟 5 秒、15 分钟内 15 秒、6 小时内 1 分钟）；超过 6 小时置 `slow` 并每 10 分钟查询一次，`poll_deadline`（提交后 24 小时）到期仍未完成记失败。`audio` 调 `/audio/speech` 并转存音频；`compose` 不调上游，用本机 ffmpeg 合成成片（未安装时失败为"服务器未安装 ffmpeg"）。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 任务 ID（`genjob-` 前缀），主键 |
| `user_id` | string | 所属用户（提交者） |
| `space_id` | string(32) | 所属空间：空字符串为个人空间，`team:<团队ID>` 为团队空间；非空默认 `''`，普通索引 |
| `batch_id` | string | 所属批次 |
| `source` | string | 同批次来源，作品页按此分类 |
| `kind` | string | `image`、`vision`、`text`、`video`、`audio`、`compose`；作品列表只显示 `image`（带货视频关键帧除外）和 `compose`（成片，作品类型 `video`） |
| `endpoint` | string | 上游接口，如 `/images/edits`、`/responses` |
| `model` | string | 模型名 |
| `channel_id` | string | 创建时选定的渠道 ID，执行时按此渠道发起（SSO 模式下绑定用户 Key）；团队空间提交的平台分组渠道统一记为 `newapi@team:<ID>`，执行时用成员的团队 Key 计费 |
| `request_json` | 大文本 | 不含图片的请求参数；JSON 接口里 `"input-file:<文件ID>"` 在执行时替换为图片 data URL |
| `input_file_ids` | JSON | 输入图片的存储文件 ID，创建时校验归属 |
| `status` | string | `queued`、`running`、`polling`（视频已提交、等待上游）、`succeeded`、`failed`、`cancelled` |
| `member` | boolean | 提交时是否会员，决定并发上限 |
| `attempts` / `max_attempts` | number | 已尝试次数 / 上限（默认 3） |
| `lease_token` / `lease_expires_at` | string / datetime | 当前领取者的租约 |
| `next_run_at` | datetime | 最早可执行时间（重试退避）；`polling` 任务为下次查询时间 |
| `upstream_task_id` | string(128) | 视频任务提交后对应的 `video_tasks.id` |
| `poll_deadline` | datetime | 视频任务轮询截止时间（提交后 24 小时），到期记失败 |
| `slow` | boolean | 视频提交超过 6 小时仍在轮询，前端提示“生成较慢，完成后会自动更新” |
| `error` | text | 最近一次失败原因 |
| `output_file_id` / `output_url` | string | 图片结果的存储文件 ID 与读取地址；被模板封面或示例引用（`/api/files/<id>/content`）的任务在保存模板时把 `expires_at` 延后 100 年，不被作品清理删除 |
| `output_text` | 大文本 | 识图/文本任务的模型文本输出；要求字幕的合成任务为 `{"subtitleFileId","subtitleUrl","subtitlesBurned"}` |
| `prompt` | 大文本 | 展示用提示词 |
| `slot_kind` / `stage` | string | 电商套图的槽位类型与阶段（`preview`/`final`） |
| `template_id` | string(64) | 模板任务所属模板（`image_templates.id`），作品库可按模板筛选 |
| `fee_status` | string(16) | 模板费状态：`pending` 待收、`charged` 已收、`failed` 收费失败（new-api 返回 400 立即放弃，其余错误按重试计划用尽后放弃，任务仍算成功）、`waived` 免收（含任务失败/取消；用户重试任务时恢复为 `pending`）；非模板任务为空 |
| `fee_quota` | int64 | 每张模板费折算的 new-api 额度（`fee_credits / creditsPerUnit × quota_per_unit`，向上取整，至少 1；超过 10 × quota_per_unit（new-api 单次上限）时拒绝提交） |
| `fee_attempts` | number | 已尝试收取模板费的次数 |
| `fee_next_at` | datetime | 下次收取模板费的时间；空表示立即可收。失败后依次延后 1m、5m、30m、2h、6h、12h |
| `fee_error` | string(500) | 最近一次收取模板费的失败原因 |
| `width` / `height` | number | 结果图片尺寸 |
| `created_at` / `finished_at` | datetime | 创建 / 结束时间（UTC） |
| `expires_at` | datetime | 作品到期时间 = 创建时间 + 保存天数（按提交时会员状态） |
| `deleted_at` | datetime | 软删除时间；用户删除或到期清理后写入 |
| `candidates` | JSON | 功能模型任务的备选模型 `[{model, channelId}]`（按顺序，不含 `model`）：当前模型因模型不存在 / 不在分组 / 无可用渠道、不支持图片输入、上游 5xx、超时（图片与视频不含可能已计费的超时）、429（重试用尽后；视频提交立即）失败时，同一次执行内换下一个；余额 / 额度不足与内容审核拒绝不换；视频提交成功后绝不重新提交。用户不可见 |
| `used_model` | string(128) | 实际执行的模型（含失败的最后一次），只在后台视图（模板示例记录）显示 |

索引：`idx_generation_jobs_claim (status, next_run_at)`、`idx_generation_jobs_user_created (user_id, created_at)`、`space_id`、`batch_id`、`expires_at`、`template_id`、`fee_status`。作品、任务查询与删除按空间划分，团队成员可查看、取消、重试、删除团队空间的任务。

模板费在任务成功后由 worker 后台结算：调用 new-api `POST /api/sso/consume`，幂等键为任务 ID；失败任务不收模板费。

### image_templates

模板库。`kind=image` 为图片应用：管理员维护系统提示词与输入组，用户上传图片并补充提示词后按模板生成；`kind=video` 为视频模板：只保存 `video_defaults`，"使用"时预填带货视频向导，不能按图片模板生成。公开接口只返回已发布模板且不返回 `prompt`，`GET /api/templates?kind=video` 返回视频模板（不传 `kind` 时只返回图片模板）。启动时表为空则写入 12 个 `draft` 图片模板，没有视频模板时写入 8 个 `draft` 视频模板。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string(64) | 模板 ID（`imgtpl-` 前缀），主键 |
| `slug` | string(64) | 唯一标识，`[a-z0-9-]{2,64}` |
| `title` / `description` | string(100) / string(300) | 标题 / 一句话说明 |
| `kind` | string(16) | `image`（默认）/ `video` |
| `category` | string(16) | 图片：`ecommerce` 电商专区、`creative` 创意应用；视频：`video-unboxing` 带货开箱、`video-local` 同城到店、`video-service` 上门服务、`video-promo` 节日促销 |
| `cover_url` | string(2048) | 封面地址，可空 |
| `inputs` | JSON | `[{key,label,max,required}]`，最多 4 组、每组 1–4 张、合计 ≤ 6 张 |
| `prompt` | text | 系统提示词；`@图片N` 按上传顺序引用输入图片，`{{prompt}}` 插入用户提示词 |
| `prompt_required` / `prompt_placeholder` | boolean / string(300) | 是否必填用户提示词 / 输入框占位 |
| `ratios` / `resolutions` | JSON | 允许的比例（1:1、2:3、3:2、3:4、4:3、4:5、9:16、16:9）与分辨率（1K/2K/4K） |
| `model` | string(128) | 生图模型，空则按功能模型「生图」列表依次尝试 |
| `fee_credits` | decimal | 每张模板费（积分），0 为免费 |
| `member_free` | boolean | 会员免模板费 |
| `examples` | JSON | `[{inputs:[url], output, prompt}]`；视频模板为示例视频 `[{video, poster, duration}]`（保存时公开） |
| `credit` | string(300) | 示例来源署名，模板应用页显示为「示例来源：…」 |
| `video_defaults` | JSON | 仅视频模板：`{duration, ratio, style, name, intro, sellingPoints, shots:[{seconds,scene,camera,voiceover,subtitle}]}`；时长 15/30/45/60，比例 9:16/16:9/1:1，风格不含 `custom`，分镜 ≤20 个、每镜 2–15 秒、总时长不超过 `duration`。视频模板的提示词、输入组、比例、分辨率与模板费保存时清空，示例只保留示例视频 |
| `status` | string(16) | `draft` / `published` |
| `sort` / `created_at` / `updated_at` | number / datetime | 排序 / 创建 / 更新时间 |

索引：`slug` 唯一、`kind`、`category`、`status`。

### academy_courses

学院课程。`kind=camp` 训练营、`course` 课程。公开接口 `GET /api/academy/courses?category=` 只返回已发布课程（不含 `body` 与 `lessons`），附派生状态 `state`：`open` 报名中 / `full` 已满（`capacity>0` 且 `enrolled_count>=capacity`）/ `ended` 已结束（过了 `ends_at` 或 `enroll_ends_at`）。`GET /api/academy/courses/:slug` 返回详情，课时视频地址只对已报名用户或免费课程（`fee_credits=0` 且非会员专属）返回（`locked=false`），上传的视频文件为报名用户单独签名。启动时表为空则写入 4 个 `draft` 示例课程。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | uint | 自增主键（报名扣费幂等键 `ac:<id>:<user_id>` 需不超过 64 字符） |
| `slug` | string(64) | 唯一标识，`[a-z0-9-]{2,64}` |
| `kind` | string(16) | `camp` / `course` |
| `category` | string(32) | 分类（1-16 字），列表页按它出分类标签 |
| `title` / `summary` | string(100) / string(300) | 标题 / 卡片简介 |
| `cover_url` | string(2048) | 封面，保存时标记为公开文件 |
| `body` | text | 详情 Markdown，≤ 20000 字 |
| `lessons` | JSON | `[{title, videoUrl}]`，≤ 100 节；视频为 http(s) 链接或 `/api/files/…` |
| `starts_at` / `ends_at` / `enroll_ends_at` | datetime | 开始 / 结束 / 报名截止，可空 |
| `capacity` / `enrolled_count` | number | 名额（0 不限）/ 已占名额；`enrolled_count` 只由报名的原子占座与释放修改，后台保存不覆盖 |
| `member_only` | boolean | 会员专属（报名时实时向 new-api 校验会员） |
| `fee_credits` / `member_free` | decimal / boolean | 报名费（积分，0 免费）/ 会员免费 |
| `status` | string(16) | `draft` / `published` |
| `sort` / `created_at` / `updated_at` | number / datetime | 排序 / 创建 / 更新时间 |

索引：`slug` 唯一、`category`、`status`。有报名记录的课程不能删除。

### academy_enrollments

学院报名记录，属于个人（不分团队空间）。报名流程：已报名直接返回原记录 → 已结束拒绝 → 会员专属实时校验会员 → `UPDATE academy_courses SET enrolled_count=enrolled_count+1 WHERE id=? AND (capacity=0 OR enrolled_count<capacity)` 原子占座 → 有费用时调用 new-api `/api/sso/consume`（幂等键 `ac:<课程ID>:<用户ID>`，扣个人钱包）→ 扣费失败释放名额（402 提示积分不足）→ 写报名记录（唯一冲突同样释放名额并返回已有记录）。重试不会重复扣费。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | uint | 自增主键 |
| `course_id` | uint | 课程 ID |
| `user_id` | string(64) | 用户 ID |
| `fee_quota` | number | 扣除的 new-api 额度，免费为 0 |
| `fee_status` | string(16) | `free` / `charged` |
| `created_at` | datetime | 报名时间 |

唯一索引 `idx_academy_enrollments_course_user (course_id, user_id)`，`user_id` 单独索引。

### newapi_group_keys

统一账号（new-api SSO）用户在非账户分组上调用模型时使用的 new-api 密钥，首次使用某分组时由后端调用 new-api `POST /api/sso/key` 获取（new-api 侧名称为 `sso:<client_id>@<分组>`）。账户本身分组仍使用 `users.newapi_api_key`。`group_name` 为 `team:<团队ID>` 的行是该用户在团队钱包账户下的成员 Key（`POST /api/sso/team-key` 获取），团队空间的生成都用它计费，成员上限由 new-api 控制。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | uint | 主键 |
| `user_id` | string(64) | 关联用户 ID |
| `group_name` | string(64) | new-api 分组名 |
| `api_key` | string | new-api 密钥，`serializer:secret` 加密存储（`enc:v1:` 前缀） |
| `created_at` | string | 获取时间 |

唯一索引 `idx_newapi_group_keys_user_group (user_id, group_name)`。new-api 返回 401（密钥在 new-api 被删除）时删除该行并重新获取一次。

### canvas_projects

画布项目表。一条画布项目对应一行，完整项目 JSON 保存在 `project_data`，包含节点、连线、聊天会话、画布设置和视口；不拆节点表。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `user_id` | string | 所属用户（团队项目为创建者），与 `id` 组成主键 |
| `id` | string | 画布项目 ID |
| `space_id` | string(32) | 所属空间：空字符串为个人空间，`team:<团队ID>` 为团队空间；非空默认 `''`，普通索引 |
| `project_data` | text | 完整 `CanvasProject` JSON |
| `created_at` | string | 项目创建时间 |
| `updated_at` | string | 项目更新时间 |
| `deleted_at` | string | 软删除时间，空字符串表示未删除；超过 7 天由启动时和每天定时任务物理清理 |

索引：`idx_canvas_projects_user_deleted_updated (user_id, deleted_at, updated_at)`、`idx_canvas_projects_deleted_at (deleted_at)`、`space_id`。团队空间的项目所有成员可读写、删除；个人空间删除不会影响其他空间同 ID 的项目。


### settings

系统配置表。`public` 放前端可读取的公开配置，`private` 放仅后端和管理员可读取的私有配置；`agent-skills-initialized` 是默认 Skill 首次初始化标记，避免管理员删除后被启动流程重新创建。配置值都用 JSON。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `key` | string | 主键：`public`、`private`、`agent-skills-initialized`、`prompt-sources` |
| `value` | json | 配置内容 |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 更新时间 |

`public.value` 常放前端展示和可公开读取的配置，例如模型列表、登录开关等。  
`private.value` 常放渠道密钥、登录密钥、后台内部开关等。
`private.value.storage.autoSyncAllAssets` 为“全部素材云端同步”开关，默认 `false`，控制前端新增媒体和生成结果的自动转存；使用现有配置 JSON 保存，不增加数据表。

当前系统设置接口会按后端结构体序列化和反序列化已知字段；数据库 JSON 中额外存在的旧字段会被忽略。

`public.value` 当前字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `modelChannel` | object | 模型渠道公开配置组 |
| `auth` | object | 公开登录配置 |

`modelChannel` 当前字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `availableModels` | string[] | 系统可用模型列表 |
| `availableWorkflows` | string[] | 对用户开放的系统工作流标识列表；空列表表示开放全部已启用工作流，非空时只开放勾选项 |
| `modelCosts` | object[] | 模型算力点配置 |
| `defaultModel` | string | 默认模型 |
| `defaultImageModel` | string | 默认图片模型 |
| `defaultVideoModel` | string | 默认视频模型 |
| `defaultTextModel` | string | 默认文本模型 |
| `systemPrompt` | string | 系统提示词 |
| `allowCustomChannel` | bool | 是否允许用户自定义渠道，默认允许，关闭后前端只提供走后端渠道的模式 |

`modelCosts` 每项字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `model` | string | 模型名称 |
| `resolution` | string | 可选，视频分辨率覆盖价；未匹配时使用同模型未设置分辨率的默认单价 |
| `credits` | number | 图片每张、视频每秒、文本和音频每次调用预扣的算力点，最多保留两位小数；视频智能时长 `-1` 按 15 秒计算，未配置默认不扣除 |

`auth.linuxDo` 当前字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | bool | 是否开启 Linux.do 登录 |

`private.value` 当前字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `channels` | object[] | 模型渠道配置列表 |
| `promptSync` | object | GitHub 远程提示词定时同步配置 |
| `auth` | object | 私有登录配置 |
| `templateSamples` | object | 模板示例生成的公共示例素材：`product`（商品组）、`portrait`（人像组）、`model`（模特组），各为最多 12 个图片地址（http(s) 或 `/api/files/`，同模板封面规则），由后台模板库页面通过 `GET/PUT /api/admin/templates/samples` 单独读写 |
| `featureModels` | object | 功能模型：键 `vision`（解析卖点 / AI 优化 / 换方向 / 规划套图）、`image`（套图、模板未指定模型时、图片工具）、`videoScript`（空则用 `vision`）、`keyframe`（空则用 `image`）、`video`、`tts`，值为按顺序尝试的 `[{group, model}]`（最多 5 个）。`group` 空为用户所在分组（团队空间为团队 Key），否则为 new-api 分组 `newapi@<group>`；非统一账号部署为后台渠道 ID（空为自动选择）。列表全空时依次用父功能列表、默认模型，仍没有则提示「管理员尚未配置<功能>模型」。没有该键的旧配置读取时按 `public.ecommerce` / `public.video` 的单模型字段生成；每次读取都把各列表第一个模型写回这些公开字段（只含模型名）供价格预估 |
| `bgmTracks` | object[] | 带货视频背景音乐库：`fileId`、`name`、`tags`、`durationSec`、`url`（公开文件），由 `POST/DELETE /api/admin/bgm-tracks` 单独读写，保存设置不覆盖 |

`channels` 每项字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `protocol` | string | 协议；原模型协议保持不变，另支持 `runninghub`、`comfyui` 工作流渠道 |
| `name` | string | 渠道名称 |
| `baseUrl` | string | 渠道接口地址 |
| `apiKey` | string | 渠道密钥 |
| `models` | string[] | 渠道可用模型列表 |
| `modelCapabilities` | object | 当前渠道手动修改过的模型分类，键为模型名称，值为 `image`、`video`、`text`、`audio`；未设置的模型沿用系统识别。公开渠道同时下发可用模型的分类，个人渠道随用户模型配置保存 |
| `weight` | number | 渠道权重，同一模型命中多个渠道时按权重随机 |
| `enabled` | bool | 是否启用 |
| `remark` | string | 备注 |
| `uploadApiKey` | string | RunningHub 企业级素材上传 Key，仅私有设置保存 |
| `bridgeId` | string | ComfyUI 渠道绑定的 Bridge 设备 ID |
| `comfyUrl` | string | 生成 Bridge 启动命令时使用的 ComfyUI 地址，仅在私有设置保存 |
| `workflowDir` | string | 生成 Bridge 启动命令时使用的工作流目录，仅在私有设置保存 |
| `workflows` | object[] | 工作流条目、逐条启停、字段映射及 API JSON；只在私有设置保存完整内容 |

`promptSync` 字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | bool | 是否开启定时同步，默认开启 |
| `cron` | string | Cron 表达式，默认每天 0 点 |

`auth.linuxDo` 当前字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `clientId` | string | Linux.do OAuth App Client ID |
| `clientSecret` | string | Linux.do OAuth App Client Secret，后台返回时隐藏 |

后端请求模型时，先按模型名筛选启用且包含该模型的渠道，再按 `weight` 加权随机选择一个渠道。

RunningHub/ComfyUI 不加入上述普通模型筛选：系统工作流公开列表为空时下发全部已启用条目，非空时只下发已启用且已勾选条目的名称、ID 和用途；不会公开密钥、Bridge Token、字段映射或完整工作流 JSON。个人工作流在 `user_configs.model_config.workflowChannels` 中按账号隔离。

### credit_logs

用户算力点变更流水表。当前记录后台手动调整、模型调用预扣和模型调用失败返还。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 主键 |
| `user_id` | string | 关联用户 ID |
| `type` | string | 类型：`admin_adjust`、`ai_consume`、`ai_refund` |
| `amount` | decimal(20,2) | 本次变动数量，增加为正，扣减为负 |
| `balance` | decimal(20,2) | 变动后的用户算力点余额 |
| `related_id` | string | 关联业务 ID，可为空 |
| `remark` | string | 备注 |
| `extra` | json | 扩展信息 |
| `created_at` | string | 创建时间 |

`type` 当前取值：

| 值 | 说明 |
| --- | --- |
| `admin_adjust` | 后台手动调整 |
| `ai_consume` | 调用后端模型接口消费 |
| `ai_refund` | 后端模型接口调用失败返还 |
