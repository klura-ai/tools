# klura tools

The public, GitHub-hosted registry of maintained local klura read tools.

Each package lives at `tools/<package-id>/`:

```text
tools/<package-id>/
  registry.json
  package.source.json
  releases/<older-version>/package.source.json
```

`package.source.json` is the current stable package source. `registry.json` holds explicit human-reviewed catalog metadata and every released version's immutable source path, state, and runtime range. A version's source file is never edited after release; a new package version adds another source file and updates `stable_version` in the same pull request.

The pull-request workflow has no Pages or signing credential. It permits changes only under `tools/`, compiles every source through `@klura/runtime/factory-compiler`, and verifies the unsigned static artifact. After a maintainer merges, the protected workflow repeats those checks, creates the content-addressed package JSON files, signs only the RFC-8785 registry payload, and deploys GitHub Pages. The private key is supplied only to that protected workflow as `KLURA_REGISTRY_SIGNING_KEY`.

The registry's custom domain is `registry.klura.ai`. Before first deployment, configure GitHub Pages for this repository and add the DNS record required by GitHub for that domain. Generate the Ed25519 key on a trusted machine, put its private key in the protected repository secret, and compile its public key into a runtime release before publishing a package. Do not add a key file to this repository.

No tool has been added yet. The first package pull request should add one complete `tools/<package-id>/` directory and its fixtures.
