package oauth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	authdomain "github.com/PetoAdam/homenavi/auth-service/internal/auth"
	clientsinfra "github.com/PetoAdam/homenavi/auth-service/internal/infra/clients"
)

type fakeGoogleAuthService struct {
	validateCalled       bool
	exchangeCalled       bool
	issueTokenPairCalled bool
	mobileCodeCalled     bool
	stateContext         authdomain.OAuthStateContext
}

func (f *fakeGoogleAuthService) ConsumeOAuthState(state string) (authdomain.OAuthStateContext, error) {
	f.validateCalled = true
	return f.stateContext, nil
}

func (f *fakeGoogleAuthService) IssueMobileLoginCode(userID string, stateContext authdomain.OAuthStateContext) (string, error) {
	f.mobileCodeCalled = true
	return "mobile-code", nil
}

func (f *fakeGoogleAuthService) ExchangeGoogleOAuthCode(_ context.Context, code, redirectURI string) (*clientsinfra.GoogleUserInfo, error) {
	f.exchangeCalled = true
	return &clientsinfra.GoogleUserInfo{ID: "google-123", Email: "locked@example.com"}, nil
}

func (f *fakeGoogleAuthService) IssueTokenPair(user *clientsinfra.User) (*authdomain.TokenPair, error) {
	f.issueTokenPairCalled = true
	return &authdomain.TokenPair{AccessToken: "access", RefreshToken: "refresh"}, nil
}

type fakeGoogleUserService struct {
	userByEmail *clientsinfra.User
}

func (f *fakeGoogleUserService) GetUserByEmail(email string) (*clientsinfra.User, error) {
	return f.userByEmail, nil
}

func (f *fakeGoogleUserService) GetUserByGoogleID(googleID string) (*clientsinfra.User, error) {
	return nil, http.ErrNoLocation
}

func (f *fakeGoogleUserService) LinkGoogleID(userID, googleID string) error {
	return nil
}

func (f *fakeGoogleUserService) CreateGoogleUser(userInfo *clientsinfra.GoogleUserInfo) (*clientsinfra.User, error) {
	return nil, http.ErrNoLocation
}

func TestHandleOAuthGoogleCallback_BlocksLockedUser(t *testing.T) {
	authSvc := &fakeGoogleAuthService{}
	userSvc := &fakeGoogleUserService{userByEmail: &clientsinfra.User{ID: "u-1", Email: "locked@example.com", LockoutEnabled: true}}

	h := NewGoogleHandler(authSvc, userSvc)

	req := httptest.NewRequest(http.MethodGet, "/oauth/google/callback?code=abc&state=xyz", nil)
	rw := httptest.NewRecorder()
	h.HandleOAuthGoogleCallback(rw, req)

	if rw.Code != http.StatusTemporaryRedirect {
		t.Fatalf("expected %d got %d", http.StatusTemporaryRedirect, rw.Code)
	}
	loc := rw.Header().Get("Location")
	if loc != "/?error=account_locked&reason=admin_lock" {
		t.Fatalf("unexpected redirect location: %q", loc)
	}
	if !authSvc.validateCalled || !authSvc.exchangeCalled {
		t.Fatalf("expected oauth state validate + exchange to be called")
	}
	if authSvc.issueTokenPairCalled {
		t.Fatalf("did not expect tokens to be issued for locked user")
	}
}

func TestHandleOAuthGoogleCallback_MobileReturnsOneTimeCode(t *testing.T) {
	authSvc := &fakeGoogleAuthService{stateContext: authdomain.OAuthStateContext{Mobile: true, RedirectURI: "homenavi://auth/callback", CodeChallenge: "challenge"}}
	userSvc := &fakeGoogleUserService{userByEmail: &clientsinfra.User{ID: "u-1", Email: "user@example.com", GoogleID: "google-123"}}
	rw := httptest.NewRecorder()
	NewGoogleHandler(authSvc, userSvc).HandleOAuthGoogleCallback(rw, httptest.NewRequest(http.MethodGet, "/oauth/google/callback?code=abc&state=xyz", nil))
	if loc := rw.Header().Get("Location"); loc != "homenavi://auth/callback?code=mobile-code" {
		t.Fatalf("unexpected redirect location: %q", loc)
	}
	if !authSvc.mobileCodeCalled || authSvc.issueTokenPairCalled || len(rw.Result().Cookies()) != 0 {
		t.Fatal("mobile callback must return a one-time code without browser session cookies")
	}
}
