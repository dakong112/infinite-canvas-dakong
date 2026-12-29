# 画布固定视频模板实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 管理员在画布标记输入节点、编排固定视频分镜并发布；用户只按模板填写明确的图片、音频、文本字段，后台按固定流程生成完整视频。

**Architecture:** 复用 image_templates、画布节点与连线、generation_batches / generation_jobs 和现有视频关键帧→视频→合成执行链。模板保存画布编辑快照及可执行的固定分镜；每次使用保存独立模板快照与已绑定输入，不调用分镜 AI，不根据用户素材增删镜头或调整时间。新增后台推进器复用现有任务队列，关闭浏览器后仍会推进和合成，不新增通用图执行引擎。

**Tech Stack:** Go / Gin / GORM；Next.js App Router / React / TypeScript / Ant Design / Zustand；现有 ffmpeg 合成服务。

---

## 已确认的边界

- 画布中图片 / 音频 / 文本节点可标为用户输入；视频节点可标为固定镜头，镜号与时长由作者确定。
- 图片槽声明精确张数；必填槽必须填满，选填槽允许全空或填满。音频槽一段，明确背景音乐或镜头旁白用途；文本槽限制长度，只替换显式的 `{{key}}` 占位符。
- 镜头通过连线绑定图片 / 旁白输入节点，不能把所有图片无差别发给所有镜头。镜头可配置关键帧提示词、视频提示词、运镜、字幕和固定旁白。
- 背景音乐裁剪 / 补静音按固定成片时长处理；旁白按镜头长度裁剪 / 补静音，不反向调整镜头时长，不做声音克隆或自动转写。
- 模板编辑仅开放给现有模板写权限，发布仍需模板发布权限；公开接口不返回画布编辑快照和私有提示词。
- 固定模板实例拒绝自由视频的更新表单、AI 生成分镜和修改脚本接口。原有自由创作向导与已有预填型视频模板保持独立。
- 不新增固定模板附加费用，生成按现有功能模型和账号 / 团队渠道结算；不迁移旧模板数据。
- 不执行构建、测试、语法检查，不自动提交或推送。

## 数据契约

```ts
type FixedVideoInput = {
  key: string; label: string; type: "image" | "audio" | "text";
  required: boolean; count: number; maxLength: number;
  audioRole?: "bgm" | "voiceover";
};
type FixedVideoShot = {
  seconds: number; scene: string; camera: string; voiceover: string; subtitle: string;
  imageKeys: string[]; audioKey?: string; keyframe: boolean;
};
type FixedVideoTemplate = {
  inputs: FixedVideoInput[]; shots: FixedVideoShot[];
  ratio: string; resolution: string; voice: string; subtitles: boolean;
  canvas?: { nodes: unknown[]; connections: unknown[] };
};
type FixedVideoRunInput = { files: Record<string, string[]>; texts: Record<string, string> };
```

`image_templates.fixed_video` 保存上述 JSON。`generation_batches.automatic` 标记需要后台推进的固定模板实例。`ProductVideo` 保存固定模板快照、每镜绑定图片 / 上传旁白文件；实例总时长严格等于各镜头时长之和。

## Task 1：后端模型与模板校验

**Files:** `model/image_template.go`、`model/generation.go`、`service/fixed_video_template.go`、`service/image_template.go`。

- [ ] 增加固定输入、镜头和定义结构，以及模板 JSON 字段和批次自动推进标志。
- [ ] 校验唯一输入 key、字段类型、精确张数（单槽最多 6 张、每镜最多 6 张）、文字长度、必填绑定、单一 BGM、音频角色、镜号顺序、2–15 秒单镜、最多 20 镜、总时长不超过 120 秒、比例与分辨率。
- [ ] 拒绝未声明的占位符、重复引用、未使用输入、无输入图片的镜头、错误音频绑定；画布快照仅接受节点与连线及允许的模板元信息，不保存 Key、渠道凭据、聊天与任务凭据。
- [ ] 发布 / 编辑沿用既有权限；公开定义只包含输入规则、固定输出规格与镜头数量，不含快照和提示词。

## Task 2：绑定输入与固定运行实例

**Files:** `service/fixed_video_template.go`、`service/product_video.go`、`handler/image_template.go`、`router/router.go`。

