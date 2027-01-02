check: lint typecheck test build

lint:
    bun run lint

typecheck:
    bun run typecheck

test:
    bun test

build:
    bun run build

format:
    bun run format:check
