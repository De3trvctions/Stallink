// Package service implements C/B/P HTTP handlers for the Stallink Marketplace v2 API.
package service

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/De3trvctions/Stallink/internal/auth"
	"github.com/De3trvctions/Stallink/internal/cache"
	"github.com/De3trvctions/Stallink/internal/data"
	"github.com/De3trvctions/Stallink/internal/domain"
	"github.com/De3trvctions/Stallink/internal/logging"
	"go.uber.org/zap"
)

const sessionCookieName = "stallink_session"

// API holds service dependencies for all marketplace HTTP endpoints.
type API struct {
	Store              data.Store
	ReviewSwitch       *cache.ReviewSwitch
	SecureCookies      bool
	RequireIdempotency bool
	ServiceName        string
}

var dummyHash = sync.OnceValue(func() string {
	h, _ := auth.HashPassword("stallink-dummy-timing-equalizer-01")
	return h
})

// Health reports service liveness.
func (a *API) Health(w http.ResponseWriter, _ *http.Request) {
	name := a.ServiceName
	if name == "" {
		name = "stallink"
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": name})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		logging.Error("encode json response", zap.Error(err))
	}
}

func writeErr(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": code, "message": message})
}

func writeDomainErr(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		writeErr(w, http.StatusNotFound, "not_found", "resource not found")
	case errors.Is(err, domain.ErrConflict):
		writeErr(w, http.StatusConflict, "conflict", "resource already exists or conflicts")
	case errors.Is(err, domain.ErrIdempotencyConflict):
		writeErr(w, http.StatusConflict, "idempotency_conflict", "idempotency key reused with different payload")
	case errors.Is(err, domain.ErrForbidden):
		writeErr(w, http.StatusForbidden, "forbidden", "insufficient permissions")
	case errors.Is(err, domain.ErrUnauthorized):
		writeErr(w, http.StatusUnauthorized, "unauthorized", "authentication required")
	case errors.Is(err, domain.ErrInvalidInput):
		writeErr(w, http.StatusBadRequest, "invalid_input", "request input is invalid")
	case errors.Is(err, domain.ErrInvalidState):
		writeErr(w, http.StatusUnprocessableEntity, "invalid_state", "operation not allowed in current state")
	case errors.Is(err, domain.ErrInsufficientStock):
		writeErr(w, http.StatusConflict, "insufficient_stock", "insufficient SKU stock")
	case errors.Is(err, domain.ErrInsufficientBalance):
		writeErr(w, http.StatusUnprocessableEntity, "insufficient_balance", "insufficient available balance")
	case errors.Is(err, domain.ErrCouponIneligible):
		writeErr(w, http.StatusUnprocessableEntity, "coupon_ineligible", "coupon is missing, used, or ineligible")
	default:
		logging.ErrorContext(r.Context(), "internal service error", zap.Error(err))
		writeErr(w, http.StatusInternalServerError, "internal", "internal server error")
	}
}

func readJSON(r *http.Request, dst any) error {
	defer func() { _ = r.Body.Close() }()
	dec := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	return nil
}

func parseIDParam(w http.ResponseWriter, r *http.Request, key string) (int64, bool) {
	raw := strings.TrimSpace(r.PathValue(key))
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		writeErr(w, http.StatusBadRequest, "invalid_id", "invalid path id")
		return 0, false
	}
	return id, true
}

func (a *API) currentUser(w http.ResponseWriter, r *http.Request) (domain.User, bool) {
	cookie, err := r.Cookie(sessionCookieName)
	if err != nil || strings.TrimSpace(cookie.Value) == "" {
		writeErr(w, http.StatusUnauthorized, "unauthorized", "login required")
		return domain.User{}, false
	}
	digest, err := auth.HashToken(cookie.Value)
	if err != nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized", "invalid session")
		return domain.User{}, false
	}
	u, err := a.Store.UserBySessionToken(r.Context(), digest)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			writeErr(w, http.StatusUnauthorized, "unauthorized", "session expired")
			return domain.User{}, false
		}
		writeDomainErr(w, r, err)
		return domain.User{}, false
	}
	return u, true
}

func (a *API) requireMerchantShop(w http.ResponseWriter, r *http.Request) (domain.User, int64, bool) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return domain.User{}, 0, false
	}
	if u.Role != domain.RoleMerchant || u.ShopID == nil || *u.ShopID <= 0 {
		writeErr(w, http.StatusForbidden, "forbidden", "merchant shop access required")
		return domain.User{}, 0, false
	}
	return u, *u.ShopID, true
}

