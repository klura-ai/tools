# klura tools

The public, GitHub-hosted registry of maintained local klura read tools.

Each package lives at `tools/<package-id>/`:

```text
tools/<package-id>/
  registry.json
  package.source.json
  releases/<older-version>/package.source.json
  fixtures/
    <fixture-id>.json
```

`package.source.json` is the current stable package source. `registry.json` holds explicit human-reviewed catalog metadata and every released version's immutable source path, state, and runtime range. A version's source file is never edited after release; a new package version adds another source file and updates `stable_version` in the same pull request.

The pull-request workflow has no Pages or signing credential. It permits only a package's `registry.json`, current or immutable release source, and direct JSON fixtures; workflow, package, script, policy, and arbitrary package-file changes fail the source-only check. It compiles every source through `@klura/runtime/factory-compiler`, runs its fixtures through the public consumer runtime, and verifies the unsigned static artifact. It then writes an exact machine-derived diff of permissions, origins, request budgets, browser resource rules, and collection run limits into the pull-request summary. After a maintainer merges, the protected workflow repeats those checks, creates the content-addressed package JSON files, signs only the RFC-8785 registry payload, and deploys GitHub Pages. The private key is supplied only to that protected workflow as `KLURA_REGISTRY_SIGNING_KEY`.

## Fixtures

Every released capability needs a `call` fixture; every collection capability also needs a `run` fixture. Fixtures are direct files in `fixtures/` and must be sanitized: never put credentials, browser state, private account data, or authentication headers in them.

```json
{
  "fixture_schema_version": 1,
  "kind": "call",
  "version": "1.0.0",
  "capability": "lookup",
  "input": { "id": "example" },
  "responses": [
    {
      "strategy_id": "lookup_request",
      "response": {
        "status": 200,
        "headers": { "content-type": "application/json" },
        "media_type": "application/json",
        "body_kind": "json_object",
        "body": { "id": "example" },
        "target_requests": 1
      }
    }
  ],
  "expected": {
    "result": {
      "kind": "outcome",
      "outcome_id": "found",
      "outcome_class": "success",
      "case_id": "response_found",
      "data": { "id": "example" },
      "retry_after_ms": null,
      "attempts": 1
    }
  },
  "caller_bounds": null,
  "input_mode_id": null
}
```

Fixtures are strict. A `call` fixture must set both `caller_bounds` and `input_mode_id` to `null`; its expected value is the complete typed call result. A `run` fixture instead supplies a caller-bounds object, optional input mode, complete typed run result, and the complete committed item list. Each declared response must be consumed in order. The runtime evaluates the package's actual structural outcome contract; fixtures do not use response-text matching.

## Maintainer review

Open the **Tool pull-request checks** summary before merging. The `Tool permission review` table is the exact reviewed projection, rather than an LLM summary: request and navigation origins, origin traffic policies, browser egress rules, transport request templates, retries, timeouts, per-call limits, and collection policy are all compared leaf-by-leaf with the base branch. A normal tool release is then one human action: click **Merge**.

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

## Initial package

The repository's first package source is `tools/ikea/`: `ikea@1.0.0` provides an anonymous, read-only IKEA Sweden product search. It returns the first declared product-results page only (at most 24 products); it does not claim to enumerate the whole catalog.

The source becomes installable only after `@klura/runtime@0.6.3` is published and the protected post-merge Pages workflow signs and deploys the registry. A source commit by itself is not a public registry release.
