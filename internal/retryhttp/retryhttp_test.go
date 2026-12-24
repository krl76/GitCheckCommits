package retryhttp

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hashicorp/go-retryablehttp"
)

func TestNewClientRetriesTransportError(t *testing.T) {
	var attempts atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if attempts.Add(1) == 1 {
			if hj, ok := w.(http.Hijacker); ok {
				if conn, _, err := hj.Hijack(); err == nil {
					_ = conn.Close()
					return
				}
			}
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	}))
	defer srv.Close()
	client := NewClient(2 * time.Second)
	resp, err := client.Get(srv.URL)
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || attempts.Load() != 2 {
		t.Fatalf("status=%d attempts=%d, want 200 and 2", resp.StatusCode, attempts.Load())
	}
}

func TestNewClientDoesNotRetryHTTPStatus(t *testing.T) {
	var attempts atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		attempts.Add(1)
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()
	client := NewClient(2 * time.Second)
	resp, err := client.Get(srv.URL)
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusInternalServerError || attempts.Load() != 1 {
		t.Fatalf("status=%d attempts=%d, want 500 and 1", resp.StatusCode, attempts.Load())
	}
}

func TestWithTimeoutRaisesInnerTimeoutToo(t *testing.T) {
	c := WithTimeout(nil, 90*time.Second)
	if c.Timeout != 90*time.Second {
		t.Fatalf("outer timeout = %s, want 90s", c.Timeout)
	}
	rt, ok := c.Transport.(*retryablehttp.RoundTripper)
	if !ok || rt.Client == nil || rt.Client.HTTPClient == nil {
		t.Fatalf("transport is not a retryable round tripper: %T", c.Transport)
	}
	if rt.Client.HTTPClient.Timeout != 90*time.Second {
		t.Fatalf("inner timeout = %s, want 90s", rt.Client.HTTPClient.Timeout)
	}
}

func TestWithTimeoutKeepsBaseTransport(t *testing.T) {
	base := &http.Client{Transport: &http.Transport{MaxIdleConns: 7}}
	c := WithTimeout(base, 30*time.Second)
	rt := c.Transport.(*retryablehttp.RoundTripper)
	tr, ok := rt.Client.HTTPClient.Transport.(*http.Transport)
	if !ok || tr.MaxIdleConns != 7 {
		t.Fatalf("base transport was dropped: %#v", rt.Client.HTTPClient.Transport)
	}
}