- [ ] 增加 `POST /api/v1/templates/:slug/video-runs`，只接受 files / texts，拒绝未声明字段与结构参数。
- [ ] 核对文件存在、未删除、当前用户 / 团队可使用、图片 / 音频 MIME、大小；必填槽与精确张数一致，文字按作者限制。
- [ ] 只做显式文字占位替换，不调用 LLM；保存模板快照和绑定后的分镜，将镜头参考图分别传给关键帧 / 视频任务。
- [ ] 上传旁白直接用于合成；没有上传旁白时，按模板固定音色与旁白决定是否 TTS；BGM 只参与合成。
- [ ] 拒绝固定实例的自由表单更新、AI 分镜和脚本编辑接口。

## Task 3：后台推进、原子保存与文件生命周期

**Files:** `repository/generation.go`、`service/product_video.go`、`service/fixed_video_template.go`、`main.go`。

- [ ] 提供批次状态与新增任务的同事务提交，复用媒体引用事务和乐观版本校验，避免记录指向未插入的任务。
- [ ] 后台按批次自动标志取运行实例，检查用户 / 团队身份，推进关键帧、视频、音频和合成；不依赖用户轮询。
- [ ] 成功后关闭自动标志；失败后停止推进并展示明确错误，不无限重新提交收费任务；任务重试沿用已有重试分类。
- [ ] 模板编辑快照不保留运行输出文件，运行批次与任务按既有引用机制保护输入和输出；模板编辑不影响已开始的运行。

## Task 4：画布制作与再次编辑

**Files:** `web/src/services/api/templates.ts`、`web/src/app/(user)/canvas/types.ts`、`canvas/stores/use-canvas-store.ts`、`canvas/components/canvas-video-template-editor.tsx`、`canvas/utils/video-template.ts`、`canvas/[id]/canvas-client-page.tsx`、`admin/templates/page.tsx`。

- [ ] 节点元信息保存输入槽与固定镜头配置，画布模板面板直接编辑当前节点；提示词仍可在画布节点编辑。
- [ ] 提供最小示例节点便于起步；用连线决定镜头输入，用明确镜号排序，不按节点位置猜测顺序。
- [ ] 顶部菜单增加模板入口，遵循当前 canvas token，无额外全局样式。
- [ ] 保存 / 发布时编译画布为固定定义并调用既有模板保存 API；保存模板 ID 到画布项目，避免每次发布新建重复模板。
- [ ] 后台模板列表可以打开固定模板的画布快照继续编辑，预览跳转到固定模板使用页；保留旧视频模板编辑入口。

## Task 5：用户固定表单与运行结果

**Files:** `web/src/app/(user)/video/app/[slug]/page.tsx`、`web/src/services/api/templates.ts`、`web/src/components/video-template-detail.tsx`、`web/src/app/(user)/video/page.tsx`、`video/product/page.tsx`。

- [ ] 固定模板卡片与详情跳转固定表单，旧预填型模板仍进入原向导。
- [ ] 根据输入声明显示精确张数图片上传、音频上传、限长文字字段，只允许站内可鉴权文件；缺必填输入不能提交。
- [ ] 展示固定比例、分辨率、时长、镜头数与音频裁剪规则；不显示自由分镜编辑或 AI 分镜按钮。
- [ ] 提交后展示实例进度、错误、成片播放及下载；地址保留运行 ID，刷新可恢复；生成结果使用当前签名 URL。

## Task 6：回归用例与文档

**Files:** `service/fixed_video_template_test.go`、`docs/backend/backend-database.md`、`docs/backend/api-response.md`、`docs/progress/todo.md`、`docs/progress/pending-test.md`、`CHANGELOG.md`。

- [ ] 编写确定性占位替换、精确张数与绑定校验、结构锁定、模板快照隔离、错误输入拒绝的测试代码，不执行。
- [ ] 用户可自行运行 `go test ./service -run 'TestFixedVideo'`，预期用例通过；本次不声明已通过。
- [ ] 更新存储字段、接口说明、实际待测变更与版本级摘要；确认 todo 是否需要调整，不把未测试功能写入正式功能说明。

## 验收路径

1. 管理员在画布创建图片、文字、音频输入和两个视频镜头，配置镜号 / 秒数并连线，保存为草稿后发布。
2. 普通用户只看到声明的字段；少图、多图、错误类型、无权文件、超长文本均被拒绝。
3. 两位用户各自上传素材，得到独立固定分镜与成片；运行期间修改原模板，不改变运行中的镜头结构和提示词。
4. 关闭页面后任务仍推进并合成；重新打开运行链接看到进度与结果。
5. 尝试通过自由视频接口改写固定实例分镜，服务端拒绝；原自由创作不受影响。
