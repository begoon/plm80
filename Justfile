default:
    @just --list

ci:
    bun install --frozen-lockfile
    bun run typecheck
    bun test

# Compile docs/examples/greeting.plm and run it under the rk86 emulator
demo:
    mkdir -p build
    bun run src/cli.ts docs/examples/greeting.plm --org 0 --stack 76CFh -o build/demo.asm
    bunx asm8080 build/demo.asm -o build
    bunx rk86 --exit-halt build/demo.bin

# Compile, assemble, and run docs/examples/<NAME>.plm under rk86
run NAME:
    mkdir -p build
    bun run src/cli.ts docs/examples/{{ NAME }}.plm --org 0 --stack 76CFh -o build/{{ NAME }}.asm
    bunx asm8080 build/{{ NAME }}.asm -o build
    bunx rk86 --exit-halt build/{{ NAME }}.bin

# plm80 is published to npm by .github/workflows/publish.yml when a vX.Y.Z tag
# is pushed on main; see RELEASING.md.

# Run the checks and set the next version: `just bump` or `just bump minor`
bump part="patch": ci
    npm version {{ part }} --no-git-tag-version

# Tag the current version and push the tag, which publishes it
tag:
    git tag "v$(node -p 'require("./package.json").version')"
    git push origin "v$(node -p 'require("./package.json").version')"

# Build the browser playground bundle
build-playground:
    bun run build:playground

# Serve the playground at http://localhost:8733
serve-playground: build-playground
    cd docs && python3 -m http.server 8733
