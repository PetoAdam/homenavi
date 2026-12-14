package oauth

import (
	"context"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	authdomain "github.com/PetoAdam/homenavi/auth-service/internal/auth"
	authhandlers "github.com/PetoAdam/homenavi/auth-service/internal/http/auth"
	clientsinfra "github.com/PetoAdam/homenavi/auth-service/internal/infra/clients"
)

type googleAuthService interface {
	ConsumeOAuthState(state string) (authdomain.OAuthStateContext, error)
	ExchangeGoogleOAuthCode(ctx context.Context, code, redirectURI string) (*clientsinfra.GoogleUserInfo, error)
	IssueTokenPair(user *clientsinfra.User) (*authdomain.TokenPair, error)
	IssueMobileLoginCode(userID string, stateContext authdomain.OAuthStateContext) (string, error)
}

type googleUserService interface {
	GetUserByEmail(email string) (*clientsinfra.User, error)
	GetUserByGoogleID(googleID string) (*clientsinfra.User, error)
	LinkGoogleID(userID, googleID string) error
	CreateGoogleUser(userInfo *clientsinfra.GoogleUserInfo) (*clientsinfra.User, error)
}

type GoogleHandler struct {
	authService googleAuthService
	userService googleUserService
}

func NewGoogleHandler(authService googleAuthService, userService googleUserService) *GoogleHandler {
	return &GoogleHandler{
		authService: authService,
		userService: userService,
	}
}

var _ googleUserService = (*clientsinfra.UserClient)(nil)

func redirectGoogleError(w http.ResponseWriter, r *http.Request, stateContext authdomain.OAuthStateContext, code, reason string) {
	values := url.Values{"error": {code}}
	if reason != "" {
		values.Set("reason", reason)
	}
	target := "/?" + values.Encode()
	if stateContext.Mobile {
		target = stateContext.RedirectURI + "?" + values.Encode()
	}
	http.Redirect(w, r, target, http.StatusTemporaryRedirect)
}

func (h *GoogleHandler) completeGoogleLogin(w http.ResponseWriter, r *http.Request, stateContext authdomain.OAuthStateContext, user *clientsinfra.User) {
	if user == nil {
		redirectGoogleError(w, r, stateContext, "token_failed", "")
		return
	}
	if user.LockoutEnabled {
		slog.Warn("oauth google blocked: account locked", "user_id", user.ID)
		redirectGoogleError(w, r, stateContext, "account_locked", authhandlers.ReasonAdminLock)
		return
	}
	if stateContext.Mobile {
		code, err := h.authService.IssueMobileLoginCode(user.ID, stateContext)
		if err != nil {
			redirectGoogleError(w, r, stateContext, "token_failed", "")
			return
		}
		http.Redirect(w, r, stateContext.RedirectURI+"?"+url.Values{"code": {code}}.Encode(), http.StatusTemporaryRedirect)
		return
	}
	tokens, err := h.authService.IssueTokenPair(user)
	if err != nil {
		redirectGoogleError(w, r, stateContext, "token_failed", "")
		return
	}
	authhandlers.SetSessionCookies(w, r, tokens)
	http.Redirect(w, r, "/", http.StatusTemporaryRedirect)
}

func (h *GoogleHandler) linkGoogleUser(userService googleUserService, user *clientsinfra.User, userInfo *clientsinfra.GoogleUserInfo) string {
	if user.LockoutEnabled {
		return ""
	}
	if user.GoogleID == "" {
		if err := userService.LinkGoogleID(user.ID, userInfo.ID); err != nil {
			slog.Error("oauth google link failure", "user_id", user.ID, "error", err)
			return "link_failed"
		}
		user.GoogleID = userInfo.ID
		slog.Info("oauth google linked google id", "google_id", userInfo.ID, "user_id", user.ID)
	} else if user.GoogleID != userInfo.ID {
		slog.Warn("oauth google email conflict", "existing_google_id", user.GoogleID, "incoming_google_id", userInfo.ID)
		return "email_conflict"
	}
	return ""
}

func (h *GoogleHandler) HandleOAuthGoogleCallback(w http.ResponseWriter, r *http.Request) {
	started := time.Now()
	code := r.URL.Query().Get("code")
	state := r.URL.Query().Get("state")
	stateContext, stateErr := h.authService.ConsumeOAuthState(state)
	if code == "" {
		if r.URL.Query().Get("error") != "" {
			redirectGoogleError(w, r, stateContext, "oauth_cancelled", "")
			return
		}
		redirectGoogleError(w, r, stateContext, "oauth_failed", "")
		return
	}
	if stateErr != nil {
		redirectGoogleError(w, r, authdomain.OAuthStateContext{}, "invalid_state", "")
		return
	}

	userInfo, err := h.authService.ExchangeGoogleOAuthCode(r.Context(), code, "/api/auth/oauth/google/callback")
	if err != nil {
		slog.Error("oauth google exchange failed", "error", err)
		redirectGoogleError(w, r, stateContext, "oauth_exchange_failed", "")
		return
	}

	userService := h.userService
	if client, ok := userService.(*clientsinfra.UserClient); ok {
		userService = client.WithContext(r.Context())
	}
	if user, err := userService.GetUserByEmail(userInfo.Email); err == nil && user != nil {
		if failure := h.linkGoogleUser(userService, user, userInfo); failure != "" {
			redirectGoogleError(w, r, stateContext, failure, "")
			return
		}
		h.completeGoogleLogin(w, r, stateContext, user)
		slog.Info("oauth google login completed", "user_id", user.ID, "mobile", stateContext.Mobile, "ms", time.Since(started).Milliseconds())
		return
	}
	if user, err := userService.GetUserByGoogleID(userInfo.ID); err == nil && user != nil {
		h.completeGoogleLogin(w, r, stateContext, user)
		return
	}

	user, err := userService.CreateGoogleUser(userInfo)
	if err != nil {
		slog.Error("oauth google create user failed", "error", err)
		redirectGoogleError(w, r, stateContext, "user_creation_failed", "")
		return
	}
	h.completeGoogleLogin(w, r, stateContext, user)
}
