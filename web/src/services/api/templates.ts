import { apiDelete, apiGet, apiPost, apiPut, compactApiParams } from "@/services/api/request";
import type { GenerationJob } from "@/services/api/jobs";

export type ImageTemplateCategory = "ecommerce" | "creative";
export type VideoTemplateCategory = "video-unboxing" | "video-local" | "video-service" | "video-promo" | "video-creative";
export type TemplateKind = "image" | "video";
export type FixedVideoInput = { key: string; label: string; type: "image" | "audio" | "text"; required: boolean; count: number; maxLength: number; audioRole?: "bgm" | "voiceover" };
export type FixedVideoShot = { seconds: number; scene: string; camera: string; voiceover: string; subtitle: string; imageKeys: string[]; audioKey?: string; keyframe: boolean };
export type FixedVideoTemplate = { inputs: FixedVideoInput[]; shots: FixedVideoShot[]; ratio: string; resolution: string; voice: string; subtitles: boolean; shotCount: number; duration: number; canvas?: { nodes: unknown[]; connections: unknown[] } };
export type FixedVideoRunInput = { files: Record<string, string[]>; texts: Record<string, string> };
export type FixedVideoRunResponse = { id: string; title: string; fixedTemplate?: FixedVideoTemplate; shots: Array<{ id: string; seconds: number; scene: string; camera: string; voiceover: string; subtitle: string; videoJobId?: string; audioJobId?: string }>; composeJobId?: string; jobs?: GenerationJob[]; notice?: string };
/** Prefill of the product video wizard (video templates only). */
export type VideoTemplateDefaults = { duration: number; ratio: string; style: string; name: string; intro: string; sellingPoints: string; shots: VideoTemplateShot[] };
export type ImageTemplateSummary = {
    slug: string;
    title: string;
    description: string;
    kind: TemplateKind;
    category: ImageTemplateCategory | VideoTemplateCategory;
    coverUrl: string;
    videoDefaults?: VideoTemplateDefaults;
    fixedVideo?: FixedVideoTemplate;
    /** Video templates: example clips ({ video, poster, duration }); the public list returns them too. */
    examples?: ImageTemplateExample[];
    credit?: string;
};
export type ImageTemplateInput = { key: string; label: string; max: number; required: boolean };
export type ImageTemplateExample = { inputs: string[]; output: string; prompt: string; video?: string; poster?: string; duration?: number };
export type ImageTemplate = ImageTemplateSummary & {
    id: string;
    inputs: ImageTemplateInput[];
    /** Admin endpoints only: the public API never returns the system prompt. */
    prompt?: string;
    promptRequired: boolean;
    promptPlaceholder: string;
    ratios: string[];
    resolutions: string[];
    model: string;
    feeCredits: number;
    memberFree: boolean;
    examples: ImageTemplateExample[];
    /** Attribution of the example images, shown under 作品示例. */
    credit: string;
    status: "draft" | "published";
    sort: number;
    createdAt: string;
    updatedAt: string;
};
export type TemplateGenerateInput = { files: Record<string, string[]>; prompt: string; ratio: string; resolution: string; count: number };
/** Shared sample images (/api/files/<id>/content) for admin example runs: 商品组 / 人像组 / 模特组. */
export type TemplateSamples = { product: string[]; portrait: string[]; model: string[] };

export const fetchTemplates = (category: ImageTemplateCategory | "", kind: TemplateKind = "image") => apiGet<ImageTemplateSummary[]>("/api/templates", compactApiParams({ category, kind }));
export const fetchTemplate = (slug: string) => apiGet<ImageTemplate>(`/api/templates/${encodeURIComponent(slug)}`);
export const generateWithTemplate = (token: string, slug: string, input: TemplateGenerateInput) =>
    apiPost<{ batchId: string; jobs: GenerationJob[] }>(`/api/v1/templates/${encodeURIComponent(slug)}/generate`, input, token);

export const generateFixedVideoTemplate = (token: string, slug: string, input: FixedVideoRunInput) =>
    apiPost<FixedVideoRunResponse>(`/api/v1/templates/${encodeURIComponent(slug)}/video-runs`, input, token);

export const fetchAdminTemplates = (token: string) => apiGet<ImageTemplate[]>("/api/admin/templates", undefined, token);
export const saveAdminTemplate = (token: string, item: Partial<ImageTemplate>) =>
    item.id ? apiPut<ImageTemplate>(`/api/admin/templates/${encodeURIComponent(item.id)}`, item, token) : apiPost<ImageTemplate>("/api/admin/templates", item, token);
export const deleteAdminTemplate = (token: string, id: string) => apiDelete<boolean>(`/api/admin/templates/${encodeURIComponent(id)}`, token);
export const generateTemplateExamples = (token: string, id: string, input: Partial<TemplateGenerateInput>) =>
    apiPost<{ batchId: string; jobs: GenerationJob[] }>(`/api/admin/templates/${encodeURIComponent(id)}/examples`, input, token);
export const fetchTemplateExampleJobs = (token: string, templateId?: string) => apiGet<GenerationJob[]>("/api/admin/templates/examples", compactApiParams({ templateId }), token);
export const fetchTemplateSamples = (token: string) => apiGet<TemplateSamples>("/api/admin/templates/samples", undefined, token);
export const saveTemplateSamples = (token: string, samples: TemplateSamples) => apiPut<TemplateSamples>("/api/admin/templates/samples", samples, token);
