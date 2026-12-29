package service

import (
	"context"
	"testing"

	"github.com/tigerowo/infinite-canvas/model"
)

func fixedVideoFixture() *model.FixedVideoTemplate {
	return &model.FixedVideoTemplate{
		Ratio: "9:16", Resolution: "720p",
		Inputs: []model.FixedVideoInput{
			{Key: "product", Label: "商品正面图", Type: "image", Required: true, Count: 1},
			{Key: "title", Label: "宣传文案", Type: "text", MaxLength: 30},
		},
		Shots: []model.FixedVideoShot{{Seconds: 4, Scene: "展示商品，背景文字为 {{title}}", Camera: "缓慢推近", ImageKeys: []string{"product"}, Keyframe: true}},
	}
}

func TestFixedVideoDefinition(t *testing.T) {
	if err := normalizeFixedVideo(fixedVideoFixture()); err != nil { t.Fatal(err) }
	t.Run("unknown text field", func(t *testing.T) {
		definition := fixedVideoFixture()
		definition.Shots[0].Scene = "{{undeclared}}"
		if normalizeFixedVideo(definition) == nil { t.Fatal("undeclared placeholder accepted") }
	})
	t.Run("wrong image binding", func(t *testing.T) {
		definition := fixedVideoFixture()
		definition.Shots[0].ImageKeys = []string{"title"}
		if normalizeFixedVideo(definition) == nil { t.Fatal("text used as image accepted") }
	})
	t.Run("fixed timing", func(t *testing.T) {
		definition := fixedVideoFixture()
		definition.Shots[0].Seconds = 16
		if normalizeFixedVideo(definition) == nil { t.Fatal("unsupported shot length accepted") }
	})
}

func TestFixedVideoTextReplacementIsNotRecursive(t *testing.T) {
	text, err := fixedVideoText("商品：{{title}} / {{title}}", map[string]string{"title": "{{secret}}"}, 100)
	if err != nil || text != "商品：{{secret}} / {{secret}}" { t.Fatalf("text=%q err=%v", text, err) }
}

func TestFixedVideoExactInputs(t *testing.T) {
	definition := fixedVideoFixture()
	for _, input := range []FixedVideoRunInput{
		{Files: map[string][]string{"product": {} }},
		{Files: map[string][]string{"product": {"one", "two"}}},
		{Files: map[string][]string{"product": {"one"}}, Texts: map[string]string{"other": "injection"}},
	} {
		if err := validateFixedVideoRunFields(definition, input); err == nil { t.Fatalf("invalid input accepted: %+v", input) }
	}
	if err := validateFixedVideoRunFields(definition, FixedVideoRunInput{Files: map[string][]string{"product": {"one"}}, Texts: map[string]string{"title": "新商品"}}); err != nil { t.Fatal(err) }
}

func TestFixedVideoRunRejectsStoryboardMutation(t *testing.T) {
	if runGenerationTestIsolated(t, "TestFixedVideoRunRejectsStoryboardMutation") { return }
	generationTestDB(t)
	user := model.AuthUser{ID: "fixed-user", Role: model.UserRoleUser}
	video := ProductVideo{FixedTemplate: fixedVideoFixture()}
	batch, err := saveFixedVideoBatch(user, "固定模板", video, nil)
	if err != nil { t.Fatal(err) }
	ctx := WithUser(context.Background(), user)
	if _, err := SaveProductVideoScript(ctx, user, batch.ID, []StoryboardShot{{Seconds: 9, Scene: "changed"}}); err == nil { t.Fatal("fixed storyboard mutation accepted") }
	if _, err := GenerateProductVideoScript(ctx, user, batch.ID); err == nil { t.Fatal("AI storyboard accepted for fixed template") }
	if _, err := UpdateProductVideo(ctx, user, batch.ID, ProductVideoInput{}); err == nil { t.Fatal("fixed form mutation accepted") }
}
