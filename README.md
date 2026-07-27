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

The pull-request workflow has no Pages or signing credential. It permits changes only under `tools/`, compiles every source through `@klura/runtime/factory-compiler`, and verifies the unsigned static artifact. It intentionally runs for every pull request: a pull request that also edits workflow, package, script, or policy files fails the source-only check rather than making a source release appear routine. After a maintainer merges, the protected workflow repeats those checks, creates the content-addressed package JSON files, signs only the RFC-8785 registry payload, and deploys GitHub Pages. The private key is supplied only to that protected workflow as `KLURA_REGISTRY_SIGNING_KEY`.

The registry's custom domain is `registry.klura.ai`. Before first deployment, configure GitHub Pages for this repository and add the DNS record required by GitHub for that domain. Generate the Ed25519 key on a trusted machine, put its private key in the protected repository secret, and compile its public key into a runtime release before publishing a package. Do not add a key file to this repository.

## First-release provisioning

This repository's workflows are not a substitute for GitHub repository policy. Complete these steps before adding the signing secret or accepting the first package PR:

1. Create `klura-ai/tools` and set its default branch to `main`.
2. Protect `main`: require pull requests, prohibit direct pushes and force pushes, and require the **Tool pull-request checks** status check. Do not grant a GitHub App or ordinary contributor permission to bypass it.
3. Require review from the actual release maintainer for `.github/**`, `scripts/**`, `package.json`, `package-lock.json`, and this README. Configure that rule using the maintainer's real GitHub account or team in repository settings; do not add a guessed CODEOWNERS identity to this repo.
4. Enable GitHub Pages with **GitHub Actions** as the source. Create the `github-pages` environment, require the same release maintainer to approve deployments, and limit access to the repository's protected `main` branch.
5. Configure `registry.klura.ai` as the Pages custom domain and complete GitHub's DNS verification. It must serve the Pages artifact directly; do not insert an HTTP redirect to `github.com` in the runtime artifact path.
6. Generate the Ed25519 signing key on a trusted machine. Store only its private material as the `KLURA_REGISTRY_SIGNING_KEY` secret on the protected `github-pages` environment. Compile the matching public key into the runtime before publishing that runtime version.
7. Publish the runtime release that contains `@klura/runtime/factory-compiler`, then deliberately update this repository's locked runtime dependency to that released version. The bootstrap lock references the prior public runtime and cannot build a first registry package until this step has happened.
8. Open the first source-only `tools/<package-id>/` PR. The merge is the sole ordinary maintainer action that publishes a package; release and signature work happen after that merge in the protected environment.

If a policy/workflow change is genuinely needed later, make it a separate maintainer-reviewed administration change. Its source-only check should fail by design; do not bundle it with a tool release or temporarily expose the signing secret to a pull-request workflow.

No tool has been added yet. The first package pull request should add one complete `tools/<package-id>/` directory and its fixtures.
