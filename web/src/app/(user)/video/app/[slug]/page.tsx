"use client";

import { App, Button, Card, Empty, Input, Spin, Tag, Upload } from "antd";
import { UploadCloud } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useRouter, useSearchParams } from "next/navigation";

import { fetchTemplate, generateFixedVideoTemplate, type FixedVideoRunInput, type ImageTemplate } from "@/services/api/templates";
import { fetchProductVideo, resumeFixedVideoRun } from "@/services/api/product-video";
import { uploadMediaBlob } from "@/services/file-storage";
import { useUserStore } from "@/stores/use-user-store";

export default function FixedVideoTemplatePage() {
    const { slug } = useParams<{ slug: string }>();
    const router = useRouter();
    const searchParams = useSearchParams();
    const token = useUserStore((state) => state.token);
    const { message } = App.useApp();
    const { data: template, isLoading } = useQuery({ queryKey: ["fixed-video-template", slug], queryFn: () => fetchTemplate(slug), enabled: Boolean(slug), retry: false });
    const [files, setFiles] = useState<Record<string, string[]>>({});
    const [texts, setTexts] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [runId, setRunId] = useState(() => searchParams.get("run") || "");

    if (isLoading) return <Spin className="m-10" />;
    if (!template?.fixedVideo) return <Empty className="m-10" description="固定视频模板不存在" />;
    const definition = template.fixedVideo;
    const upload = async (key: string, file: File, count: number) => {
        try {
            const uploaded = await uploadMediaBlob(file, file.name);
            const id = uploaded.storageKey.replace(/^server:/, "");
            setFiles((current) => ({ ...current, [key]: [...(current[key] || []).slice(0, count - 1), id] }));
        } catch (error) { message.error(error instanceof Error ? error.message : "上传失败"); }
        return false;
    };
    const submit = async () => {
        if (!token) return message.error("请先登录");
        setBusy(true);
        try {
            const result = await generateFixedVideoTemplate(token, slug, { files, texts });
            setRunId(result.id);
            router.replace(`/video/app/${encodeURIComponent(slug)}?run=${encodeURIComponent(result.id)}`);
            message.success("已提交，后台将按固定模板生成");
        } catch (error) { message.error(error instanceof Error ? error.message : "提交失败"); }
        finally { setBusy(false); }
    };
    return <main className="mx-auto max-w-3xl p-6">
        <Card title={template.title} extra={<Tag>{definition.duration} 秒 · {definition.shotCount} 镜</Tag>}>
            <p className="text-sm text-muted-foreground">固定模板只允许填写以下素材，不会修改分镜、时长或生成规则。</p>
            <div className="space-y-5">
                {definition.inputs.map((field) => field.type === "text" ? <label key={field.key} className="block"><span className="mb-1 block text-sm font-medium">{field.label}{field.required ? " *" : ""}</span><Input.TextArea maxLength={field.maxLength} value={texts[field.key] || ""} onChange={(event) => setTexts((current) => ({ ...current, [field.key]: event.target.value }))} /></label> : <div key={field.key}><div className="mb-2 text-sm font-medium">{field.label}{field.required ? " *" : ""}（{field.count} 个）</div><Upload beforeUpload={(file) => upload(field.key, file, field.count)} showUploadList={false} accept={field.type === "image" ? "image/*" : "audio/*"}><Button icon={<UploadCloud className="size-4" />}>上传{field.type === "image" ? "图片" : "音频"}</Button></Upload><div className="mt-2 text-xs text-muted-foreground">已上传 {(files[field.key] || []).length} / {field.count}</div></div>)}
            </div>
            <Button type="primary" block className="mt-6" loading={busy} onClick={() => void submit()}>提交固定模板生成</Button>
            {runId ? <RunStatus token={token || ""} id={runId} /> : null}
        </Card>
    </main>;
}

function RunStatus({ token, id }: { token: string; id: string }) {
    const { data } = useQuery({ queryKey: ["fixed-video-run", id], queryFn: () => fetchProductVideo(token, id), refetchInterval: (query) => query.state.data?.composeJobId ? 5000 : 3000 });
    const compose = data?.jobs?.find((job) => job.id === data.composeJobId);
    const done = compose?.status === "succeeded";
    const failed = Boolean(data?.notice && data.jobs?.some((job) => job.status === "failed" || job.status === "cancelled"));
    const retry = async () => { await resumeFixedVideoRun(token, id); window.location.reload(); };
    return <div className="mt-5 rounded-lg border border-border p-3 text-sm">{done ? <a className="text-primary underline" href={compose?.outputUrl} target="_blank" rel="noreferrer">成片已完成，打开视频</a> : failed ? <div><div>{data?.notice}</div><Button className="mt-2" onClick={() => void retry()}>重试固定模板生成</Button></div> : <span>生成中：{data?.notice || "后台正在执行固定分镜"}</span>}</div>;
}
