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
| arXiv | `arxiv.get_paper_details`, `arxiv.search_papers`, `arxiv.list_category_recent` | Preprint search, recent submissions by category, and one paper's abstract and metadata | No |
| crates.io | `crates-io.get_crate_details`, `crates-io.search_crates`, `crates-io.list_crate_versions` | Rust crate search, crate metadata and published versions | No |
| Docker Hub | `docker-hub.search_images`, `docker-hub.list_image_tags`, `docker-hub.get_image_details` | Repository search, image details and tags | No |
| DuckDuckGo | `duckduckgo.search_web`, `duckduckgo.search_news`, `duckduckgo.get_instant_answer` | Web and news search results and instant answers | No |
| GitLab | `gitlab.search_projects`, `gitlab.get_project_details`, `gitlab.list_project_issues` | Public project search, project details and issues | No |
| Kjell & Company | `kjell.search_products`, `kjell.list_category_products`, `kjell.get_product_details` | Swedish electronics catalogue: search, categories and product details | No |
| Luma | `luma.get_event_details`, `luma.list_city_events` | Upcoming public events in a city and one event's details | No |
| MDN Web Docs | `mdn-web-docs.get_page_metadata`, `mdn-web-docs.list_page_links`, `mdn-web-docs.crawl_section`, `mdn-web-docs.get_page_content` | Documentation pages as clean text, with metadata, links and section listings | No |
| Open-Meteo | `open-meteo.get_historical_weather`, `open-meteo.get_forecast`, `open-meteo.search_locations` | Forecasts, historical daily weather and place-name geocoding | No |
| OpenStreetMap | `openstreetmap.search_places`, `openstreetmap.get_element_details`, `openstreetmap.list_nearby_features` | Place search, features near a coordinate and one element's tags | No |
| PubMed | `pubmed.search_articles`, `pubmed.list_related_articles`, `pubmed.get_article_details` | Citation search, one article's abstract and metadata, and related articles | No |
| PyPI | `pypi.get_package_details`, `pypi.list_package_releases` | Python package metadata and published releases | No |
| Remote OK | `remoteok.search_jobs`, `remoteok.list_recent_jobs`, `remoteok.get_job_details` | Remote job search, newest postings and one job | No |
| Sveriges riksdag | `riksdagen.list_member_documents`, `riksdagen.search_documents`, `riksdagen.get_document_details` | Swedish parliament documents: search, by member, and full document | No |
| RubyGems | `rubygems.search_gems`, `rubygems.get_gem_details`, `rubygems.list_gem_versions` | Ruby gem search, gem metadata and published versions | No |
| Statistics Sweden (SCB) | `scb.get_table_data`, `scb.list_subject_tables`, `scb.search_statistics` | Statistics Sweden: table search, subject areas and table data | No |
| SEC EDGAR | `sec-edgar.get_filing_details`, `sec-edgar.search_filings`, `sec-edgar.list_company_filings` | Full-text filing search, a company's filings and one filing's details | No |
| Steam | `steam.search_games`, `steam.get_game_details`, `steam.list_game_reviews` | Store search, game details and user reviews | No |
| Visit Stockholm | `visit-stockholm.get_event_details`, `visit-stockholm.list_events` | Stockholm events in a date range and one event's details | No |
| We Work Remotely | `weworkremotely.search_jobs`, `weworkremotely.get_job_details`, `weworkremotely.list_category_jobs` | Remote job search, category listings and one job | No |
| Wikipedia | `wikipedia.search_articles`, `wikipedia.get_article`, `wikipedia.list_article_links` | English article search, article content and outbound links | No |
| World Bank | `worldbank.list_country_indicators`, `worldbank.search_indicators`, `worldbank.get_indicator_series` | Indicator search and indicator values by country and year | No |
| Internet Archive | `archive-org.list_collection_items`, `archive-org.search_items`, `archive-org.get_item_details` | Item search, collection listings and one item's metadata | No |
| bioRxiv | `biorxiv.list_recent_preprints`, `biorxiv.search_preprints`, `biorxiv.get_preprint_details` | Preprint search, newest preprints and one preprint's details | No |
| Can I use | `caniuse.search_features`, `caniuse.list_feature_notes`, `caniuse.get_feature_support` | Feature search, browser support matrix and known issues | No |
| Codeberg | `codeberg.get_repository_details`, `codeberg.search_repositories`, `codeberg.list_repository_issues` | Repository search, repository details and issues | No |
| CVE (cve.org) | `cve-mitre.list_assigner_records`, `cve-mitre.search_records`, `cve-mitre.get_record_details` | CVE record search, records by assigner and one record | No |
| DOAJ | `doaj.search_articles`, `doaj.get_journal_details`, `doaj.list_journal_articles` | Open-access article search, journal details and journal articles | No |
| Figshare | `figshare.get_item_details`, `figshare.search_items`, `figshare.list_category_items` | Research output search, category listings and one item | No |
| GBIF | `gbif.search_species`, `gbif.get_species_details`, `gbif.list_species_occurrences` | Species search, taxon details and occurrences | No |
| HAL | `hal-science.get_document_details`, `hal-science.search_documents`, `hal-science.list_lab_documents` | Deposit search, deposits by laboratory and one document | No |
| Hex | `hex-pm.search_packages`, `hex-pm.get_package_details`, `hex-pm.list_package_releases` | Package search, package details and releases | No |
| iNaturalist | `inaturalist.search_taxa`, `inaturalist.get_taxon_details`, `inaturalist.list_taxon_observations` | Taxon search, taxon details and observations | No |
| Lever job boards | `lever.list_company_jobs`, `lever.get_job_details`, `lever.list_jobs_by_team` | A company board's open roles, roles by team and one posting | No |
| Lobsters | `lobsters.list_tag_stories`, `lobsters.get_story`, `lobsters.list_front_page` | Front page, stories by tag and one story with comments | No |
| npm (website) | `npmjs-org.list_package_dependents`, `npmjs-org.get_package_readme`, `npmjs-org.list_package_maintainers` | Package README, dependents and maintainers | No |
| NuGet | `nuget.list_package_versions`, `nuget.search_packages`, `nuget.get_package_details` | Package search, package details and versions | No |
| NVD | `nvd-nist.search_vulnerabilities`, `nvd-nist.get_vulnerability_details`, `nvd-nist.list_recent_vulnerabilities` | Vulnerability search, recent vulnerabilities and one CVE | No |
| OpenAlex | `openalex.get_work_details`, `openalex.search_works`, `openalex.list_author_works` | Work search, one work's details and works by author | No |
| Open Brewery DB | `openbrewerydb.search_breweries`, `openbrewerydb.list_city_breweries`, `openbrewerydb.get_brewery_details` | Brewery search, breweries by city and one brewery | No |
| Open Charge Map | `openchargemap.list_country_stations`, `openchargemap.search_stations`, `openchargemap.get_station_details` | Charging stations near a point, by country, and one station | No |
| Packagist | `packagist.search_packages`, `packagist.get_package_details`, `packagist.list_package_versions` | Package search, package details and versions | No |
| Read the Docs | `readthedocs.get_project_details`, `readthedocs.list_project_versions` | Project details and built versions | No |
| Rijksmuseum | `rijksmuseum.get_artwork_details`, `rijksmuseum.list_artist_artworks`, `rijksmuseum.search_artworks` | Artwork search, works by artist and one artwork | No |
| Stack Exchange | `stackexchange.search_questions`, `stackexchange.get_question`, `stackexchange.list_sites` | Question search on a chosen site, one question and the site list | No |
| Super User | `superuser.search_questions`, `superuser.get_question`, `superuser.list_tag_questions` | Question search, questions by tag and one question | No |
| USPTO patents | `uspto.search_patents`, `uspto.list_assignee_patents`, `uspto.get_patent_details` | Patent search, patents by assignee and one patent | No |
| Web Scraper test shop | `webscraper-io.list_products`, `webscraper-io.list_categories`, `webscraper-io.get_product`, `webscraper-io.list_product_reviews` | Practice shop categories, products and reviews | No |
| Wikisource | `wikisource.search_texts`, `wikisource.get_text_content`, `wikisource.list_author_texts` | Text search, texts by author and one text | No |
| Wikivoyage | `wikivoyage.list_region_destinations`, `wikivoyage.search_destinations`, `wikivoyage.get_destination_guide` | Destination search, destinations by region and one guide | No |
| Wiktionary | `wiktionary.search_entries`, `wiktionary.list_entry_translations`, `wiktionary.get_entry_details` | Entry search, definitions and translations | No |
| Bandcamp | `bandcamp.search_music`, `bandcamp.list_artist_releases`, `bandcamp.get_album_details` | Music search, an artist's releases and one album | No |
| Biltema | `biltema.list_category_products`, `biltema.get_product_details`, `biltema.search_products` | Product search, category listings and one product | No |
| CarWale | `carwale.get_car_variants` | A car model's variants and listed prices | No |
| CoinMarketCap | `coinmarketcap.list_top_coins`, `coinmarketcap.get_coin_details`, `coinmarketcap.list_coin_markets` | Top coins, one coin's details and its markets | No |
| Elgiganten | `elgiganten.find_stores` | Stores by town with addresses and opening hours | No |
| ESPN | `espn.get_scoreboard`, `espn.get_team_schedule`, `espn.get_standings` | Scoreboard, team schedule and standings | No |
| Finviz | `finviz.screen_stocks`, `finviz.list_ticker_news`, `finviz.get_quote` | Stock screener, one ticker's quote and headlines | No |
| Google Play | `google-play.search_apps`, `google-play.get_app_details`, `google-play.list_app_reviews` | App search, app details and user reviews | No |
| Indeed | `indeed.search_jobs`, `indeed.get_job` | Job search and one posting | No |
| Indie Hackers | `indiehackers.get_post_content`, `indiehackers.list_posts` | Recent posts and one post with comments | No |
| Letterboxd | `letterboxd.search_films`, `letterboxd.get_film_details`, `letterboxd.list_film_reviews` | Film search, film details and member reviews | No |
| Marca | `marca.list_team_news` | Recent headlines for one club | No |
| MarketWatch | `marketwatch.list_market_news` | Latest market headlines | No |
| OpenWeatherMap (website) | `openweathermap-org.get_city_weather`, `openweathermap-org.list_city_forecast`, `openweathermap-org.search_cities` | City search, current weather and forecast | No |
| Rightmove | `rightmove.search_properties` | Property listings by area | No |
| Rotten Tomatoes | `rottentomatoes.search_titles`, `rottentomatoes.get_title_scores` | Title search and one title's scores | No |
| Serious Eats | `seriouseats.search_recipes`, `seriouseats.get_recipe_details`, `seriouseats.get_article_content` | Recipe search, one recipe and one article | No |
| Sofascore | `sofascore.get_live_events`, `sofascore.get_match_details`, `sofascore.get_team_fixtures` | Live matches, one match and a team's fixtures | No |
| Stocktwits | `stocktwits.list_trending_symbols` | Trending symbols | No |
| Thomann | `thomann.get_product_details`, `thomann.search_products`, `thomann.list_category_products` | Product search, category listings and one product | No |
| Transfermarkt | `transfermarkt.search_players`, `transfermarkt.get_player_profile`, `transfermarkt.list_team_squad` | Player search, one player's profile and a club's squad | No |
| Tripadvisor | `tripadvisor.search_locations`, `tripadvisor.get_location_details` | Place search and one place's profile | No |
| WEBTOON | `webtoon.list_series_episodes` | A series' public episodes | No |
| Yahoo Finance | `yahoo-finance.get_company_profile`, `yahoo-finance.get_quote`, `yahoo-finance.list_ticker_news` | One ticker's quote, company profile and news | No |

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
  live-cases.json
  releases/<older-version>/package.source.json
  fixtures/
    <fixture-id>.json
