"use client";

import { DeleteOutlined, PlusOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Checkbox, Col, Form, Input, InputNumber, Modal, Radio, Row, Select, Space, Switch, Typography } from "antd";
import { useRef, useState } from "react";

import { pickedImageUrl, UploadDropzone } from "@/app/(user)/image/components/upload-dropzone";
import { useMoney } from "@/hooks/use-money";
import { lessonVideoProblem } from "@/lib/academy";
import { hasPermission, PERMISSIONS } from "@/lib/admin-permissions";
import { imageRefPreview, templateCategoryLabels, templateRatios, templateResolutions } from "@/lib/image-templates";
import { videoDurations, videoRatios, videoStyles, videoTemplateCategoryLabels } from "@/lib/product-video";
import type { ImageTemplate, ImageTemplateInput } from "@/services/api/templates";
import { uploadMediaBlob } from "@/services/file-storage";
import { useUserStore } from "@/stores/use-user-store";
import { ExamplePanel } from "./template-examples";

export const newTemplate: Partial<ImageTemplate> = {
    category: "ecommerce",
    inputs: [{ key: "product", label: "商品图", max: 1, required: true }],
    promptRequired: false,
    ratios: ["1:1"],
    resolutions: ["1K"],
    feeCredits: 0,
    memberFree: true,
    examples: [],
    status: "draft",
    sort: 0,
};

export const newVideoTemplate: Partial<ImageTemplate> = {
    kind: "video",
    category: "video-unboxing",
    videoDefaults: { duration: 30, ratio: "9:16", style: "scene", name: "", intro: "", sellingPoints: "", shots: [] },
    status: "draft",
    sort: 0,
};

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Wizard prefill of a video template: product copy, settings and an optional storyboard. */
function FixedVideoSummary({ definition }: { definition?: ImageTemplate["fixedVideo"] }) {
    if (!definition) return null;
    return <Alert type="info" showIcon message="固定画布视频模板" description={`已固定 ${definition.shotCount} 个镜头、${definition.duration} 秒；输入项 ${definition.inputs.length} 个。请回到画布编辑镜头、连线与输入节点。用户端不能修改分镜。`} />;
}

