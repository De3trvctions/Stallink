.PHONY: test vet build dev nacos-publish

test:
	go test -race -v ./...

vet:
	go vet ./...

build:
	go build ./cmd/stallink

dev:
	go run ./cmd/stallink -conf configs/local/stallink.yaml

nacos-publish:
	@set -eu; \
	: "$${STALLINK_NACOS_USERNAME:?set STALLINK_NACOS_USERNAME for local Nacos authentication}"; \
	: "$${STALLINK_NACOS_PASSWORD:?set STALLINK_NACOS_PASSWORD for local Nacos authentication}"; \
	token=$$(curl -fsS -X POST 'http://127.0.0.1:8848/nacos/v1/auth/login' \
	  --data-urlencode "username=$$STALLINK_NACOS_USERNAME" \
	  --data-urlencode "password=$$STALLINK_NACOS_PASSWORD" \
	  | python3 -c 'import json,sys; print(json.load(sys.stdin)["accessToken"])'); \
	curl -sS -X POST "http://127.0.0.1:8848/nacos/v1/console/namespaces" \
	  -H "accessToken: $$token" \
	  -d 'customNamespaceId=stallink&namespaceName=stallink&namespaceDesc=Stallink'; \
	echo; \
	curl -sS -X POST "http://127.0.0.1:8848/nacos/v1/cs/configs" \
	  -H "accessToken: $$token" \
	  --data-urlencode "dataId=stallink.yaml" \
	  --data-urlencode "group=DEFAULT_GROUP" \
	  --data-urlencode "tenant=stallink" \
	  --data-urlencode "type=yaml" \
	  --data-urlencode "content@configs/nacos/stallink.yaml"; \
	echo
