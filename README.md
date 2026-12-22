# AI-built web-data tools that run locally

Install a maintained tool, call it once, or run it as a bounded scrape. Klura keeps execution, browser sessions, and output on your machine. There is no klura account, hosted runner, or per-run klura fee.

```text
search → inspect → install → call once or run a bounded scrape
```

```bash
npm install -g @klura/runtime

klura search repositories
klura show github.search_repositories
klura install github
klura run github.search_repositories --input '{"query":"web scraping"}' --output repositories.ndjson
```

`call` returns one typed, verified result. `run` uses the same capability as a finite collection job: it has declared item, page, request, timeout, and output limits; it can be detached, inspected, cancelled, and explicitly resumed. A successful HTTP response or an empty page is not automatically success: each tool declares the structural outcomes that are valid for that capability.

## Catalog

| Site | Capability | What it returns | Bounded run |
| --- | --- | --- | --- |
| IKEA | `ikea.search_products` | Product search results in any of 46 markets, chosen by country and language | Yes |
| GitHub | `github.search_repositories`, `github.get_repository`, `github.get_latest_release`, `github.list_releases`, `github.get_user` | Public repository search plus verified repository, release, and account metadata | Search and releases |
| Hacker News | `hackernews.search_stories`, `hackernews.browse_front_page`, `hackernews.get_story`, `hackernews.get_comment`, `hackernews.get_user` | Recent matching stories, rendered front-page collection, and verified story, comment, and user metadata | Search and front page |
| npm | `npm.search_packages`, `npm.get_latest_package`, `npm.get_weekly_downloads` | Public package search, latest-version metadata, and weekly downloads | Search only |
| Stack Overflow | `stackoverflow.search_questions`, `stackoverflow.list_question_answers`, `stackoverflow.get_question`, `stackoverflow.get_user` | Public question search, bounded answer collection, and verified question and user metadata | Search and answers |

Open a package directory under [`tools/`](tools/) to inspect its input/output contract, allowed origins, result verification, run limits, and sanitized fixtures. Public capabilities are the product surface; helper capabilities that implement pagination stay internal to their collection graph and cannot be installed or called directly.

## Free local use, including internal commercial use

The catalog and klura runtime are source-available under BUSL-1.1. Their Additional Use Grant permits production use on your own machine or inside your company, including ordinary internal commercial use. It does **not** permit offering klura to third parties as a hosted or managed service, exposing its functionality to third parties through an API, SDK, or other interface, operating a competing service, or selling/reselling access. See this repository's [license](LICENSE) and the [runtime license](https://github.com/klura-ai/klura/blob/main/runtime/LICENSE) for the controlling terms.

Target sites and networks may impose their own terms, access controls, rate limits, and costs. A maintained tool is not an SLA or a promise of unlimited collection.

## How releases work

The catalog is GitHub-hosted. Tool source is reviewed in this repository; after the maintainer clicks **Merge**, a protected workflow rebuilds, verifies, signs, and publishes the static registry. Users then explicitly choose a signed tool version with `klura install`. There is no automatic mutation of installed tools and no runtime telemetry in v1.

## Contributing a tool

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
9. Create the labels referenced by the issue forms: `tool-request`, `broken-tool`, `capability-request`, `needs-reproduction`, `accepted`, `building`, `released`, `declined-policy`, and `declined-scope`.

If a policy/workflow change is genuinely needed later, make it a separate maintainer-reviewed administration change. Its source-only check should fail by design; do not bundle it with a tool release or temporarily expose the signing secret to a pull-request workflow.

## Release status

The directories in this repository are reviewed source packages, not a registry release by themselves. A package becomes installable only after a compatible `@klura/runtime` version is published and the protected post-merge workflow has signed and deployed the static registry. Until then, source commits must not be presented as downloadable tool releases.
