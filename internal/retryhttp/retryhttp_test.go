package retryhttp

import (
	"net/http"
	"testing"
	"time"

	"github.com/hashicorp/go-retryablehttp"
)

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
