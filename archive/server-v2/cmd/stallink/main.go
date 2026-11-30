package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"reflect"
	"sync"
	"syscall"
	"time"

	"github.com/De3trvctions/Stallink/internal/auth"
	"github.com/De3trvctions/Stallink/internal/cache"
	"github.com/De3trvctions/Stallink/internal/conf"
	"github.com/De3trvctions/Stallink/internal/data"
	"github.com/De3trvctions/Stallink/internal/logging"
	"github.com/De3trvctions/Stallink/internal/nacos"
	"github.com/De3trvctions/Stallink/internal/server"
	"github.com/De3trvctions/Stallink/internal/service"
	"go.uber.org/zap"
)

func main() {
	os.Exit(runMain())
}

func runMain() int {
	logging.InitDefault()
	defer logging.Sync()

	flags := flag.NewFlagSet("stallink", flag.ContinueOnError)
	configPath := flags.String("conf", "configs/local/stallink.yaml", "local file locating Nacos")
	if err := flags.Parse(os.Args[1:]); err != nil {
		return 2
	}

	if err := serve(*configPath); err != nil {
		logging.Error("stallink stopped", zap.Error(err))
		return 1
	}
	return 0
}

func serve(configPath string) error {
	startup, err := conf.LoadStartup(configPath)
	if err != nil {
		return err
	}
	client, err := nacos.NewClient(startup.Nacos)
	if err != nil {
		return err
	}
	remote, err := nacos.Load(client, startup.Nacos.Remote)
	if err != nil {
		return err
	}
	defer func() { _ = remote.Close() }()

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	updates := make(chan conf.Bootstrap)
	go func() {
		for {
			bc, err := remote.Next()
			if ctx.Err() != nil {
				return
			}
			if err != nil {
				logging.Error("Nacos publication rejected", zap.Error(err))
				continue
			}
			select {
			case updates <- bc:
			case <-ctx.Done():
				return
			}
		}
	}()

	var mu sync.RWMutex
	var active *runtimeState
	var listener *http.Server
	var addr string
	failures := make(chan error, 1)

	defer func() {
		if listener != nil {
			shutdownCtx, done := context.WithTimeout(context.Background(), 5*time.Second)
			_ = listener.Shutdown(shutdownCtx)
			done()
		}
		mu.Lock()
		defer mu.Unlock()
		if active != nil {
			active.close()
		}
	}()

	apply := func(bc conf.Bootstrap) error {
		next, err := buildRuntime(ctx, bc)
		if err != nil {
			return err
		}
		if addr != bc.Server.HTTP.Addr {
			ln, err := net.Listen("tcp", bc.Server.HTTP.Addr)
			if err != nil {
				next.close()
				return err
			}
			prev := listener
			listener = next.transport
			listener.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				mu.RLock()
				h := active.handler
				mu.RUnlock()
				h.ServeHTTP(w, r)
			})
			addr = bc.Server.HTTP.Addr
			go func(srv *http.Server) {
				if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
					failures <- err
				}
			}(listener)
			if prev != nil {
				_ = prev.Shutdown(ctx)
			}
		}

		mu.Lock()
		prevRuntime := active
		active = next
		mu.Unlock()
		if prevRuntime != nil {
			prevRuntime.close()
		}
		logging.InfoContext(ctx, "applied marketplace runtime config", zap.String("addr", addr))
		return nil
	}

	current := remote.Bootstrap
	if err := apply(current); err != nil {
		return err
	}

	for {
		select {
		case <-ctx.Done():
			return nil
		case err := <-failures:
			return err
		case bc := <-updates:
			if reflect.DeepEqual(current, bc) {
				continue
			}
			if err := apply(bc); err != nil {
				logging.Error("rejected Nacos update; keeping previous config", zap.Error(err))
				continue
			}
			current = bc
		}
	}
}

type runtimeState struct {
	handler   http.Handler
	transport *http.Server
	close     func()
}

func buildRuntime(ctx context.Context, bc conf.Bootstrap) (*runtimeState, error) {
	logger, err := logging.New(bc.Logging, bc.Server.ID, bc.Server.Version)
	if err != nil {
		return nil, fmt.Errorf("init logger: %w", err)
	}
	logging.Set(logger)

	pool, err := data.NewPool(ctx, bc.Data.Database.Source)
	if err != nil {
		return nil, err
	}
	if err := data.Migrate(ctx, pool); err != nil {
		pool.Close()
		return nil, err
	}
	store := data.NewPGStore(pool)
	adminHash, err := auth.HashPassword(bc.Auth.PlatformAdminPassword)
	if err != nil {
		pool.Close()
		return nil, fmt.Errorf("hash platform admin password: %w", err)
	}
	if err := store.EnsurePlatformBootstrap(ctx, bc.Auth.PlatformAdminLogin, adminHash); err != nil {
		pool.Close()
		return nil, err
	}

	reviewSwitch := cache.NewReviewSwitch(bc.Redis.Addr, bc.Redis.Password, bc.Redis.DB, bc.Redis.Key)
	httpSrv := server.NewHTTP(bc.Server.HTTP.Addr, &service.API{
		Store:              store,
		ReviewSwitch:       reviewSwitch,
		SecureCookies:      bc.Auth.SecureCookies,
		RequireIdempotency: bc.Orders.RequireIdempotency,
		ServiceName:        bc.Server.Name,
	})

	return &runtimeState{
		handler:   httpSrv.Handler,
		transport: httpSrv.Server,
		close: func() {
			_ = reviewSwitch.Close()
			pool.Close()
			_ = logger.Sync()
		},
	}, nil
}
