package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/PetoAdam/homenavi/auth-service/internal/errors"
	clientsinfra "github.com/PetoAdam/homenavi/auth-service/internal/infra/clients"
)

const (
	oauthStatePrefix          = "oauth_state:"
	mobileLoginCodePrefix     = "mobile_login_code:"
	mobileLoginCodeTTL        = 2 * time.Minute
	DefaultMobileRedirectURI  = "homenavi://auth/callback"
	mobileReadinessProbeKey   = "mobile_readiness_probe"
	mobileReadinessProbeValue = "ok"
)

var pkceValuePattern = regexp.MustCompile(`^[A-Za-z0-9._~-]{43,128}$`)

// OAuthStateContext identifies where a Google OAuth flow must complete.
type OAuthStateContext struct {
	Mobile        bool   `json:"mobile"`
	RedirectURI   string `json:"redirect_uri,omitempty"`
	CodeChallenge string `json:"code_challenge,omitempty"`
}

type mobileLoginCodeRecord struct {
	UserID        string `json:"user_id"`
	RedirectURI   string `json:"redirect_uri"`
	CodeChallenge string `json:"code_challenge"`
}

// GoogleOAuthEnabled reports whether the server has a usable Google OAuth client.
func (s *Service) GoogleOAuthEnabled() bool {
	return strings.TrimSpace(s.config.GoogleOAuthClientID) != "" &&
		strings.TrimSpace(s.config.GoogleOAuthClientSecret) != "" &&
		strings.TrimSpace(s.config.GoogleOAuthRedirectURL) != ""
}

// MobileRedirectAllowed reports whether redirectURI is an exact configured mobile callback.
func (s *Service) MobileRedirectAllowed(redirectURI string) bool {
	redirectURI = strings.TrimSpace(redirectURI)
	if !validMobileRedirectURI(redirectURI) {
		return false
	}
	allowed := s.config.MobileRedirectURIs
	if len(allowed) == 0 {
		allowed = []string{DefaultMobileRedirectURI}
	}
	for _, candidate := range allowed {
		if strings.TrimSpace(candidate) == redirectURI {
			return true
		}
	}
	return false
}

func validMobileRedirectURI(value string) bool {
	parsed, err := url.Parse(value)
	if err != nil || parsed.Scheme == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return false
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme == "https" {
		return parsed.Host != ""
	}
	if scheme == "http" || scheme == "javascript" || scheme == "data" || scheme == "file" || scheme == "ftp" {
		return false
	}
	return parsed.Host != "" || parsed.Path != ""
}

// GenerateMobileOAuthState stores an OAuth state bound to a mobile redirect and PKCE challenge.
func (s *Service) GenerateMobileOAuthState(redirectURI, codeChallenge string) (string, error) {
	redirectURI = strings.TrimSpace(redirectURI)
	codeChallenge = strings.TrimSpace(codeChallenge)
	if !s.MobileRedirectAllowed(redirectURI) {
		return "", errors.BadRequest("redirect_uri is not allowed")
	}
	if !pkceValuePattern.MatchString(codeChallenge) {
		return "", errors.BadRequest("code_challenge is invalid")
	}
	payload, err := json.Marshal(OAuthStateContext{Mobile: true, RedirectURI: redirectURI, CodeChallenge: codeChallenge})
	if err != nil {
		return "", errors.InternalServerError("encode OAuth state", err)
	}
	return s.storeOAuthState(string(payload))
}

func (s *Service) storeOAuthState(value string) (string, error) {
	if s.cacheStore == nil {
		return "", fmt.Errorf("session cache is not configured")
	}
	stateBytes := make([]byte, 32)
	if _, err := rand.Read(stateBytes); err != nil {
		return "", fmt.Errorf("failed to generate OAuth state: %v", err)
	}
	state := base64.URLEncoding.EncodeToString(stateBytes)
	if err := s.cacheStore.Set(context.Background(), oauthStatePrefix+state, value, 10*time.Minute); err != nil {
		return "", fmt.Errorf("failed to store OAuth state: %v", err)
	}
	return state, nil
}