func (a *API) requirePlatformAdmin(w http.ResponseWriter, r *http.Request) (domain.User, bool) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return domain.User{}, false
	}
	if u.Role != domain.RolePlatformAdmin {
		writeErr(w, http.StatusForbidden, "forbidden", "platform admin access required")
		return domain.User{}, false
	}
	return u, true
}

func (a *API) startSession(w http.ResponseWriter, r *http.Request, u domain.User) {
	plain, digest, err := auth.NewToken()
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	if err := a.Store.InsertSession(r.Context(), u.ID, digest, time.Now().Add(14*24*time.Hour)); err != nil {
		writeDomainErr(w, r, err)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    plain,
		Path:     "/",
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   14 * 24 * 3600,
		Secure:   a.SecureCookies,
	})
	writeJSON(w, http.StatusOK, u)
}

// Register creates a buyer account and opens an HTTP session.
func (a *API) Register(w http.ResponseWriter, r *http.Request) {
	var body struct {
		LoginName   string `json:"loginName"`
		Password    string `json:"password"`
		DisplayName string `json:"displayName"`
		Phone       string `json:"phone"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	login := strings.TrimSpace(body.LoginName)
	if len(login) < 3 || len(login) > 40 {
		writeErr(w, http.StatusBadRequest, "invalid_login", "loginName must be 3 to 40 chars")
		return
	}
	hash, err := auth.HashPassword(body.Password)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_password", "password must be 8 to 72 chars")
		return
	}
	u, err := a.Store.CreateUser(r.Context(), login, hash, domain.RoleBuyer, strings.TrimSpace(body.DisplayName), strings.TrimSpace(body.Phone))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	a.startSession(w, r, u)
}

// Login authenticates an account and sets the session cookie.
func (a *API) Login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		LoginName string `json:"loginName"`
		Password  string `json:"password"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	u, err := a.Store.UserByLogin(r.Context(), strings.TrimSpace(body.LoginName))
	if errors.Is(err, domain.ErrNotFound) {
		auth.CheckPassword(dummyHash(), body.Password)
		writeErr(w, http.StatusUnauthorized, "login_failed", "invalid credentials")
		return
	}
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	if !u.IsEnabled || !auth.CheckPassword(u.PasswordHash, body.Password) {
		writeErr(w, http.StatusUnauthorized, "login_failed", "invalid credentials")
		return
	}
	a.startSession(w, r, u)
}

// Logout revokes the current session.
func (a *API) Logout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(sessionCookieName); err == nil && cookie.Value != "" {
		if digest, err := auth.HashToken(cookie.Value); err == nil {
			_ = a.Store.DeleteSession(r.Context(), digest)
		}
	}
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookieName, Value: "", Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, MaxAge: -1, Secure: a.SecureCookies,
	})
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// Me returns the currently authenticated user profile.
func (a *API) Me(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, u)
}

// ListAddresses returns the buyer's saved shipping addresses.
func (a *API) ListAddresses(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	addrs, err := a.Store.ListAddresses(r.Context(), u.ID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": addrs})
}

// CreateAddress saves a new shipping address for the buyer.
func (a *API) CreateAddress(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	var body struct {
		Recipient string `json:"recipient"`
		Phone     string `json:"phone"`
		Province  string `json:"province"`
		City      string `json:"city"`
		Detail    string `json:"detail"`
		IsDefault bool   `json:"isDefault"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if strings.TrimSpace(body.Recipient) == "" || strings.TrimSpace(body.Phone) == "" || strings.TrimSpace(body.Detail) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "recipient, phone, and detail are required")
		return
	}
	addr, err := a.Store.CreateAddress(r.Context(), u.ID, strings.TrimSpace(body.Recipient), strings.TrimSpace(body.Phone),
		strings.TrimSpace(body.Province), strings.TrimSpace(body.City), strings.TrimSpace(body.Detail), body.IsDefault)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, addr)
}

// DeleteAddress deletes one shipping address belonging to the buyer.
func (a *API) DeleteAddress(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	addrID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	if err := a.Store.DeleteAddress(r.Context(), u.ID, addrID); err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func hashPayload(v any) string {
	raw, _ := json.Marshal(v)
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}
