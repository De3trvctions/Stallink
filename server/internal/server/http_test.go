package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/De3trvctions/Stallink/internal/service"
	khttp "github.com/go-kratos/kratos/v2/transport/http"
)

func TestPlatformAppearanceIsFixed(t *testing.T) {
	srv := NewHTTP("127.0.0.1:0", "stallink", &service.API{})
	const endpoint = "/api/platform/appearance"
	result := httptest.NewRecorder()
	srv.ServeHTTP(result, httptest.NewRequest(http.MethodGet, endpoint, nil))
	if result.Code != http.StatusOK || strings.TrimSpace(result.Body.String()) != `{"theme":"riso"}` {
		t.Fatalf("appearance = %d %s, want fixed riso theme", result.Code, result.Body)
	}

	result = httptest.NewRecorder()
	update := strings.NewReader(`{"theme":"classic"}`)
	srv.ServeHTTP(result, httptest.NewRequest(http.MethodPut, endpoint, update))
	if result.Code != http.StatusNotFound {
		t.Fatalf("appearance update returned %d, want 404: %s", result.Code, result.Body)
	}
}

func TestHTTPServerLimitsAndDeleteRoute(t *testing.T) {
	srv := NewHTTP("127.0.0.1:0", "stallink", &service.API{})
	if srv.ReadHeaderTimeout != readHeaderTimeout || srv.ReadTimeout != readTimeout || srv.IdleTimeout != idleTimeout {
		t.Fatalf("timeouts header=%s read=%s idle=%s", srv.ReadHeaderTimeout, srv.ReadTimeout, srv.IdleTimeout)
	}
	found := map[string]bool{}
	if err := srv.WalkRoute(func(info khttp.RouteInfo) error {
		if strings.Contains(info.Path, "/images/") {
			found[info.Method+" "+info.Path] = true
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	const imagePath = "/api/staff/goods/{goodID}/images/{imageID}"
	if !found["GET "+imagePath] || !found["DELETE "+imagePath] {
		t.Fatalf("image routes = %v", found)
	}
}
