package retryhttp

import (
	"context"
	"net/http"
	"time"

	"github.com/hashicorp/go-retryablehttp"
)

func NewClient(timeout time.Duration) *http.Client {
	return WithTimeout(nil, timeout)
}

// WithTimeout builds a client with the same retry policy as NewClient but a
// different timeout, keeping the transport of base (a test server, a proxy).
// Both the outer client and the retryable round tripper get the new budget:
// setting only the outer one leaves the inner 15 s timeout in place, which is
// what silently cut long compare calls short.
func WithTimeout(base *http.Client, timeout time.Duration) *http.Client {
	var transport http.RoundTripper
	if base != nil {
		if rt, ok := base.Transport.(*retryablehttp.RoundTripper); ok && rt.Client != nil && rt.Client.HTTPClient != nil {
			transport = rt.Client.HTTPClient.Transport
		} else {
			transport = base.Transport
		}
	}
	rc := retryablehttp.NewClient()
	rc.Logger = nil
	rc.RetryMax = 2
	rc.RetryWaitMin = 200 * time.Millisecond
	rc.RetryWaitMax = 2 * time.Second
	rc.HTTPClient = &http.Client{Timeout: timeout, Transport: transport}
	rc.CheckRetry = func(ctx context.Context, resp *http.Response, err error) (bool, error) {
		if ctx.Err() != nil {
			return false, ctx.Err()
		}
		return err != nil && resp == nil, nil
	}
	client := rc.StandardClient()
	client.Timeout = timeout
	return client
}
