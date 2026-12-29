package service

import (
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"

	"github.com/tigerowo/infinite-canvas/model"
)

var fixedVideoPlaceholder = regexp.MustCompile(`\{\{([^{}]+)\}\}`)
var errFixedVideoLocked = safeMessageError{message: "固定模板的分镜、时长和生成规则不能修改，请重新选择模板创建作品"}

type FixedVideoRunInput struct {
	Files map[string][]string `json:"files"`
	Texts map[string]string   `json:"texts"`
}

func fixedVideoError(message string) error { return safeMessageError{message: message} }

func normalizeFixedVideo(definition *model.FixedVideoTemplate) error {
	if definition == nil { return fixedVideoError("缺少固定视频模板") }
	if _, ok := productVideoRatios[definition.Ratio]; !ok { return fixedVideoError("模板视频比例无效") }
	if !slices.Contains([]string{"720p", "1080p"}, definition.Resolution) { return fixedVideoError("模板分辨率无效") }
	if runeLen(definition.Voice) > 64 || len(definition.Inputs) == 0 || len(definition.Inputs) > 24 { return fixedVideoError("模板输入需为 1-24 项，音色不能超过 64 字") }
	inputs := map[string]model.FixedVideoInput{}
	bgm := ""
	for i := range definition.Inputs {
		field := &definition.Inputs[i]
		field.Key, field.Label = strings.TrimSpace(field.Key), strings.TrimSpace(field.Label)
		if !templateKeyPattern.MatchString(field.Key) || field.Label == "" || runeLen(field.Label) > 40 { return fixedVideoError("输入标识仅限小写字母、数字、_、-，名称需为 1-40 字") }
		if _, exists := inputs[field.Key]; exists { return fixedVideoError("输入标识不能重复") }
		switch field.Type {
		case "image":
			if field.Count < 1 || field.Count > 6 || field.AudioRole != "" { return fixedVideoError("图片输入需明确指定 1-6 张") }
			field.MaxLength = 0
		case "audio":
			if field.Count != 1 || !slices.Contains([]string{"bgm", "voiceover"}, field.AudioRole) { return fixedVideoError("音频输入必须为 1 段，并指定背景音乐或镜头旁白") }
			if field.AudioRole == "bgm" {
				if bgm != "" { return fixedVideoError("一个模板只能有一个背景音乐输入") }
				bgm = field.Key
			}
			field.MaxLength = 0
		case "text":
			if field.MaxLength < 1 || field.MaxLength > 2000 || field.AudioRole != "" { return fixedVideoError("文字输入需指定 1-2000 字上限") }
			field.Count = 0
		default:
			return fixedVideoError("模板仅支持图片、音频、文字输入")
		}
		inputs[field.Key] = *field
	}
	if len(definition.Shots) == 0 || len(definition.Shots) > productVideoMaxShots { return fixedVideoError("固定模板需有 1-20 个镜头") }
	used := map[string]bool{bgm: true}
	total := 0
	for index, shot := range definition.Shots {
		if shot.Seconds < 2 || shot.Seconds > 15 || strings.TrimSpace(shot.Scene) == "" { return fixedVideoError(fmt.Sprintf("第 %d 镜需填写画面提示词，时长限定 2-15 秒", index+1)) }
		for _, text := range []struct { value string; limit int }{{shot.Scene, 500}, {shot.KeyframePrompt, 500}, {shot.Camera, 100}, {shot.Voiceover, 300}, {shot.Subtitle, 50}} {
			if runeLen(text.value) > text.limit { return fixedVideoError(fmt.Sprintf("第 %d 镜提示词、运镜或字幕过长", index+1)) }
			for _, match := range fixedVideoPlaceholder.FindAllStringSubmatch(text.value, -1) {
				key := strings.TrimSpace(match[1])
				if field, ok := inputs[key]; !ok || field.Type != "text" { return fixedVideoError("文字占位符引用了未声明的文字输入："+key) }
				used[key] = true
			}
		}
		count := 0
		seen := map[string]bool{}
		for _, key := range shot.ImageKeys {
			field, ok := inputs[key]
			if !ok || field.Type != "image" || seen[key] { return fixedVideoError("镜头图片绑定无效或重复："+key) }
			count += field.Count
			seen[key], used[key] = true, true
		}
		if count < 1 || count > 6 { return fixedVideoError(fmt.Sprintf("第 %d 镜需绑定 1-6 张参考图片", index+1)) }
		if !shot.Keyframe && count != 1 { return fixedVideoError(fmt.Sprintf("第 %d 镜非关键帧模式只能绑定 1 张参考图片", index+1)) }
		if shot.AudioKey != "" {
			field, ok := inputs[shot.AudioKey]
			if !ok || field.Type != "audio" || field.AudioRole != "voiceover" { return fixedVideoError("镜头旁白绑定无效") }
			used[shot.AudioKey] = true
		}
		total += shot.Seconds
	}
	if total > 120 { return fixedVideoError("模板总时长不能超过 120 秒") }
	for _, field := range definition.Inputs { if !used[field.Key] { return fixedVideoError("输入未绑定到模板："+field.Label) } }
	definition.Duration, definition.ShotCount = total, len(definition.Shots)
	if definition.Canvas != nil {
		if len(definition.Canvas.Nodes) > 200 || len(definition.Canvas.Connections) > 800 { return fixedVideoError("模板编辑画布过大") }
		ids := map[string]bool{}
		for i := range definition.Canvas.Nodes {
			node := &definition.Canvas.Nodes[i]
			if node.ID == "" || len(node.ID) > 128 || ids[node.ID] || runeLen(node.Title) > 100 { return fixedVideoError("模板画布节点标识无效或重复") }
			if !slices.Contains([]string{"image", "video", "audio", "text", "group", "config", "panorama"}, node.Type) { return fixedVideoError("模板画布包含不支持的节点") }
			if math.IsNaN(node.Position.X) || math.IsNaN(node.Position.Y) || node.Width < 0 || node.Height < 0 || node.Width > 10000 || node.Height > 10000 { return fixedVideoError("模板画布节点尺寸无效") }
			if runeLen(node.Metadata.Prompt) > 8000 || runeLen(node.Metadata.Content) > 8000 { return fixedVideoError("模板画布节点内容过长") }
			if node.Type != "text" { node.Metadata.Content = "" }
			ids[node.ID] = true
		}
		for _, edge := range definition.Canvas.Connections { if !ids[edge.FromNodeID] || !ids[edge.ToNodeID] { return fixedVideoError("模板画布连线指向不存在的节点") } }
	}
	return nil
}