// ConsumeOAuthState validates and deletes a web or mobile OAuth state.
func (s *Service) ConsumeOAuthState(state string) (OAuthStateContext, error) {
	if s.cacheStore == nil || strings.TrimSpace(state) == "" {
		return OAuthStateContext{}, errors.BadRequest("invalid or expired OAuth state")
	}
	value, err := s.cacheStore.GetDelete(context.Background(), oauthStatePrefix+state)
	if err != nil {
		return OAuthStateContext{}, errors.BadRequest("invalid or expired OAuth state")
	}
	if value == "valid" {
		return OAuthStateContext{}, nil
	}
	var stateContext OAuthStateContext
	if err := json.Unmarshal([]byte(value), &stateContext); err != nil || !stateContext.Mobile || !s.MobileRedirectAllowed(stateContext.RedirectURI) || !pkceValuePattern.MatchString(stateContext.CodeChallenge) {
		return OAuthStateContext{}, errors.BadRequest("invalid or expired OAuth state")
	}
	return stateContext, nil
}

// IssueMobileLoginCode creates a short-lived, single-use code for a completed mobile Google flow.
func (s *Service) IssueMobileLoginCode(userID string, stateContext OAuthStateContext) (string, error) {
	if s.cacheStore == nil || strings.TrimSpace(userID) == "" || !stateContext.Mobile {
		return "", errors.BadRequest("mobile login context is invalid")
	}
	codeBytes := make([]byte, 32)
	if _, err := rand.Read(codeBytes); err != nil {
		return "", errors.InternalServerError("generate mobile login code", err)
	}
	code := base64.RawURLEncoding.EncodeToString(codeBytes)
	payload, err := json.Marshal(mobileLoginCodeRecord{UserID: userID, RedirectURI: stateContext.RedirectURI, CodeChallenge: stateContext.CodeChallenge})
	if err != nil {
		return "", errors.InternalServerError("encode mobile login code", err)
	}
	if err := s.cacheStore.Set(context.Background(), mobileLoginCodeKey(code), string(payload), mobileLoginCodeTTL); err != nil {
		return "", errors.InternalServerError("store mobile login code", err)
	}
	return code, nil
}

// ExchangeMobileLoginCode consumes a mobile login code and returns a normal API session.
func (s *Service) ExchangeMobileLoginCode(code, codeVerifier, redirectURI string, users UserProvider) (*TokenPair, error) {
	if s.cacheStore == nil || users == nil || strings.TrimSpace(code) == "" || !pkceValuePattern.MatchString(codeVerifier) {
		return nil, errors.BadRequest("invalid mobile login code")
	}
	value, err := s.cacheStore.GetDelete(context.Background(), mobileLoginCodeKey(code))
	if err != nil {
		return nil, errors.BadRequest("invalid mobile login code")
	}
	var record mobileLoginCodeRecord
	if err := json.Unmarshal([]byte(value), &record); err != nil || record.UserID == "" {
		return nil, errors.BadRequest("invalid mobile login code")
	}
	digest := sha256.Sum256([]byte(codeVerifier))
	challenge := base64.RawURLEncoding.EncodeToString(digest[:])
	if subtle.ConstantTimeCompare([]byte(record.CodeChallenge), []byte(challenge)) != 1 || subtle.ConstantTimeCompare([]byte(record.RedirectURI), []byte(strings.TrimSpace(redirectURI))) != 1 {
		return nil, errors.BadRequest("invalid mobile login code")
	}
	user, err := users.GetUser(record.UserID)
	if err != nil || user == nil {
		return nil, errors.Unauthorized("user is unavailable")
	}
	if user.LockoutEnabled {
		return nil, errors.NewAppError(423, "account locked", nil).WithField("reason", ReasonAdminLock)
	}
	return s.IssueTokenPair(user)
}

// CheckMobileReadiness verifies the session store used by mobile sign-in is reachable.
func (s *Service) CheckMobileReadiness(ctx context.Context) error {
	if s.cacheStore == nil {
		return fmt.Errorf("session cache is not configured")
	}
	return s.cacheStore.Set(ctx, mobileReadinessProbeKey, mobileReadinessProbeValue, 10*time.Second)
}

func mobileLoginCodeKey(code string) string {
	digest := sha256.Sum256([]byte(code))
	return mobileLoginCodePrefix + hex.EncodeToString(digest[:])
}

var _ UserProvider = (*clientsinfra.UserClient)(nil)
