package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/tigerowo/infinite-canvas/model"
	"github.com/tigerowo/infinite-canvas/repository"
)

func productVideoRunSetting(video ProductVideo) (model.PublicVideoSetting, error) {
	if video.FixedTemplate == nil { return productVideoSetting() }
	settings, err := PublicSettings()
	if err != nil { return model.PublicVideoSetting{}, err }
	if settings.Video.Model == "" { return settings.Video, fixedVideoError("管理员尚未配置视频模型") }
	return settings.Video, nil
}

func CreateFixedVideoRun(ctx context.Context, user model.AuthUser, slug string, input FixedVideoRunInput) (ProductVideoView, error) {
	template, err := publishedImageTemplate(slug)
	if err != nil { return ProductVideoView{}, err }
	if template.Kind != model.ImageTemplateKindVideo || template.FixedVideo == nil { return ProductVideoView{}, fixedVideoError("该模板不是固定视频模板") }
	definition := *template.FixedVideo
	if err := normalizeFixedVideo(&definition); err != nil { return ProductVideoView{}, err }
	if err := validateFixedVideoRunFields(&definition, input); err != nil { return ProductVideoView{}, err }
	if err := requireFreshTeamMember(user.ID, user.SpaceID); err != nil { return ProductVideoView{}, err }
	if ready, err := CanStoreGenerationOutputs(ctx); err != nil { return ProductVideoView{}, err } else if !ready { return ProductVideoView{}, fixedVideoError("生成视频需要启用服务端存储") }
	video := ProductVideo{
		FixedTemplate: &definition, TemplateSlug: template.Slug, Automatic: true,
		Form: ProductVideoForm{Name: template.Title},
		Settings: ProductVideoSettings{Duration: definition.Duration, Ratio: definition.Ratio, Resolution: definition.Resolution, Style: "scene", Voice: definition.Voice, Subtitles: definition.Subtitles},
	}
	for _, field := range definition.Inputs {
		if field.Type == "text" { continue }
		for _, id := range input.Files[field.Key] {
			object, err := repository.GetStorageObject(id)
			if err != nil || object.DeletedAt != "" || !fileInUserSpace(user, object) { return ProductVideoView{}, fixedVideoError("输入文件不存在、已删除或不属于当前空间") }
			if field.Type == "image" {
				if err := checkEcommerceImage(user, id, false); err != nil { return ProductVideoView{}, err }
				video.Form.ProductFileIDs = append(video.Form.ProductFileIDs, id)
			} else if !strings.HasPrefix(object.MimeType, "audio/") || object.Bytes <= 0 || object.Bytes > 20<<20 {
				return ProductVideoView{}, fixedVideoError("音频需为 20MB 以内的音频文件")
			}
		}
		if field.AudioRole == "bgm" && len(input.Files[field.Key]) > 0 { video.Settings.BgmFileID = input.Files[field.Key][0] }
	}
	texts := map[string]string{}
	for key, text := range input.Texts { texts[key] = strings.TrimSpace(text) }
	for index, source := range definition.Shots {
		shot := ProductVideoShot{ID: fmt.Sprintf("shot_%02d", index+1), Seconds: source.Seconds, UseKeyframe: source.Keyframe}
		for _, key := range source.ImageKeys { shot.ReferenceFileIDs = append(shot.ReferenceFileIDs, input.Files[key]...) }
		if len(shot.ReferenceFileIDs) == 0 { return ProductVideoView{}, fixedVideoError(fmt.Sprintf("第 %d 镜缺少参考图", index+1)) }
		if !source.Keyframe && len(shot.ReferenceFileIDs) != 1 { return ProductVideoView{}, fixedVideoError("直接图生视频镜头只能使用一张参考图，多图请启用关键帧") }
		if ids := input.Files[source.AudioKey]; len(ids) > 0 { shot.UploadedAudioFileID = ids[0] }
		for _, field := range []struct { pattern string; target *string; limit int }{
			{source.Scene, &shot.Scene, 500}, {source.KeyframePrompt, &shot.KeyframePrompt, 500}, {source.Camera, &shot.Camera, 100}, {source.Voiceover, &shot.Voiceover, 300}, {source.Subtitle, &shot.Subtitle, 50},
		} {
			text, err := fixedVideoText(field.pattern, texts, field.limit)
			if err != nil { return ProductVideoView{}, err }
			*field.target = text
		}
		if strings.TrimSpace(shot.Scene) == "" { return ProductVideoView{}, fixedVideoError("填入素材后的镜头提示词不能为空") }
		if strings.TrimSpace(shot.Voiceover) != "" && shot.UploadedAudioFileID == "" && strings.TrimSpace(definition.Voice) == "" { return ProductVideoView{}, fixedVideoError("模板包含旁白文字时必须配置音色或绑定旁白音频") }
		video.Shots = append(video.Shots, shot)
	}
	video.ShotSeq = len(video.Shots)
	for key, ids := range input.Files { _ = key; for _, id := range ids { video.HeldFileIDs = append(video.HeldFileIDs, "server:"+id) } }
	setting, err := productVideoRunSetting(video)
	if err != nil { return ProductVideoView{}, err }
	for _, shot := range video.Shots {
		if shot.UseKeyframe && setting.KeyframeModel == "" { return ProductVideoView{}, fixedVideoError("管理员尚未配置关键帧模型") }
		if shot.UploadedAudioFileID == "" && definition.Voice != "" && shot.Voiceover != "" && setting.TTSModel == "" { return ProductVideoView{}, fixedVideoError("管理员尚未配置配音模型") }
	}
	batch, err := saveFixedVideoBatch(user, template.Title, video, nil)
	if err != nil { return ProductVideoView{}, err }
	view := productVideoView(batch, video, []model.GenerationJob{})
	if view.FixedTemplate != nil { public := *view.FixedTemplate; public.Canvas, public.Shots = nil, nil; view.FixedTemplate = &public }
	return view, nil
}