// One replacement pass: user text containing {{another_key}} stays literal.
func fixedVideoText(pattern string, texts map[string]string, limit int) (string, error) {
	text := fixedVideoPlaceholder.ReplaceAllStringFunc(pattern, func(match string) string {
		key := strings.TrimSpace(fixedVideoPlaceholder.FindStringSubmatch(match)[1])
		return texts[key]
	})
	if runeLen(text) > limit { return "", fixedVideoError(fmt.Sprintf("填入文字后的提示词超过 %d 字，请缩短输入", limit)) }
	return text, nil
}

func validateFixedVideoRunFields(definition *model.FixedVideoTemplate, input FixedVideoRunInput) error {
	fields := map[string]model.FixedVideoInput{}
	for _, field := range definition.Inputs { fields[field.Key] = field }
	for key := range input.Files { if field, ok := fields[key]; !ok || field.Type == "text" { return fixedVideoError("不支持的文件输入："+key) } }
	for key := range input.Texts { if field, ok := fields[key]; !ok || field.Type != "text" { return fixedVideoError("不支持的文字输入："+key) } }
	for _, field := range definition.Inputs {
		if field.Type == "text" {
			text := strings.TrimSpace(input.Texts[field.Key])
			if field.Required && text == "" || runeLen(text) > field.MaxLength { return fixedVideoError(fmt.Sprintf("请填写「%s」，最多 %d 字", field.Label, field.MaxLength)) }
			continue
		}
		files := input.Files[field.Key]
		if len(files) == 0 && !field.Required { continue }
		if len(files) != field.Count { return fixedVideoError(fmt.Sprintf("「%s」需上传 %d 个文件", field.Label, field.Count)) }
		seen := map[string]bool{}
		for _, id := range files { if id == "" || len(id) > 64 || seen[id] { return fixedVideoError("输入文件标识无效或重复") }; seen[id] = true }
	}
	return nil
}