function VideoDefaultsFields() {
    return (
        <>
            <Typography.Text strong>带货视频预填</Typography.Text>
            <Typography.Paragraph type="secondary" className="!mb-2 !text-xs">
                用户点“使用”后打开带货视频向导并预填以下内容（产品图仍需用户上传）。分镜可选，每镜 2-15 秒（向导保存时按后台单镜上限再校验），总时长不超过视频时长。
            </Typography.Paragraph>
            <Row gutter={16}>
                <Col xs={8}>
                    <Form.Item name={["videoDefaults", "duration"]} label="时长">
                        <Select options={videoDurations.map((value) => ({ value, label: `${value} 秒` }))} />
                    </Form.Item>
                </Col>
                <Col xs={8}>
                    <Form.Item name={["videoDefaults", "ratio"]} label="比例">
                        <Select options={videoRatios.map((value) => ({ value, label: value }))} />
                    </Form.Item>
                </Col>
                <Col xs={8}>
                    <Form.Item name={["videoDefaults", "style"]} label="风格">
                        <Select options={videoStyles.filter((style) => style.value !== "custom")} />
                    </Form.Item>
                </Col>
                <Col xs={24} md={8}>
                    <Form.Item name={["videoDefaults", "name"]} label="示例产品名称" rules={[{ max: 50 }]}>
                        <Input maxLength={50} />
                    </Form.Item>
                </Col>
                <Col xs={24} md={16}>
                    <Form.Item name={["videoDefaults", "intro"]} label="示例产品介绍" rules={[{ max: 1000 }]}>
                        <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} maxLength={1000} />
                    </Form.Item>
                </Col>
                <Col xs={24}>
                    <Form.Item name={["videoDefaults", "sellingPoints"]} label="示例卖点" rules={[{ max: 1000 }]}>
                        <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={1000} />
                    </Form.Item>
                </Col>
            </Row>
            <Form.List name={["videoDefaults", "shots"]}>
                {(fields, { add, remove }) => (
                    <div className="space-y-2">
                        {fields.map((field, index) => (
                            <Card key={field.key} size="small" title={`分镜 ${index + 1}`} extra={<Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => remove(field.name)} />}>
                                <Row gutter={8}>
                                    <Col xs={8} md={4}>
                                        <Form.Item name={[field.name, "seconds"]} label="秒" rules={[{ required: true, message: "必填" }]}>
                                            <InputNumber min={2} max={15} precision={0} className="!w-full" />
                                        </Form.Item>
                                    </Col>
                                    <Col xs={16} md={20}>
                                        <Form.Item name={[field.name, "scene"]} label="画面描述" rules={[{ required: true, max: 500, message: "画面描述 1-500 字" }]}>
                                            <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} maxLength={500} />
                                        </Form.Item>
                                    </Col>
                                    <Col xs={24} md={6}>
                                        <Form.Item name={[field.name, "camera"]} label="镜头运动" className="!mb-0" rules={[{ max: 100 }]}>
                                            <Input maxLength={100} />
                                        </Form.Item>
                                    </Col>
                                    <Col xs={24} md={12}>
                                        <Form.Item name={[field.name, "voiceover"]} label="旁白" className="!mb-0" rules={[{ max: 300 }]}>
                                            <Input maxLength={300} />
                                        </Form.Item>
                                    </Col>
                                    <Col xs={24} md={6}>
                                        <Form.Item name={[field.name, "subtitle"]} label="字幕" className="!mb-0" rules={[{ max: 50 }]}>
                                            <Input maxLength={50} />
                                        </Form.Item>
                                    </Col>
                                </Row>
                            </Card>
                        ))}
                        <Button icon={<PlusOutlined />} disabled={fields.length >= 20} onClick={() => add({ seconds: 3, scene: "", camera: "", voiceover: "", subtitle: "" })}>
                            添加分镜
                        </Button>
                    </div>
                )}
            </Form.List>

            <Typography.Text strong className="!mt-4 block">
                示例视频
            </Typography.Text>
            <Typography.Paragraph type="secondary" className="!mb-2 !text-xs">
                前台模板详情展示第一个示例视频（先显示封面，点击播放）。上传 MP4 / WebM（≤500MB）或填写链接；保存后视频与封面会公开访问。
            </Typography.Paragraph>
            <Form.Item name="credit" label="来源署名" rules={[{ max: 300 }]}>
                <Input maxLength={300} placeholder="示例视频的作者、来源与许可，前台显示为「示例来源：…」" />
            </Form.Item>
            <Form.List name="examples">
                {(fields, { add, remove }) => (
                    <div className="space-y-2">
                        {fields.map((field, index) => (
                            <Card key={field.key} size="small" title={`示例 ${index + 1}`} extra={<Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => remove(field.name)} />}>
                                <Row gutter={16}>
                                    <Col xs={24} md={14}>
                                        <Form.Item name={[field.name, "video"]} label="视频" rules={[{ required: true, message: "请上传或填写视频" }]}>
                                            <VideoUrlInput />
                                        </Form.Item>
                                        <Form.Item name={[field.name, "duration"]} label="时长（秒）" className="!mb-0">
                                            <InputNumber min={0} max={600} step={0.1} className="!w-40" />
                                        </Form.Item>
                                    </Col>
                                    <Col xs={24} md={10}>
                                        <Form.Item name={[field.name, "poster"]} label="封面帧" className="!mb-0" {...singleUrl}>
                                            <UrlImages max={1} />
                                        </Form.Item>
                                    </Col>
                                </Row>
                            </Card>
                        ))}
                        <Button icon={<PlusOutlined />} disabled={fields.length >= 20} onClick={() => add({ inputs: [], output: "", prompt: "", video: "", poster: "", duration: 0 })}>
                            添加示例视频
                        </Button>
                    </div>
                )}
            </Form.List>
        </>
    );
}

