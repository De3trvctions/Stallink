package service

import (
	"net/http"
	"strings"
	"time"

	"github.com/De3trvctions/Stallink/internal/domain"
)

// ListCategoryRules returns all latest versioned backend category governance rules.
func (a *API) ListCategoryRules(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	rules, err := a.Store.ListCategoryRules(r.Context())
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": rules})
}

// UpdateCategoryRule publishes a new versioned commission/deposit rule for a backend leaf category.
func (a *API) UpdateCategoryRule(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	catID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	var body struct {
		CommissionRateBps int    `json:"commissionRateBps"`
		DepositCent       int64  `json:"depositCent"`
		SettleDelayDays   int    `json:"settleDelayDays"`
		EffectiveAt       string `json:"effectiveAt"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if body.CommissionRateBps < 0 || body.CommissionRateBps > 5000 || body.DepositCent < 0 || body.SettleDelayDays < 0 {
		writeErr(w, http.StatusBadRequest, "invalid_input", "invalid rule parameters")
		return
	}
	eff := time.Now()
	if strings.TrimSpace(body.EffectiveAt) != "" {
		parsed, err := time.Parse(time.RFC3339, body.EffectiveAt)
		if err != nil {
			writeErr(w, http.StatusBadRequest, "invalid_input", "effectiveAt must be RFC3339")
			return
		}
		eff = parsed
	}
	rule, err := a.Store.UpdateCategoryRule(r.Context(), catID, body.CommissionRateBps, body.DepositCent, body.SettleDelayDays, eff)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, rule)
}

// ListAuditTasks returns onboarding and item-publish audit tasks.
func (a *API) ListAuditTasks(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	q := r.URL.Query()
	tasks, err := a.Store.ListAuditTasks(r.Context(), strings.TrimSpace(q.Get("biz_type")), strings.TrimSpace(q.Get("status")))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": tasks})
}

// DecideAuditTask approves or rejects an audit task and appends an audit log entry.
func (a *API) DecideAuditTask(w http.ResponseWriter, r *http.Request) {
	admin, ok := a.requirePlatformAdmin(w, r)
	if !ok {
		return
	}
	taskID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	var body struct {
		Decision string `json:"decision"` // APPROVED or REJECTED
		Reason   string `json:"reason"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	decision := strings.TrimSpace(body.Decision)
	if decision != domain.AuditApproved && decision != domain.AuditRejected {
		writeErr(w, http.StatusBadRequest, "invalid_input", "decision must be APPROVED or REJECTED")
		return
	}
	task, err := a.Store.DecideAuditTask(r.Context(), admin.ID, taskID, decision, strings.TrimSpace(body.Reason))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, task)
}

// ListAuditLogs returns immutable platform audit logs.
func (a *API) ListAuditLogs(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	logs, err := a.Store.ListAuditLogs(r.Context())
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": logs})
}

// AutoApproveSetting returns the platform auto-approve switch state from Redis.
func (a *API) AutoApproveSetting(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	enabled := false
	if a.ReviewSwitch != nil {
		var err error
		enabled, err = a.ReviewSwitch.Enabled(r.Context())
		if err != nil {
			writeDomainErr(w, r, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"enabled": enabled})
}

// SetAutoApproveSetting updates the platform auto-approve switch in Redis.
func (a *API) SetAutoApproveSetting(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	var body struct {
		Enabled bool `json:"enabled"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if a.ReviewSwitch != nil {
		if err := a.ReviewSwitch.Set(r.Context(), body.Enabled); err != nil {
			writeDomainErr(w, r, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"enabled": body.Enabled})
}

// FinanceDashboard returns platform escrow, pending settlement, commission, and reconcile totals.
func (a *API) FinanceDashboard(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	dash, err := a.Store.GetFinanceDashboard(r.Context())
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, dash)
}

// ReconcileSettlements runs T+1 escrow reconciliation and returns updated summary.
func (a *API) ReconcileSettlements(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	dash, err := a.Store.ReconcileSettlements(r.Context())
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, dash)
}

// ListDisputes lists platform arbitration cases.
func (a *API) ListDisputes(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	disputes, err := a.Store.ListDisputes(r.Context())
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": disputes})
}

// ArbitrateDispute resolves an open dispute, optionally deducting shop deposit and limiting traffic.
func (a *API) ArbitrateDispute(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	disputeID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	var body struct {
		Winner             string `json:"winner"` // BUYER or SHOP
		PunishLimitTraffic bool   `json:"punishLimitTraffic"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	d, err := a.Store.ArbitrateDispute(r.Context(), disputeID, strings.TrimSpace(body.Winner), body.PunishLimitTraffic)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, d)
}

// PunishShop applies a governance punishment (LIMIT_TRAFFIC, FREEZE, CLOSE) to a shop.
func (a *API) PunishShop(w http.ResponseWriter, r *http.Request) {
	if _, ok := a.requirePlatformAdmin(w, r); !ok {
		return
	}
	shopID, ok := parseIDParam(w, r, "shopID")
	if !ok {
		return
	}
	var body struct {
		Action string `json:"action"`
		Reason string `json:"reason"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	p, err := a.Store.PunishShop(r.Context(), shopID, strings.TrimSpace(body.Action), strings.TrimSpace(body.Reason))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}
