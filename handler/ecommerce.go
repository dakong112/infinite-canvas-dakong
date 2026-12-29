package handler

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/tigerowo/infinite-canvas/model"
	"github.com/tigerowo/infinite-canvas/service"
)

// respondEcommerce runs an ecommerce action for the signed-in user and writes the standard envelope.
func respondEcommerce(w http.ResponseWriter, r *http.Request, action func(user model.AuthUser) (any, error)) {
	user, ok := requireGenerationUser(w, r)
	if !ok {
		return
	}
	result, err := action(user)
	if err != nil {
		FailError(w, err)
		return
	}
	OK(w, result)
}

func decodeEcommerceBody(w http.ResponseWriter, r *http.Request, target any) bool {
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(target); err != nil {
		Fail(w, "请求参数无效")
		return false
	}
	return true
}

func ListEcommerceSets(w http.ResponseWriter, r *http.Request) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.ListEcommerceSets(service.SpaceOwner(user), r.URL.Query().Get("preset"))
	})
}

func CreateEcommerceSet(w http.ResponseWriter, r *http.Request) {
	var form service.EcommerceSetForm
	if !decodeEcommerceBody(w, r, &form) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.CreateEcommerceSet(r.Context(), user, form)
	})
}

func GetEcommerceSet(w http.ResponseWriter, r *http.Request, id string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.GetEcommerceSet(r.Context(), user, id)
	})
}

func UpdateEcommerceSet(w http.ResponseWriter, r *http.Request, id string) {
	var form service.EcommerceSetForm
	if !decodeEcommerceBody(w, r, &form) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.UpdateEcommerceSet(r.Context(), user, id, form)
	})
}

func AnalyzeEcommerceSet(w http.ResponseWriter, r *http.Request, id string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.AnalyzeEcommerceSet(r.Context(), user, id)
	})
}

func EcommerceSellingPoints(w http.ResponseWriter, r *http.Request, id string) {
	var request struct {
		Kind string `json:"kind"`
		Mode string `json:"mode"`
	}
	if !decodeEcommerceBody(w, r, &request) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.RequestEcommerceSellingPoints(r.Context(), user, id, request.Kind, request.Mode)
	})
}

func PlanEcommerceSet(w http.ResponseWriter, r *http.Request, id string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.PlanEcommerceSet(r.Context(), user, id)
	})
}

func GenerateEcommerceSet(w http.ResponseWriter, r *http.Request, id string) {
	var request struct {
		Stage   string   `json:"stage"`
		SlotIDs []string `json:"slotIds"`
	}
	if !decodeEcommerceBody(w, r, &request) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.GenerateEcommerceSet(r.Context(), user, id, request.Stage, request.SlotIDs)
	})
}

func RegenerateEcommerceSlot(w http.ResponseWriter, r *http.Request, id string) {
	var request struct {
		SlotID string `json:"slotId"`
		Stage  string `json:"stage"`
	}
	if !decodeEcommerceBody(w, r, &request) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.RegenerateEcommerceSlot(r.Context(), user, id, request.SlotID, request.Stage)
	})
}

func ChooseEcommerceSlotVersion(w http.ResponseWriter, r *http.Request, id string, slotID string) {
	var request struct {
		Stage string `json:"stage"`
		JobID string `json:"jobId"`
	}
	if !decodeEcommerceBody(w, r, &request) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.ChooseEcommerceSlotVersion(r.Context(), user, id, slotID, request.Stage, request.JobID)
	})
}

func AdminEcommercePromptDefaults(w http.ResponseWriter, r *http.Request) {
	OK(w, service.AdminEcommercePromptDefaults())
}

func RunEcommerceTool(w http.ResponseWriter, r *http.Request, tool string) {
	var input service.EcommerceToolInput
	if !decodeEcommerceBody(w, r, &input) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		batch, jobs, err := service.RunEcommerceTool(r.Context(), user, tool, input)
		if err != nil {
			return nil, err
		}
		return map[string]any{"batchId": batch.ID, "jobs": jobs}, nil
	})
}

func ListProductVideos(w http.ResponseWriter, r *http.Request) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.ListProductVideos(service.SpaceOwner(user))
	})
}

func CreateProductVideo(w http.ResponseWriter, r *http.Request) {
	var input service.ProductVideoInput
	if !decodeEcommerceBody(w, r, &input) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.CreateProductVideo(r.Context(), user, input)
	})
}

func GetProductVideo(w http.ResponseWriter, r *http.Request, id string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.GetProductVideo(r.Context(), user, id)
	})
}

func UpdateProductVideo(w http.ResponseWriter, r *http.Request, id string) {
	var input service.ProductVideoInput
	if !decodeEcommerceBody(w, r, &input) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.UpdateProductVideo(r.Context(), user, id, input)
	})
}

func GenerateProductVideoScript(w http.ResponseWriter, r *http.Request, id string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.GenerateProductVideoScript(r.Context(), user, id)
	})
}

func SaveProductVideoScript(w http.ResponseWriter, r *http.Request, id string) {
	var request struct {
		Shots []service.StoryboardShot `json:"shots"`
	}
	if !decodeEcommerceBody(w, r, &request) {
		return
	}
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.SaveProductVideoScript(r.Context(), user, id, request.Shots)
	})
}

func GenerateProductVideoShots(w http.ResponseWriter, r *http.Request, id string, shotIDs []string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.GenerateProductVideoShots(r.Context(), user, id, shotIDs)
	})
}

func ResumeFixedVideoRun(w http.ResponseWriter, r *http.Request, id string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.ResumeFixedVideoRun(r.Context(), user, id)
	})
}

func ComposeProductVideo(w http.ResponseWriter, r *http.Request, id string) {
	respondEcommerce(w, r, func(user model.AuthUser) (any, error) {
		return service.ComposeProductVideo(r.Context(), user, id)
	})
}