/** Stored-content URLs edited through the shared upload zone (files upload via the same API, kept as /api/files/:id/content). */
export function UrlImages({ value, onChange, max }: { value?: string[]; onChange?: (urls: string[]) => void; max: number }) {
    return <UploadDropzone compact max={max} value={(value ?? []).map((url) => ({ fileId: url, url }))} onChange={(images) => onChange?.(images.map((image) => image.url))} />;
}

/** Video link, or an MP4 / WebM uploaded to server storage (kept as /api/files/:id/content). */
export function VideoUrlInput({ value, onChange }: { value?: string; onChange?: (value: string) => void }) {
    const { message } = App.useApp();
    const inputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const upload = async (file?: File) => {
        if (!file) return;
        const problem = lessonVideoProblem(file);
        if (problem) return void message.warning(problem);
        setUploading(true);
        try {
            const { storageKey } = await uploadMediaBlob(file, file.name);
            if (!storageKey.startsWith("server:") || storageKey.startsWith("server:webdav:")) throw new Error("服务端存储未启用，无法上传视频");
            onChange?.(pickedImageUrl(storageKey.slice("server:".length)));
        } catch (error) {
            message.error(error instanceof Error ? error.message : "上传失败");
        } finally {
            setUploading(false);
        }
    };
    return (
        <>
            <Space.Compact className="w-full">
                <Input value={value} onChange={(event) => onChange?.(event.target.value)} placeholder="视频地址（可留空）" />
                <Button icon={<UploadOutlined />} loading={uploading} onClick={() => inputRef.current?.click()}>
                    上传
                </Button>
            </Space.Compact>
            <input
                ref={inputRef}
                type="file"
                accept="video/mp4,video/webm"
                hidden
                onChange={(event) => {
                    void upload(event.target.files?.[0]);
                    event.target.value = "";
                }}
            />
        </>
    );
}

export const singleUrl = { getValueProps: (value?: string) => ({ value: value ? [value] : [] }), normalize: (urls: string[]) => urls[0] ?? "" };

