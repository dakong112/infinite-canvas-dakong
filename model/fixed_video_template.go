package model

// FixedVideoInput describes an explicit form field, not an AI instruction to rewrite the storyboard.
type FixedVideoInput struct {
	Key       string `json:"key"`
	Label     string `json:"label"`
	Type      string `json:"type"`
	Required  bool   `json:"required"`
	Count     int    `json:"count"`
	MaxLength int    `json:"maxLength"`
	AudioRole string `json:"audioRole,omitempty"`
}

type FixedVideoShot struct {
	Seconds   int      `json:"seconds"`
	KeyframePrompt string `json:"keyframePrompt,omitempty"`
	Scene     string   `json:"scene"`
	Camera    string   `json:"camera"`
	Voiceover string   `json:"voiceover"`
	Subtitle  string   `json:"subtitle"`
	ImageKeys []string `json:"imageKeys"`
	AudioKey  string   `json:"audioKey,omitempty"`
	Keyframe  bool     `json:"keyframe"`
}

type FixedVideoTemplate struct {
	Inputs     []FixedVideoInput `json:"inputs"`
	Shots      []FixedVideoShot  `json:"shots,omitempty"`
	Ratio      string            `json:"ratio"`
	Resolution string            `json:"resolution"`
	Voice      string            `json:"voice"`
	Subtitles  bool              `json:"subtitles"`
	ShotCount  int               `json:"shotCount"`
	Duration   int               `json:"duration"`
	Canvas     *FixedVideoCanvas `json:"canvas,omitempty"`
}

// Typed snapshots deliberately exclude credentials, local blobs, chat histories and task IDs.
type FixedVideoCanvas struct {
	Nodes       []FixedVideoCanvasNode       `json:"nodes"`
	Connections []FixedVideoCanvasConnection `json:"connections"`
}

type FixedVideoCanvasNode struct {
	ID       string `json:"id"`
	Type     string `json:"type"`
	Title    string `json:"title"`
	Position struct { X float64 `json:"x"`; Y float64 `json:"y"` } `json:"position"`
	Width    float64 `json:"width"`
	Height   float64 `json:"height"`
	Metadata struct {
		Prompt        string              `json:"prompt,omitempty"`
		Content       string              `json:"content,omitempty"`
		Seconds       string              `json:"seconds,omitempty"`
		TemplateInput *FixedVideoInput    `json:"templateInput,omitempty"`
		TemplateShot  *FixedVideoShotNode `json:"templateShot,omitempty"`
	} `json:"metadata"`
}

type FixedVideoShotNode struct {
	Order     int    `json:"order"`
	KeyframePrompt string `json:"keyframePrompt,omitempty"`
	Keyframe  bool   `json:"keyframe"`
	Camera    string `json:"camera"`
	Voiceover string `json:"voiceover"`
	Subtitle  string `json:"subtitle"`
}

type FixedVideoCanvasConnection struct {
	ID             string `json:"id"`
	FromNodeID     string `json:"fromNodeId"`
	ToNodeID       string `json:"toNodeId"`
	ReferenceOrder int    `json:"referenceOrder,omitempty"`
}
