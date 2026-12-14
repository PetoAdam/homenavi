package oauth

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	authdomain "github.com/PetoAdam/homenavi/auth-service/internal/auth"
	clientsinfra "github.com/PetoAdam/homenavi/auth-service/internal/infra/clients"
)

type fakeMobileAuthService struct {
	googleEnabled bool
	readyErr      error
	exchangeErr   error
	state         string
}

func (f *fakeMobileAuthService) GoogleOAuthEnabled() bool { return f.googleEnabled }
func (f *fakeMobileAuthService) MobileRedirectAllowed(redirectURI string) bool {
	return redirectURI == authdomain.DefaultMobileRedirectURI
}
func (f *fakeMobileAuthService) GenerateMobileOAuthState(redirectURI, codeChallenge string) (string, error) {
	f.state = "state"
	return f.state, nil
}
func (f *fakeMobileAuthService) GetGoogleAuthURL(state string) string {
	return "https://accounts.google.test/auth?state=" + state
}
func (f *fakeMobileAuthService) ExchangeMobileLoginCode(code, codeVerifier, redirectURI string, users authdomain.UserProvider) (*authdomain.TokenPair, error) {
	if f.exchangeErr != nil {
		return nil, f.exchangeErr
	}
	return &authdomain.TokenPair{AccessToken: "access", RefreshToken: "refresh"}, nil
}
func (f *fakeMobileAuthService) CheckMobileReadiness(context.Context) error { return f.readyErr }

type fakeMobileUsers struct{}

func (fakeMobileUsers) GetUser(string) (*clientsinfra.User, error) { return nil, nil }

func TestMobileBootstrapPublishesPublicServerContract(t *testing.T) {
	handler := NewMobileHandler(&fakeMobileAuthService{googleEnabled: true}, fakeMobileUsers{}, MobileConfig{InstallationID: "install-1", ServerName: "Family home", Version: "1.2.3", MinMobileAppVersion: "1.0.0", PasswordResetEnabled: true})
	request := httptest.NewRequest(http.MethodGet, "/api/mobile/bootstrap", nil)
	request.Header.Set("X-Forwarded-Proto", "https")
	request.Header.Set("X-Forwarded-Host", "home.example.test")
	response := httptest.NewRecorder()
	handler.HandleBootstrap(response, request)

	if response.Code != http.StatusOK || response.Header().Get("Cache-Control") != "public, max-age=60" {
		t.Fatalf("status=%d cache=%q", response.Code, response.Header().Get("Cache-Control"))
	}
	body := response.Body.String()
	for _, forbidden := range []string{"secret", "client_secret", "redis", "postgres"} {
		if strings.Contains(strings.ToLower(body), forbidden) {
			t.Fatalf("bootstrap leaked %q: %s", forbidden, body)
		}
	}
	var payload struct {
		Schema string `json:"schema"`
		Server struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"server"`
		Origin struct {
			CanonicalURL string `json:"canonical_url"`
		} `json:"origin"`
		Auth struct {
			Google struct {
				Enabled bool `json:"enabled"`
			} `json:"google"`
		} `json:"auth"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if payload.Schema != mobileBootstrapSchema || payload.Server.ID != "install-1" || payload.Server.Name != "Family home" || payload.Origin.CanonicalURL != "https://home.example.test" || !payload.Auth.Google.Enabled {
		t.Fatalf("unexpected payload: %#v", payload)
	}
}

func TestMobileValidateReportsUnavailableWithoutInternalDetails(t *testing.T) {
	handler := NewMobileHandler(&fakeMobileAuthService{readyErr: errors.New("redis dial tcp 10.0.0.1")}, fakeMobileUsers{}, MobileConfig{InstallationID: "install-1"})
	response := httptest.NewRecorder()
	handler.HandleValidate(response, httptest.NewRequest(http.MethodGet, "/api/mobile/validate", nil))
	if response.Code != http.StatusServiceUnavailable || strings.Contains(response.Body.String(), "redis") || !strings.Contains(response.Body.String(), `"auth":"unavailable"`) {
		t.Fatalf("status=%d body=%s", response.Code, response.Body.String())
	}
}

func TestMobileGoogleStartAndExchange(t *testing.T) {
	service := &fakeMobileAuthService{googleEnabled: true}
	handler := NewMobileHandler(service, fakeMobileUsers{}, MobileConfig{})
	response := httptest.NewRecorder()
	handler.HandleGoogleStart(response, httptest.NewRequest(http.MethodGet, "/api/auth/oauth/google/mobile/start?redirect_uri=https%3A%2F%2Fevil.example&code_challenge_method=S256&code_challenge="+strings.Repeat("a", 43), nil))
	if response.Code != http.StatusBadRequest {
		t.Fatalf("unsafe redirect status=%d", response.Code)
	}
	response = httptest.NewRecorder()
	handler.HandleGoogleStart(response, httptest.NewRequest(http.MethodGet, "/api/auth/oauth/google/mobile/start?redirect_uri=homenavi%3A%2F%2Fauth%2Fcallback&code_challenge_method=S256&code_challenge="+strings.Repeat("a", 43), nil))
	if response.Code != http.StatusTemporaryRedirect || response.Header().Get("Location") != "https://accounts.google.test/auth?state=state" {
		t.Fatalf("start status=%d location=%q", response.Code, response.Header().Get("Location"))
	}

	response = httptest.NewRecorder()
	handler.HandleGoogleExchange(response, httptest.NewRequest(http.MethodPost, "/api/auth/oauth/google/mobile/exchange", strings.NewReader(`{"code":"code","code_verifier":"verifier","redirect_uri":"homenavi://auth/callback"}`)))
	if response.Code != http.StatusOK || len(response.Result().Cookies()) != 2 || strings.Contains(response.Body.String(), "access") {
		t.Fatalf("exchange status=%d cookies=%d body=%s", response.Code, len(response.Result().Cookies()), response.Body.String())
	}
}

func TestMobileGoogleStartRequiresConfiguredGoogle(t *testing.T) {
	response := httptest.NewRecorder()
	NewMobileHandler(&fakeMobileAuthService{}, fakeMobileUsers{}, MobileConfig{}).HandleGoogleStart(response, httptest.NewRequest(http.MethodGet, "/", nil))
	if response.Code != http.StatusNotFound {
		t.Fatalf("status=%d", response.Code)
	}
}
