package service

import "net/http"

// PlatformAppearance reports the fixed storefront style for existing clients.
func (a *API) PlatformAppearance(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]string{"theme": "riso"})
}
