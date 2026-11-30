// Package cache wraps Redis runtime flags such as platform auto-approval.
package cache

import (
	"context"
	"errors"
	"time"

	"github.com/redis/go-redis/v9"
)

// ReviewSwitch stores the platform-wide product auto-approve toggle in Redis.
type ReviewSwitch struct {
	client *redis.Client
	key    string
}

// NewReviewSwitch constructs a Redis-backed auto-approve switch.
func NewReviewSwitch(addr, password string, db int, key string) *ReviewSwitch {
	if key == "" {
		key = "stallink:platform:auto_approve"
	}
	if addr == "" {
		return &ReviewSwitch{key: key}
	}
	client := redis.NewClient(&redis.Options{
		Addr:         addr,
		Password:     password,
		DB:           db,
		DialTimeout:  2 * time.Second,
		ReadTimeout:  2 * time.Second,
		WriteTimeout: 2 * time.Second,
	})
	return &ReviewSwitch{client: client, key: key}
}

// Enabled reports whether auto-approve is turned on (defaults to false if unset or Redis unavailable).
func (s *ReviewSwitch) Enabled(ctx context.Context) (bool, error) {
	if s == nil || s.client == nil {
		return false, nil
	}
	val, err := s.client.Get(ctx, s.key).Result()
	if errors.Is(err, redis.Nil) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return val == "1" || val == "true", nil
}

// Set persists the auto-approve flag in Redis.
func (s *ReviewSwitch) Set(ctx context.Context, enabled bool) error {
	if s == nil || s.client == nil {
		return nil
	}
	val := "0"
	if enabled {
		val = "1"
	}
	return s.client.Set(ctx, s.key, val, 0).Err()
}

// Close releases the underlying Redis connection pool.
func (s *ReviewSwitch) Close() error {
	if s == nil || s.client == nil {
		return nil
	}
	return s.client.Close()
}
