# Deploying solar-system-planner

One image runs everything: the built SPA, the REST API, and the MCP server at
`/mcp`, all on port 3001. Data is a single SQLite file on a `ReadWriteOnce`
volume (one writer — the Deployment uses `replicas: 1` + `Recreate`).

## Image

CI (`.github/workflows/docker.yml`) publishes to
`ghcr.io/nullvar2000/solar-system-planner` (`latest`, per-sha, per-tag) on every
push to `main`. Releases: bump the package versions, then push a semver git tag
— `git tag v0.2.0 && git push origin v0.2.0` publishes `:0.2.0`, `:0.2` and
`:0` alongside the sha tag. Local build:

```sh
podman build -t solar-planner .
# smoke it:
podman run --rm -p 3001:3001 -v solar-data:/data solar-planner
curl localhost:3001/healthz
```

## Kubernetes

```sh
TOKEN=$(openssl rand -hex 24)
kubectl create secret generic solar-auth --from-literal=token="$TOKEN"
kubectl apply -f deploy/k8s.yaml
```

- **Auth**: with `SOLAR_AUTH_TOKEN` set, `/api/*` and `/mcp` require
  `Authorization: Bearer $TOKEN` (every method — reads included). Omit the
  secret (or the env block) for an open deployment. `/healthz` is always open.
- **Client token**: the browser gets its bearer token at *build* time — bake it
  with `VITE_API_TOKEN=$TOKEN pnpm build` (or a CI build arg) if the SPA should
  authenticate. **Without it, the served UI is a dead shell under auth**: every
  read and write 401s (the fetch stores swallow the errors, so the app just
  looks empty). Bake it whenever you enable the server token. The Dockerfile
  takes it as a build arg:
  `podman build --build-arg VITE_API_TOKEN=$TOKEN -t solar-planner .` — but
  **keep token-baked images private**: GHCR's `:latest` is built without it on
  purpose, and anyone who can pull an image can read its bundled token.
- **Ingress**: front the `solar` Service (port 80 → 3001) however your cluster
  does TLS; the app itself terminates nothing.
- **Seed** an empty DB: `kubectl exec deploy/solar -- pnpm seed`.

## MCP clients against the deployed endpoint

Point Streamable-HTTP MCP clients at `https://<host>/mcp` with an
`Authorization: Bearer $TOKEN` header. For OpenCode stdio, the spawned server
talks REST (not MCP): give it `SOLAR_API_BASE=https://<host>/api` plus
`SOLAR_AUTH_TOKEN=$TOKEN` in its env block.
