package auth

import (
	"net/http/httptest"
	"testing"
	"time"

	authdomain "github.com/PetoAdam/homenavi/auth-service/internal/auth"
)

func TestSetSessionCookiesUsesRemainingRefreshLifetime(t *testing.T) {
	recorder := httptest.NewRecorder()
	SetSessionCookies(recorder, httptest.NewRequest("POST", "/", nil), &authdomain.TokenPair{AccessToken: "access", RefreshToken: "refresh", RefreshTokenTTL: time.Hour})
	for _, cookie := range recorder.Result().Cookies() {
		if cookie.Name == RefreshTokenCookieName {
			if cookie.MaxAge != 3600 {
				t.Fatalf("refresh cookie max age = %d, want 3600", cookie.MaxAge)
			}
			return
		}
	}
	t.Fatal("refresh cookie missing")
}