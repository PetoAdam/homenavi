package auth

import (
	"crypto/sha256"
	"encoding/base64"
	"strings"
	"testing"

	clientsinfra "github.com/PetoAdam/homenavi/auth-service/internal/infra/clients"
)

func TestMobileGoogleCodeIsBoundToRedirectAndVerifier(t *testing.T) {
	store := newMemoryRefreshStore()
	service := newRefreshTestService(t, store)
	verifier := strings.Repeat("v", 64)
	digest := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(digest[:])

	state, err := service.GenerateMobileOAuthState(DefaultMobileRedirectURI, challenge)
	if err != nil {
		t.Fatalf("generate state: %v", err)
	}
	stateContext, err := service.ConsumeOAuthState(state)
	if err != nil || !stateContext.Mobile || stateContext.RedirectURI != DefaultMobileRedirectURI {
		t.Fatalf("consume state = %#v, %v", stateContext, err)
	}
	if _, err := service.ConsumeOAuthState(state); err == nil {
		t.Fatal("expected state replay to fail")
	}

	users := refreshTestUsers{user: &clientsinfra.User{ID: "user-1", Role: "resident"}}
	code, err := service.IssueMobileLoginCode("user-1", stateContext)
	if err != nil {
		t.Fatalf("issue code: %v", err)
	}
	if _, err := service.ExchangeMobileLoginCode(code, strings.Repeat("x", 64), DefaultMobileRedirectURI, users); err == nil {
		t.Fatal("expected wrong verifier to fail")
	}
	if _, err := service.ExchangeMobileLoginCode(code, verifier, DefaultMobileRedirectURI, users); err == nil {
		t.Fatal("expected consumed code to fail")
	}

	code, err = service.IssueMobileLoginCode("user-1", stateContext)
	if err != nil {
		t.Fatalf("issue second code: %v", err)
	}
	tokens, err := service.ExchangeMobileLoginCode(code, verifier, DefaultMobileRedirectURI, users)
	if err != nil || tokens.AccessToken == "" || tokens.RefreshToken == "" {
		t.Fatalf("exchange = %#v, %v", tokens, err)
	}
}

func TestMobileGoogleRejectsUnsafeRedirectsAndLegacyStateStaysWeb(t *testing.T) {
	store := newMemoryRefreshStore()
	service := newRefreshTestService(t, store)
	challenge := strings.Repeat("c", 43)
	for _, redirect := range []string{"https://evil.example/callback", "javascript:alert(1)", "homenavi://auth/callback?next=x"} {
		if _, err := service.GenerateMobileOAuthState(redirect, challenge); err == nil {
			t.Fatalf("expected %q to be rejected", redirect)
		}
	}
	state, err := service.GenerateOAuthState()
	if err != nil {
		t.Fatal(err)
	}
	stateContext, err := service.ConsumeOAuthState(state)
	if err != nil || stateContext.Mobile {
		t.Fatalf("web state = %#v, %v", stateContext, err)
	}
}

func TestMobileRedirectUsesConfiguredAllowlist(t *testing.T) {
	service := newRefreshTestService(t, newMemoryRefreshStore())
	service.config.MobileRedirectURIs = []string{"homenavi-test://auth/callback"}
	if !service.MobileRedirectAllowed("homenavi-test://auth/callback") {
		t.Fatal("configured callback should be allowed")
	}
	if service.MobileRedirectAllowed(DefaultMobileRedirectURI) {
		t.Fatal("default callback should not bypass configured allowlist")
	}
}

func TestMobileExchangeRejectsLockedUser(t *testing.T) {
	store := newMemoryRefreshStore()
	service := newRefreshTestService(t, store)
	verifier := strings.Repeat("v", 64)
	digest := sha256.Sum256([]byte(verifier))
	stateContext := OAuthStateContext{Mobile: true, RedirectURI: DefaultMobileRedirectURI, CodeChallenge: base64.RawURLEncoding.EncodeToString(digest[:])}
	code, err := service.IssueMobileLoginCode("user-1", stateContext)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.ExchangeMobileLoginCode(code, verifier, DefaultMobileRedirectURI, refreshTestUsers{user: &clientsinfra.User{ID: "user-1", LockoutEnabled: true}}); err == nil {
		t.Fatal("expected locked user to fail")
	}
}
