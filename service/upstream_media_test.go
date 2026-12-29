package service

import (
	"testing"
	"time"

	"github.com/tigerowo/infinite-canvas/model"
	"github.com/tigerowo/infinite-canvas/repository"
)

func TestUpstreamMediaIntegration(t *testing.T) {
	if runGenerationTestIsolated(t, "TestUpstreamMediaIntegration") {
		return
	}
	db := generationTestDB(t)
	at := generationNow()
	idle := int64(-1)
	input := "11111111-1111-4111-8111-111111111111"
	output := "22222222-2222-4222-8222-222222222222"
	shared := "33333333-3333-4333-8333-333333333333"
	for _, object := range []model.StorageObject{
		{ID: input, CreatedBy: "u1", GCAt: &idle},
		{ID: output, CreatedBy: "u1", GCAt: &idle},
		{ID: shared, CreatedBy: "a", SpaceID: "team:1", GCAt: &idle},
	} {
		if _, err := repository.SaveStorageObject(object); err != nil {
			t.Fatal(err)
		}
	}

	job := queuedTestJob("job-media", "u1", at)
	job.InputFileIDs, job.Status, job.LeaseToken = []string{input}, model.GenerationStatusRunning, "lease"
	if err := repository.CreateGenerationBatch(model.GenerationBatch{ID: job.BatchID, UserID: job.UserID, CreatedAt: at}, []model.GenerationJob{job}); err != nil {
		t.Fatal(err)
	}
	if err := repository.QueueStorageDelete(input, "u1"); err != nil {
		t.Fatal(err)
	}
	batch, _, err := repository.ClaimStorageDeletes(db, at, "", 10, nil)
	if err != nil || len(batch) != 0 {
		t.Fatalf("queued input must stay referenced: batch=%v err=%v", batch, err)
	}
	if ok, err := repository.FinishGenerationJob(job.ID, "lease", map[string]any{"status": model.GenerationStatusSucceeded, "output_file_id": output}); err != nil || !ok {
		t.Fatalf("finish: ok=%v err=%v", ok, err)
	}
	var refs int64
	if err := db.Model(&model.StorageObjectRef{}).Where("source = ?", "generation:"+job.ID).Count(&refs).Error; err != nil || refs != 2 {
		t.Fatalf("work must hold input and output: refs=%d err=%v", refs, err)
	}
	if err := repository.MarkGenerationJobDeleted(job.ID, at); err != nil {
		t.Fatal(err)
	}
	batch, _, err = repository.ClaimStorageDeletes(db, at.Add(time.Second), "", 10, nil)
	if err != nil || len(batch) != 2 {
		t.Fatalf("deleted work must release both files: batch=%v err=%v", batch, err)
	}

	project := model.CanvasProject{ID: "shared-canvas", UserID: "a", SpaceID: "team:1", CreatedAt: "1", UpdatedAt: "1", ProjectData: `{"storageKey":"server:` + shared + `"}`}
	if _, err := repository.SaveUserCanvasProject("team:1", project, &model.CanvasMedia{}); err != nil {
		t.Fatal(err)
	}
	project.UserID, project.UpdatedAt, project.ProjectData = "b", "2", `{"nodes":[]}`
	if _, err := repository.SaveUserCanvasProject("team:1", project, &model.CanvasMedia{}); err != nil {
		t.Fatal(err)
	}
	var saved model.CanvasProject
	if err := db.First(&saved, "user_id = ? AND id = ?", "a", project.ID).Error; err != nil || saved.ProjectData != project.ProjectData {
		t.Fatalf("teammate must update the original author's row: saved=%+v err=%v", saved, err)
	}
	object, err := repository.GetStorageObject(shared)
	if err != nil || object.GCAt == nil || *object.GCAt != 0 {
		t.Fatalf("teammate must queue the unreferenced shared file: object=%+v err=%v", object, err)
	}
}
