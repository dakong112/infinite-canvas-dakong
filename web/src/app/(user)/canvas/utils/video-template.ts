import type { FixedVideoTemplate } from "@/services/api/templates";
import type { CanvasConnection, CanvasNodeData, CanvasNodeType } from "../types";

export function fixedVideoTemplateFromCanvas(nodes: CanvasNodeData[], connections: CanvasConnection[]): FixedVideoTemplate {
    const is = (node: CanvasNodeData, type: CanvasNodeType) => node.type === type;
    const images = nodes.filter((node) => is(node, "image" as CanvasNodeType));
    const audios = nodes.filter((node) => is(node, "audio" as CanvasNodeType));
    const videos = nodes.filter((node) => is(node, "video" as CanvasNodeType)).sort((a, b) => {
        const order = (node: CanvasNodeData) => Number((node.metadata as Record<string, unknown> | undefined)?.shotOrder);
        const left = order(a);
        const right = order(b);
        if (Number.isFinite(left) && Number.isFinite(right) && left !== right) return left - right;
        if (Number.isFinite(left) !== Number.isFinite(right)) return Number.isFinite(left) ? -1 : 1;
        return a.position.x - b.position.x || a.position.y - b.position.y;
    });
    const incoming = (nodeId: string) => connections.filter((edge) => edge.toNodeId === nodeId).map((edge) => nodes.find((node) => node.id === edge.fromNodeId)).filter(Boolean) as CanvasNodeData[];
    const linked = videos.flatMap((node) => incoming(node.id));
    const usedImages = new Set(linked.filter((node) => is(node, "image" as CanvasNodeType)).map((node) => node.id));
    if (usedImages.size === 0 && images[0]) usedImages.add(images[0].id);
    const usedAudios = new Set(linked.filter((node) => is(node, "audio" as CanvasNodeType)).map((node) => node.id));
    const bgm = audios.find((node) => !usedAudios.has(node.id));
    if (bgm) usedAudios.add(bgm.id);
    const usedTexts = new Set(linked.filter((node) => is(node, "text" as CanvasNodeType)).map((node) => node.id));
    const inputKey = (node: CanvasNodeData) => `${node.type}_${node.id.slice(0, 12)}`;
    const inputs = [
        ...images.filter((node) => usedImages.has(node.id)).map((node) => ({ key: inputKey(node), label: node.title || "参考图片", type: "image" as const, required: true, count: 1, maxLength: 0 })),
        ...audios.filter((node) => usedAudios.has(node.id)).map((node) => ({ key: inputKey(node), label: node.title || "音频", type: "audio" as const, required: false, count: 1, maxLength: 0, audioRole: usedAudios.has(node.id) && linked.some((item) => item.id === node.id) ? "voiceover" as const : "bgm" as const })),
        ...nodes.filter((node) => is(node, "text" as CanvasNodeType) && usedTexts.has(node.id)).map((node) => ({ key: inputKey(node), label: node.title || "补充文字", type: "text" as const, required: false, count: 0, maxLength: 500 })),
    ];
    const shots = videos.map((node) => {
        const linkedNodes = incoming(node.id);
        const linkedImages = linkedNodes.filter((item) => is(item, "image" as CanvasNodeType) && usedImages.has(item.id));
        const linkedAudio = linkedNodes.find((item) => is(item, "audio" as CanvasNodeType) && usedAudios.has(item.id));
        const linkedTexts = linkedNodes.filter((item) => is(item, "text" as CanvasNodeType) && usedTexts.has(item.id));
        const scene = `${node.metadata?.prompt || node.title || "展示主体，画面稳定清晰"}${linkedTexts.length ? ` ${linkedTexts.map((item) => `{{${inputKey(item)}}}`).join(" ")}` : ""}`;
        return {
            seconds: Math.max(2, Math.min(15, Number(node.metadata?.seconds) || 5)),
            scene,
            camera: "",
            voiceover: "",
            subtitle: "",
            imageKeys: (linkedImages.length ? linkedImages : images.filter((item) => usedImages.has(item.id)).slice(0, 1)).map(inputKey),
            audioKey: linkedAudio ? inputKey(linkedAudio) : undefined,
            keyframe: true,
        };
    });
    const canvasNodes = nodes.map((node) => ({ id: node.id, type: node.type, title: node.title, position: node.position, width: node.width, height: node.height, metadata: { prompt: node.metadata?.prompt, content: node.type === ("text" as CanvasNodeType) ? node.metadata?.content : undefined } }));
    const canvasConnections = connections.map((edge) => ({ id: edge.id, fromNodeId: edge.fromNodeId, toNodeId: edge.toNodeId, referenceOrder: edge.referenceOrder }));
    return { inputs, shots, ratio: "9:16", resolution: "720p", voice: "", subtitles: true, shotCount: shots.length, duration: shots.reduce((sum, shot) => sum + shot.seconds, 0), canvas: { nodes: canvasNodes, connections: canvasConnections } };
}
