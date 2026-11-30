.PHONY: test vet build dev nacos-publish compose web web-build

test vet build dev nacos-publish:
	$(MAKE) -C server $@

compose:
	docker compose up -d

web:
	cd web && npm run dev

web-build:
	cd web && npm run build
