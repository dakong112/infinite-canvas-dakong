package repository

import (
	"regexp"
	"errors"
	"strings"

	"github.com/tigerowo/infinite-canvas/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Canvas projects take an owner (service.SpaceOwner): the user id for personal projects, or the team
// space id, where every member reads and writes the same projects.

func ListUserCanvasProjects(owner string) ([]model.CanvasProject, error) {
	db, err := DB()
	if err != nil {
		return nil, err
	}

	var projects []model.CanvasProject
	err = ownedBy(db, strings.TrimSpace(owner)).Where("deleted_at = ''").Order("updated_at DESC").Find(&projects).Error
	return projects, err
}

// SaveUserCanvasProject creates project (UserID and SpaceID set by the caller) or updates the owner's
// project of the same id when project is newer.
func SaveUserCanvasProject(
	owner string,
	project model.CanvasProject, media *model.CanvasMedia,
) (model.CanvasProject, error) {
	project.UserID = strings.TrimSpace(project.UserID)
	project.ID = strings.TrimSpace(project.ID)
	editor := project.UserID
	err := mediaTx(owner, func(tx *gorm.DB, refs map[string]string) error {
		if err := saveCanvasRow(tx, owner, &project, refs, media); err != nil { return err }
		if media != nil && media.Session != "" { refs["undo:"+editor+":"+media.Session] = "" }
		return nil
	}, media)
	return project, err
}

func saveCanvasRow(db *gorm.DB, owner string, project *model.CanvasProject, refs map[string]string, media *model.CanvasMedia) error {
	var current model.CanvasProject
	err := ownedBy(db.Clauses(storageLock), owner).First(&current, "id = ?", project.ID).Error
	switch {
	case errors.Is(err, gorm.ErrRecordNotFound):
		err = db.Create(project).Error
	case err != nil:
		return err
	case current.DeletedAt != "" || current.UpdatedAt > project.UpdatedAt:
		*project = current
		if media != nil || current.DeletedAt != "" { return nil }
	case current.UpdatedAt != project.UpdatedAt || current.ProjectData != project.ProjectData:
		// 已锁定画布并校验版本，保留旧内容用于判断文件引用是否变化。
		err = db.Model(&current).Select("project_data", "updated_at").UpdateColumns(project).Error
	}
	if err != nil { return err }
	if media == nil || !sameCanvasMedia(current, *project) {
		refs["canvas:"+owner+":"+project.ID] = project.ProjectData
	}
	return nil
}

// 请求体已通过 JSON 校验，仅跳过节点的数字坐标和更新时间。
var canvasPosition = regexp.MustCompile(`^[-+0-9.eE]+,"y":[-+0-9.eE]+$`)

func sameCanvasMedia(a, b model.CanvasProject) bool {
	if a.ProjectData == b.ProjectData { return true }
	if strings.ContainsAny(a.UpdatedAt+b.UpdatedAt, "\\\"") { return false }
	ax, x, ok := strings.Cut(a.ProjectData, `"updatedAt":"`+a.UpdatedAt+`"`)
	ay, y, found := strings.Cut(b.ProjectData, `"updatedAt":"`+b.UpdatedAt+`"`)
	if !ok || !found || ax != ay { return false }
	for {
		px, nx, moreX := strings.Cut(x, "}")
		py, ny, moreY := strings.Cut(y, "}")
		if !moreX || !moreY { return x == y }
		x, y = nx, ny
		if px == py { continue }
		ax, vx, ok := strings.Cut(px, `"position":{"x":`)
		ay, vy, found := strings.Cut(py, `"position":{"x":`)
		if !ok || !found || ax != ay || !canvasPosition.MatchString(vx) || !canvasPosition.MatchString(vy) { return false }
		if x == y { return true }
	}
}

func SaveUserCanvasProjects(
	owner string,
	projects []model.CanvasProject,
) ([]model.CanvasProject, error) {
	err := mediaTx(owner, func(tx *gorm.DB, refs map[string]string) error {
		for _, project := range projects {
			if err := saveCanvasRow(tx, owner, &project, refs, nil); err != nil { return err }
		}
		return nil
	})
	if err != nil { return nil, err }
	return ListUserCanvasProjects(owner)
}

// SoftDeleteUserCanvasProjects marks the owner's projects deleted and leaves a tombstone (in the
// user's name and space) for ids it has not seen yet, so a later sync cannot bring them back.
func SoftDeleteUserCanvasProjects(
	owner string,
	userID string,
	spaceID string,
	ids []string, media model.CanvasMedia,
	deletedAt string,
) error {
	ids = uniqueTrimmedValues(ids...)
	if len(ids) == 0 {
		return nil
	}

	media.Held = nil
	return mediaTx(owner, func(tx *gorm.DB, refs map[string]string) error {
		var current []model.CanvasProject
		if err := ownedBy(tx.Clauses(storageLock), owner).Where("id IN ?", ids).Find(&current).Error; err != nil { return err }
		for _, p := range current { refs["canvas:"+owner+":"+p.ID] = "" }
		if media.Session != "" { refs["undo:"+userID+":"+media.Session] = "" }
		if err := ownedBy(tx.Model(&model.CanvasProject{}), owner).Where("id IN ?", ids).Updates(map[string]any{
			"project_data": "",
			"updated_at":   deletedAt,
			"deleted_at":   deletedAt,
		}).Error; err != nil {
			return err
		}
		records := make([]model.CanvasProject, 0, len(ids))
		for _, id := range ids {
			records = append(records, model.CanvasProject{
				UserID:    strings.TrimSpace(userID),
				SpaceID:   spaceID,
				ID:        id,
				CreatedAt: deletedAt,
				UpdatedAt: deletedAt,
				DeletedAt: deletedAt,
			})
		}
		// Rows that exist (in any space) keep their state: another space's project is never touched.
		return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&records).Error
	}, &media)
}

func CleanupDeletedCanvasProjects(before string) error {
	db, err := DB()
	if err != nil {
		return err
	}

	return db.Where(
		"deleted_at <> '' AND deleted_at < ?",
		before,
	).Delete(&model.CanvasProject{}).Error
}