export function TemplateEditor({ item, saving, onSave, onClose }: { item: Partial<ImageTemplate> | null; saving: boolean; onSave: (item: Partial<ImageTemplate>) => void; onClose: () => void }) {
    const [form] = Form.useForm<Partial<ImageTemplate>>();
    const inputs = Form.useWatch("inputs", form) as ImageTemplateInput[] | undefined;
    const slug = Form.useWatch("slug", form) as string | undefined;
    const total = (inputs ?? []).reduce((sum, input) => sum + (input?.max || 0), 0);
    const isVideo = item?.kind === "video";
    const canWrite = useUserStore((state) => hasPermission(state.user, PERMISSIONS.templateWrite));
    // Publishing, unpublishing and editing a published template need canvas.template.publish (enforced by the server too).
    const canPublish = useUserStore((state) => hasPermission(state.user, PERMISSIONS.templatePublish));
    const money = useMoney();
    const locked = !canWrite || (item?.status === "published" && !canPublish);
    const isFixedVideo = isVideo && Boolean(item?.fixedVideo);
    const preview = slug ? (isFixedVideo ? `/video/app/${encodeURIComponent(slug)}` : isVideo ? `/video/product?template=${encodeURIComponent(slug)}` : `/image/app/${encodeURIComponent(slug)}`) : "";

    return (
        <Modal
            title={`${item?.id ? "编辑" : "新增"}${isVideo ? "视频" : ""}模板`}
            open={Boolean(item)}
            width={880}
            onCancel={onClose}
            destroyOnHidden
            footer={
                <Space>
                    {item?.id && preview && (
                        <Button href={preview} target="_blank">
                            预览/试用
                        </Button>
                    )}
                    <Button onClick={onClose}>取消</Button>
                    <Button type="primary" loading={saving} disabled={locked} onClick={() => void form.validateFields().then(() => onSave({ ...item, ...form.getFieldsValue(true) }))}>
                        保存
                    </Button>
                </Space>
            }
        >
            <Form form={form} layout="vertical" requiredMark={false} preserve={false} initialValues={item ?? undefined}>
                <Row gutter={16}>
                    <Col xs={24} md={12}>
                        <Form.Item name="title" label="标题" rules={[{ required: true, max: 100, message: "标题需为 1-100 字" }]}>
                            <Input />
                        </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                        <Form.Item name="slug" label={isVideo ? "标识" : "标识（链接 /image/app/标识）"} rules={[{ required: true, pattern: /^[a-z0-9-]{2,64}$/, message: "2-64 位小写字母、数字和 -" }]}>
                            <Input />
                        </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                        <Form.Item name="category" label="分类">
                            <Select options={options(isVideo ? videoTemplateCategoryLabels : templateCategoryLabels)} />
                        </Form.Item>
                    </Col>
                    <Col xs={12} md={8}>
                        <Form.Item name="status" label="状态">
                            <Radio.Group optionType="button" disabled={!canPublish} options={[{ label: "草稿", value: "draft" }, { label: "已发布", value: "published" }]} />
                        </Form.Item>
                    </Col>
                    <Col xs={12} md={8}>
                        <Form.Item name="sort" label="排序（小的在前）">
                            <InputNumber precision={0} className="!w-full" />
                        </Form.Item>
                    </Col>
                    <Col xs={24} md={16}>
                        <Form.Item name="description" label="一句话说明" rules={[{ max: 300 }]}>
                            <Input.TextArea rows={3} showCount maxLength={300} />
                        </Form.Item>
                    </Col>
                    <Col xs={24} md={8}>
                        <Form.Item name="coverUrl" label="封面" {...singleUrl}>
                            <UrlImages max={1} />
                        </Form.Item>
                    </Col>
                </Row>

                {isVideo ? (
                    isFixedVideo ? <FixedVideoSummary definition={item?.fixedVideo} /> : <VideoDefaultsFields />
                ) : (
                    <>
                    <Typography.Text strong>输入图片组</Typography.Text>
                    <Typography.Paragraph type="secondary" className="!mb-2 !text-xs">
                        最多 4 组，每组 1-4 张，合计不超过 6 张（当前 {total} 张）。
                    </Typography.Paragraph>
                    <Form.List name="inputs">
                        {(fields, { add, remove }) => (
                            <div className="mb-4 space-y-2">
                                {fields.map((field) => (
                                    <Space key={field.key} align="start" wrap>
                                        <Form.Item name={[field.name, "label"]} className="!mb-0" rules={[{ required: true, max: 20, message: "名称 1-20 字" }]}>
                                            <Input placeholder="名称，如 商品图" className="!w-40" />
                                        </Form.Item>
                                        <Form.Item name={[field.name, "key"]} className="!mb-0" rules={[{ required: true, pattern: /^[a-z0-9_-]{1,32}$/, message: "小写字母、数字、_ -" }]}>
                                            <Input placeholder="标识，如 product" className="!w-36" />
                                        </Form.Item>
                                        <Form.Item name={[field.name, "max"]} className="!mb-0">
                                            <InputNumber min={1} max={4} precision={0} prefix="最多" suffix="张" className="!w-36" />
                                        </Form.Item>
                                        <Form.Item name={[field.name, "required"]} valuePropName="checked" className="!mb-0">
                                            <Checkbox className="!leading-8">必填</Checkbox>
                                        </Form.Item>
                                        <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                                    </Space>
                                ))}
                                <Button icon={<PlusOutlined />} disabled={fields.length >= 4 || total >= 6} onClick={() => add({ key: `image${fields.length + 1}`, label: "", max: 1, required: false })}>
                                    添加输入组
                                </Button>
                            </div>
                        )}
                    </Form.List>

                    <Form.Item name="prompt" label="系统提示词（不对用户展示）" rules={[{ required: true, max: 8000, message: "提示词需为 1-8000 字" }]}>
                        <Input.TextArea rows={6} showCount maxLength={8000} />
                    </Form.Item>
                    <Alert
                        className="!-mt-2 !mb-4"
                        type="info"
                        showIcon
                        title={
                            <div className="text-xs leading-5">
                                用 <code>@图片N</code> 引用上传的图片，按输入组顺序、组内上传顺序编号；用户少传时后面的编号会前移（系统会在提示词前说明每个编号对应哪组）。用 <code>{"{{prompt}}"}</code> 插入用户的自定义提示词，不写则追加到末尾。
                                {imageRefPreview(inputs ?? []).map((group, index) => (
                                    <div key={index}>
                                        {group.refs.join("、") || "—"} → {group.label || `第 ${index + 1} 组`}
                                    </div>
                                ))}
                            </div>
                        }
                    />
                    <Row gutter={16}>
                        <Col xs={24} md={16}>
                            <Form.Item name="promptPlaceholder" label="用户提示词占位文案" rules={[{ max: 300 }]}>
                                <Input maxLength={300} />
                            </Form.Item>
                        </Col>
                        <Col xs={24} md={8}>
                            <Form.Item name="promptRequired" label="用户提示词必填" valuePropName="checked">
                                <Switch />
                            </Form.Item>
                        </Col>
                        <Col xs={24}>
                            <Form.Item name="ratios" label="比例" rules={[{ required: true, type: "array", min: 1, message: "请至少选择一个比例" }]}>
                                <Checkbox.Group options={templateRatios} />
                            </Form.Item>
                        </Col>
                        <Col xs={24} md={8}>
                            <Form.Item name="resolutions" label="分辨率" rules={[{ required: true, type: "array", min: 1, message: "请至少选择一个分辨率" }]}>
                                <Checkbox.Group options={templateResolutions} />
                            </Form.Item>
                        </Col>
                        <Col xs={24} md={16}>
                            <Form.Item name="model" label="生图模型" rules={[{ max: 128 }]}>
                                <Input placeholder="留空使用电商生图模型" />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={8}>
                            <Form.Item name="feeCredits" label={`模板费（${money.unit}/张，0 为免费）`} {...money.feeField}>
                                <InputNumber min={0} max={money.display ? undefined : 10000} step={0.1} precision={2} className="!w-full" />
                            </Form.Item>
                        </Col>
                        <Col xs={12} md={8}>
                            <Form.Item name="memberFree" label="会员免模板费" valuePropName="checked">
                                <Switch />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Typography.Text strong>作品示例</Typography.Text>
                    <Form.Item name="credit" label="来源署名" className="!mb-0 !mt-2" rules={[{ max: 300 }]}>
                        <Input maxLength={300} placeholder="示例图片的作者或来源，前台显示为「示例来源：…」" />
                    </Form.Item>
                    <Form.List name="examples">
                        {(fields, { add, remove }) => (
                            <div className="mt-2 space-y-3">
                                {fields.map((field, index) => (
                                    <Card key={field.key} size="small" title={`示例 ${index + 1}`} extra={<Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => remove(field.name)} />}>
                                        <Row gutter={16}>
                                            <Col xs={24} md={14}>
                                                <Form.Item name={[field.name, "inputs"]} label="原图（最多 6 张）">
                                                    <UrlImages max={6} />
                                                </Form.Item>
                                            </Col>
                                            <Col xs={24} md={10}>
                                                <Form.Item name={[field.name, "output"]} label="AI 作品" rules={[{ required: true, message: "请上传 AI 作品" }]} {...singleUrl}>
                                                    <UrlImages max={1} />
                                                </Form.Item>
                                            </Col>
                                        </Row>
                                        <Form.Item name={[field.name, "prompt"]} label="创作提示词" className="!mb-0" rules={[{ max: 2000 }]}>
                                            <Input.TextArea rows={2} maxLength={2000} />
                                        </Form.Item>
                                    </Card>
                                ))}
                                <Button icon={<PlusOutlined />} disabled={fields.length >= 20} onClick={() => add({ inputs: [], output: "", prompt: "" })}>
                                    添加示例
                                </Button>
                            </div>
                        )}
                    </Form.List>

                    <Card size="small" title="示例生成" className="!mt-4">
                        {item?.id ? <ExamplePanel template={item as ImageTemplate} /> : <Typography.Text type="secondary">保存模板后可在这里生成示例</Typography.Text>}
                    </Card>
                    </>
                )}
            </Form>
        </Modal>
    );
}
