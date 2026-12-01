package httpapi

import (
	"fmt"
	"testing"
	"time"
)

func TestRateLimiterStaysBounded(t *testing.T) {
	rl := newRateLimiter(1, time.Hour)
	rl.maxBuckets = 3
	now := time.Now()

	for i := range 10 {
		rl.allow(fmt.Sprint(i), now)
		if len(rl.buckets) > rl.maxBuckets {
			t.Fatalf("bucket = %d, maksimal %d", len(rl.buckets), rl.maxBuckets)
		}
	}
}
