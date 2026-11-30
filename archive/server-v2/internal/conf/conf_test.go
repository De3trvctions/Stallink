package conf

import "testing"

func TestValidateStartup(t *testing.T) {
	valid := Startup{
		Nacos: Nacos{
			Host:     "127.0.0.1",
			Port:     8848,
			Username: "nacos",
			Password: "secret",
			Remote:   RemoteConfig{DataID: "stallink.yaml", Group: "DEFAULT_GROUP"},
		},
	}
	if err := ValidateStartup(valid); err != nil {
		t.Fatalf("expected valid startup config, got %v", err)
	}

	invalidPair := valid
	invalidPair.Nacos.Password = ""
	if err := ValidateStartup(invalidPair); err == nil {
		t.Fatal("expected error when username is set without password")
	}
}

func TestValidateBootstrap(t *testing.T) {
	valid := Bootstrap{
		Server: Server{Name: "stallink", HTTP: HTTP{Addr: ":8080"}},
		Data:   Data{Database: Database{Driver: "postgres", Source: "postgres://postgres:pw@127.0.0.1:5432/stallink"}},
		Auth:   Auth{PlatformAdminLogin: "platform", PlatformAdminPassword: "password123"},
	}
	if err := ValidateBootstrap(valid); err != nil {
		t.Fatalf("expected valid bootstrap, got %v", err)
	}

	shortPw := valid
	shortPw.Auth.PlatformAdminPassword = "short"
	if err := ValidateBootstrap(shortPw); err == nil {
		t.Fatal("expected error for short admin password")
	}
}