```

`package.source.json` is the current stable package source. `registry.json` holds explicit human-reviewed catalog metadata and every released version's immutable source path, state, and runtime range. A version's source file is never edited after release; a new package version adds another source file and updates `stable_version` in the same pull request.

The pull-request workflow has no Pages or signing credential. It permits only a package's `registry.json`, `live-cases.json`, current or immutable release source, and direct JSON fixtures; workflow, package, script, policy, and arbitrary package-file changes fail the source-only check. It compiles every source through `@klura/runtime/factory-compiler`, runs its fixtures through the public consumer runtime, and verifies the unsigned static artifact. It then writes an exact machine-derived diff of permissions, origins, request budgets, browser resource rules, and collection run limits into the pull-request summary. After a maintainer merges, the protected workflow repeats those checks, creates the content-addressed package JSON files, signs only the RFC-8785 registry payload, and deploys GitHub Pages. The private key is supplied only to that protected workflow as `KLURA_REGISTRY_SIGNING_KEY`.

## New inputs

A fixture replays one recorded answer, so it cannot show that a tool ignores its input or only works for the example. `live-cases.json` therefore holds at least two different inputs per public capability. Each `input` is laid over the input of the capability's call fixture:

```json
{
  "capabilities": {
    "find_stores": {
      "cases": [
        { "input": { "town": "Malmö" }, "expect": "malmö" },
        { "input": { "town": "Umeå" }, "expect": "umeå" }
      ]
    }
  }
}
```

| Key | Meaning |
| --- | --- |
| `expect` | A regular expression, without regard to case, that a right answer matches. `{{today}}` is today's date in UTC. Parts of the answer that only repeat the input do not count. |
| `outcome` | The domain error this input must give, such as `item_not_found`. |
| `from` | Takes the inputs from what a listing of the same package holds now, for ids that do not last: `capability`, `input`, `take` (input name to field) and `expect` (a field, such as the title). |
| `single_case` | The reason a capability has only one input to try. |
| `always_empty` | Fields that are rightly 0 or empty in every answer, each with the reason. |

Before opening a pull request, call the changed packages with them:

```bash
npm run check:new-inputs -- <package-id>
```

It builds the packages in your working tree into a temporary local registry, calls the live sites, and fails when a call fails, an answer is empty or lacks the expected text, two inputs get the same answer, or a field is 0 or an empty text in every answer. It also names the inputs that no case changes. When everything holds up it writes a `checked` record to `live-cases.json`; commit it. The pull-request workflow refuses a changed package source without a record for exactly that source and those cases. It does not call the sites itself, because several of them refuse GitHub's runners, so the record is the contributor's word and not a proof.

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
