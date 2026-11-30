// Package conf loads and validates startup and Nacos bootstrap configurations.
package conf

import (
	"fmt"
	"os"
	"strings"

	"github.com/De3trvctions/Stallink/internal/logging"
	"github.com/go-kratos/kratos/v2/config"
	"github.com/go-kratos/kratos/v2/config/file"
	"go.uber.org/zap"
)

// Startup points to the Nacos configuration server.
type Startup struct {
	Server Server `json:"server"`
	Nacos  Nacos  `json:"nacos"`
}

// Nacos describes connection and remote config coordinates.
type Nacos struct {
	Host      string       `json:"host"`
	Port      uint64       `json:"port"`
	Namespace string       `json:"namespace"`
	GroupName string       `json:"group_name"`
	Username  string       `json:"username"`
	Password  string       `json:"password"`
	LogDir    string       `json:"log_dir"`
	CacheDir  string       `json:"cache_dir"`
	LogLevel  string       `json:"log_level"`
	Remote    RemoteConfig `json:"remote_config"`
}

// RemoteConfig identifies a Nacos data ID and group.
type RemoteConfig struct {
	DataID string `json:"data_id"`
	Group  string `json:"group"`
}

// Bootstrap holds the runtime application configuration published in Nacos.
type Bootstrap struct {
	Server  Server         `json:"server"`
	Data    Data           `json:"data"`
	Auth    Auth           `json:"auth"`
	Redis   Redis          `json:"redis"`
	Orders  Orders         `json:"orders"`
	Logging logging.Config `json:"logging"`
}

// Server holds service metadata and HTTP bind settings.
type Server struct {
	Name    string `json:"name"`
	ID      string `json:"id"`
	Version string `json:"version"`
	HTTP    HTTP   `json:"http"`
}

// HTTP specifies the listen address.
type HTTP struct {
	Addr string `json:"addr"`
}

// Data holds database connection settings.
type Data struct {
	Database Database `json:"database"`
}

// Database holds the driver name and DSN.
type Database struct {
	Driver string `json:"driver"`
	Source string `json:"source"`
}

// Auth configures initial platform admin seeding and session cookies.
type Auth struct {
	PlatformAdminLogin    string `json:"platform_admin_login"`
	PlatformAdminPassword string `json:"platform_admin_password"`
	SecureCookies         bool   `json:"secure_cookies"`
}

// Redis configures Redis connection and feature-flag key.
type Redis struct {
	Addr     string `json:"addr"`
	Password string `json:"password"`
	DB       int    `json:"db"`
	Key      string `json:"key"`
}

// Orders configures idempotency and settlement behavior.
type Orders struct {
	RequireIdempotency bool `json:"require_idempotency"`
	SettleDelayDays    int  `json:"settle_delay_days"`
}

// LoadStartup loads and validates the local Nacos pointer file.
func LoadStartup(path string) (Startup, error) {
	c := config.New(config.WithSource(file.NewSource(path)))
	defer closeConfig(c)
	if err := c.Load(); err != nil {
		return Startup{}, fmt.Errorf("load startup file: %w", err)
	}
	var startup Startup
	if err := c.Scan(&startup); err != nil {
		return Startup{}, fmt.Errorf("scan startup file: %w", err)
	}
	startup.Nacos.Username = os.ExpandEnv(startup.Nacos.Username)
	startup.Nacos.Password = os.ExpandEnv(startup.Nacos.Password)
	if err := ValidateStartup(startup); err != nil {
		return Startup{}, err
	}
	return startup, nil
}

// ValidateStartup checks required Nacos coordinates.
func ValidateStartup(c Startup) error {
	if c.Nacos.Host == "" || c.Nacos.Port == 0 || c.Nacos.Remote.DataID == "" || c.Nacos.Remote.Group == "" {
		return fmt.Errorf("startup config: missing nacos host, port, data id, or group")
	}
	if (c.Nacos.Username == "") != (c.Nacos.Password == "") {
		return fmt.Errorf("startup config: nacos username and password must be set together")
	}
	return nil
}

// ResolveEnvironment expands environment variable placeholders in Bootstrap fields.
func (c *Bootstrap) ResolveEnvironment() {
	if c == nil {
		return
	}
	c.Data.Database.Source = os.ExpandEnv(c.Data.Database.Source)
	c.Auth.PlatformAdminPassword = os.ExpandEnv(c.Auth.PlatformAdminPassword)
	c.Redis.Password = os.ExpandEnv(c.Redis.Password)
}

// ValidateBootstrap verifies required runtime settings.
func ValidateBootstrap(c Bootstrap) error {
	if strings.TrimSpace(c.Server.Name) == "" || strings.TrimSpace(c.Server.HTTP.Addr) == "" {
		return fmt.Errorf("bootstrap: missing server.name or server.http.addr")
	}
	if c.Data.Database.Driver != "postgres" || strings.TrimSpace(c.Data.Database.Source) == "" {
		return fmt.Errorf("bootstrap: data.database.driver must be postgres and source is required")
	}
	if strings.TrimSpace(c.Auth.PlatformAdminLogin) == "" || len(c.Auth.PlatformAdminPassword) < 8 {
		return fmt.Errorf("bootstrap: platform admin login is required and password must be at least 8 characters")
	}
	return nil
}

func closeConfig(c config.Config) {
	if err := c.Close(); err != nil {
		logging.Error("close config", zap.Error(err))
	}
}