func saveFixedVideoBatch(user model.AuthUser, title string, video ProductVideo, jobs []model.GenerationJob) (model.GenerationBatch, error) {
	raw, err := json.Marshal(video)
	if err != nil { return model.GenerationBatch{}, err }
	batch := model.GenerationBatch{ID: newID("genbatch"), UserID: user.ID, SpaceID: user.SpaceID, Source: model.GenerationSourceProductVideo, Title: title, ContextJSON: string(raw), Version: 1, CreatedAt: generationNow(), Automatic: video.Automatic}
	for i := range jobs { jobs[i].BatchID = batch.ID }
	return batch, repository.CreateGenerationBatch(batch, jobs)
}

// Only the current storyboard's jobs participate; older replaced attempts cannot stop a run.
func fixedVideoJobIDs(video ProductVideo) map[string]bool {
	ids := map[string]bool{video.ComposeJobID: true}
	for _, shot := range video.Shots { for _, id := range []string{shot.KeyframeJobID, shot.VideoJobID, shot.AudioJobID} { if id != "" { ids[id] = true } } }
	return ids
}

// Retry is explicit: failed tasks keep their existing request snapshots, successful clips are not regenerated.
func ResumeFixedVideoRun(ctx context.Context, user model.AuthUser, id string) (ProductVideoView, error) {
	batch, video, jobs, err := loadProductVideo(SpaceOwner(user), id)
	if err != nil { return ProductVideoView{}, err }
	if video.FixedTemplate == nil { return ProductVideoView{}, fixedVideoError("该作品不是固定视频模板实例") }
	if video.Automatic { return productVideoView(batch, video, jobs), nil }
	current := fixedVideoJobIDs(video)
	for _, job := range jobs {
		if current[job.ID] && slices.Contains([]string{model.GenerationStatusFailed, model.GenerationStatusCancelled}, job.Status) {
			if _, err := RetryGenerationJob(SpaceOwner(user), user.ID, job.ID); err != nil { return ProductVideoView{}, err }
		}
	}
	for i := range video.Shots { video.Shots[i].Error = "" }
	video.Automatic, video.Notice = true, ""
	return commitAndGetProductVideo(ctx, user, batch, video, nil)
}

var fixedVideoWorkerOnce sync.Once

func StartFixedVideoTemplateWorker() {
	fixedVideoWorkerOnce.Do(func() {
		go func() {
			ticker := time.NewTicker(5*time.Second)
			defer ticker.Stop()
			for range ticker.C {
				batches, err := repository.ListAutomaticVideoBatches(100)
				if err != nil { log.Printf("fixed video queue: %v", err); continue }
				for _, batch := range batches { advanceFixedVideoRun(batch) }
			}
		}()
	})
}

func pauseFixedVideoRun(batch model.GenerationBatch, video ProductVideo, message string) {
	video.Automatic, video.Notice = false, message
	if err := commitProductVideo(batch, video, nil); err != nil && !errors.Is(err, errProductVideoChanged) { log.Printf("pause fixed video %s: %v", batch.ID, err) }
}

func advanceFixedVideoRun(batch model.GenerationBatch) {
	var initial ProductVideo
	if err := json.Unmarshal([]byte(batch.ContextJSON), &initial); err != nil || initial.FixedTemplate == nil { return }
	user, err := GenerationJobUser(model.GenerationJob{UserID: batch.UserID, SpaceID: batch.SpaceID})
	if err != nil { pauseFixedVideoRun(batch, initial, err.Error()); return }
	ctx := WithUser(context.Background(), user)
	_, err = GetProductVideo(ctx, user, batch.ID)
	if err != nil { if !generationRetryLater(err) { pauseFixedVideoRun(batch, initial, err.Error()) }; return }
	batch, video, jobs, err := loadProductVideo(SpaceOwner(user), batch.ID)
	if err != nil || !video.Automatic { return }
	byID := generationJobsByID(jobs)
	current := fixedVideoJobIDs(video)
	for _, job := range jobs {
		if current[job.ID] && slices.Contains([]string{model.GenerationStatusFailed, model.GenerationStatusCancelled}, job.Status) { pauseFixedVideoRun(batch, video, firstNonEmpty(job.Error, "生成任务失败，请重试失败任务")); return }
	}
	var pending []string
	ready := true
	for _, shot := range video.Shots {
		if shot.Error != "" { pauseFixedVideoRun(batch, video, shot.Error); return }
		if shot.KeyframeJobID == "" && shot.VideoJobID == "" { pending = append(pending, shot.ID) }
		if byID[shot.VideoJobID].Status != model.GenerationStatusSucceeded || shot.AudioJobID != "" && byID[shot.AudioJobID].Status != model.GenerationStatusSucceeded { ready = false }
	}
	if len(pending) > 0 {
		if _, err := generateProductVideoShots(ctx, user, batch.ID, pending, true); err != nil && !generationRetryLater(err) { pauseFixedVideoRun(batch, video, err.Error()) }
		return
	}
	if video.ComposeJobID == "" && ready {
		if _, err := ComposeProductVideo(ctx, user, batch.ID); err != nil && !generationRetryLater(err) { pauseFixedVideoRun(batch, video, err.Error()) }
		return
	}
	if byID[video.ComposeJobID].Status == model.GenerationStatusSucceeded {
		video.Automatic, video.Notice = false, ""
		if err := commitProductVideo(batch, video, nil); err != nil && !errors.Is(err, errProductVideoChanged) { log.Printf("finish fixed video %s: %v", batch.ID, err) }
	}
}
