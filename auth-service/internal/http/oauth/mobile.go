package oauth

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	authdomain "github.com/PetoAdam/homenavi/auth-service/internal/auth"
	apperrors "github.com/PetoAdam/homenavi/auth-service/internal/errors"
	authhandlers "github.com/PetoAdam/homenavi/auth-service/internal/http/auth"
)

const mobileBootstrapSchema = "homenavi.mobile.bootstrap.v1"
const mobileValidationSchema = "homenavi.mobile.validation.v1"

type mobileAuthService interface {
	GoogleOAuthEnabled() bool
	MobileRedirectAllowed(redirectURI string) bool
	GenerateMobileOAuthState(redirectURI, codeChallenge string) (string, error)
	GetGoogleAuthURL(state string) string
	ExchangeMobileLoginCode(code, codeVerifier, redirectURI string, users authdomain.UserProvider) (*authdomain.TokenPair, error)
	CheckMobileReadiness(ctx context.Context) error
}

// MobileConfig contains public metadata that a mobile app needs before sign-in.
type MobileConfig struct {
	InstallationID       string
	ServerName           string
	Version              string
	MinMobileAppVersion  string
	PublicURL            string
	SignupEnabled        bool
	PasswordResetEnabled bool
	LocalHTTPAllowed     bool
	LocalDiscovery       bool
}

// MobileHandler serves public mobile bootstrap and mobile-safe Google sign-in endpoints.
type MobileHandler struct {
	authService mobileAuthService
	users       authdomain.UserProvider
	config      MobileConfig
}

func NewMobileHandler(authService mobileAuthService, users authdomain.UserProvider, config MobileConfig) *MobileHandler {
	return &MobileHandler{authService: authService, users: users, config: config}
}

func (h *MobileHandler) canonicalURL(r *http.Request) (string, error) {
	if configured := strings.TrimRight(strings.TrimSpace(h.config.PublicURL), "/"); configured != "" {
		parsed, err := url.Parse(configured)
		if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
			return "", err
		}
		return parsed.String(), nil
	}
	return publicOriginForRequest(r)
}

func (h *MobileHandler) HandleBootstrap(w http.ResponseWriter, r *http.Request) {
	canonicalURL, err := h.canonicalURL(r)
	if err != nil || canonicalURL == "" {
		writeOAuthJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "public server URL is not configured"})
		return
	}
	googleEnabled := h.authService.GoogleOAuthEnabled()
	name := strings.TrimSpace(h.config.ServerName)
	if name == "" {
		name = "HomeNavi"
	}
	writeMobileJSON(w, http.StatusOK, "public, max-age=60", map[string]any{
		"schema": mobileBootstrapSchema,
		"server": map[string]any{
			"id":                     h.config.InstallationID,
			"name":                   name,
			"version":                h.config.Version,
			"api_version":            "1",
			"min_mobile_app_version": h.config.MinMobileAppVersion,
		},
		"origin": map[string]any{
			"canonical_url":      canonicalURL,
			"local_http_allowed": h.config.LocalHTTPAllowed,
		},
		"auth": map[string]any{
			"password": map[string]bool{
				"enabled":                true,
				"signup_enabled":         h.config.SignupEnabled,
				"password_reset_enabled": h.config.PasswordResetEnabled,
			},
			"google": map[string]any{
				"enabled":       googleEnabled,
				"start_path":    "/api/auth/oauth/google/mobile/start",
				"exchange_path": "/api/auth/oauth/google/mobile/exchange",
			},
			"two_factor":          map[string][]string{"methods": {"email", "totp"}},
			"mobile_session_mode": "native-cookie",
		},
		"features": map[string]bool{
			"local_discovery":         h.config.LocalDiscovery,
			"dashboard_mobile_layout": true,
			"automation_manual_run":   true,
		},
	})
}

func (h *MobileHandler) HandleValidate(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	authStatus := "ok"
	status := http.StatusOK
	if err := h.authService.CheckMobileReadiness(ctx); err != nil {
		slog.Warn("mobile readiness check failed", "error", err)
		authStatus = "unavailable"
		status = http.StatusServiceUnavailable
	}
	writeMobileJSON(w, status, "no-store", map[string]any{
		"schema":     mobileValidationSchema,
		"ok":         status == http.StatusOK,
		"server_id":  h.config.InstallationID,
		"compatible": true,
		"checks": map[string]string{
			"gateway":          "ok",
			"auth":             authStatus,
			"mobile_bootstrap": "ok",
		},
	})
}

func (h *MobileHandler) HandleGoogleStart(w http.ResponseWriter, r *http.Request) {
	if !h.authService.GoogleOAuthEnabled() {
		writeOAuthJSON(w, http.StatusNotFound, map[string]string{"error": "google sign-in is not enabled"})
		return
	}
	query := r.URL.Query()
	redirectURI := strings.TrimSpace(query.Get("redirect_uri"))
	if !h.authService.MobileRedirectAllowed(redirectURI) {
		writeOAuthJSON(w, http.StatusBadRequest, map[string]string{"error": "redirect_uri is not allowed"})
		return
	}
	if query.Get("code_challenge_method") != "S256" {
		writeOAuthJSON(w, http.StatusBadRequest, map[string]string{"error": "code_challenge_method must be S256"})
		return
	}
	state, err := h.authService.GenerateMobileOAuthState(redirectURI, query.Get("code_challenge"))
	if err != nil {
		writeOAuthJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid mobile sign-in request"})
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, h.authService.GetGoogleAuthURL(state), http.StatusTemporaryRedirect)
}

type mobileGoogleExchangeRequest struct {
	Code         string `json:"code"`
	CodeVerifier string `json:"code_verifier"`
	RedirectURI  string `json:"redirect_uri"`
}

func (h *MobileHandler) HandleGoogleExchange(w http.ResponseWriter, r *http.Request) {
	var request mobileGoogleExchangeRequest
	decoder := json.NewDecoder(io.LimitReader(r.Body, 8<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&request); err != nil {
		writeOAuthJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}
	tokens, err := h.authService.ExchangeMobileLoginCode(request.Code, request.CodeVerifier, request.RedirectURI, h.users)
	if err != nil {
		status := http.StatusBadRequest
		message := "invalid mobile login code"
		if appErr, ok := err.(*apperrors.AppError); ok {
			if appErr.Code == http.StatusLocked || appErr.Code == http.StatusUnauthorized {
				status = appErr.Code
				message = appErr.Message
			}
		}
		writeOAuthJSON(w, status, map[string]string{"error": message})
		return
	}
	authhandlers.SetSessionCookies(w, r, tokens)
	w.Header().Set("Cache-Control", "no-store")
	writeOAuthJSON(w, http.StatusOK, map[string]bool{"success": true})
}

func writeMobileJSON(w http.ResponseWriter, status int, cacheControl string, payload any) {
	w.Header().Set("Cache-Control", cacheControl)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
