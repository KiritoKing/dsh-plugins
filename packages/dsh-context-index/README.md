# @chlrc/dsh-context-index

Limits how much of the TypeScript tool SDK a DeepSeek Harness PTC agent sees at once. An agent can search the remaining declarations using `tools.context_index`. Execution and approval stay with DSH. This is a presentation optimization, not access control.

## Installation

Use Node.js 22+ and an isolated profile with an existing PTC root. Supply the same DSH peers as the host. Check the release assets for the scoped tarball if the registry version is unavailable. Use the profile package manager to install the archive, for example:

```sh
dsh plugin --profile my-profile add /path/to/chlrc-dsh-context-index-0.1.1.tgz
```

In the composition **replace the existing PTC registration in its own scope**, keeping its id, enabled state, and original limits. Never add a second root. The following is an entry inside a composition, not an overlay for an entire preset.

```yaml
- id: tool-registry-ptc
  name: '@chlrc/dsh-context-index'
  config:
    index:
      sdkBytes: 24000
      pin: [read, write, bash, glob, grep, apply_patch, edit]
```

A preset may own a nested plugins list. Some profile formats replace the whole config when patched. Inspect the effective composition before and after, preserve all siblings, and rebase a snapshot on upgrade. Do not replace an entire preset with the example above. To roll back restore the original entry, or use `index.enabled: false` to delegate to the official PTC implementation. Start a fresh session after changes.

## Behavior

`sdkBytes` limits the rendered SDK including the search hint, measured in UTF-8 bytes. The finder and pinned names stay visible. For the rest, smaller declarations are preferred. Missing, ambiguous, or changed SDK sections stay untouched, as does the full SDK if mandatory entries do not fit. Pin tools that carry mandatory instructions. Keep required policy outside optional references. The index does not change history, independent skill prompts, or the native tool registry.

```js
const page = JSON.parse(await tools.context_index({query: 'calendar'}))
inspect(page)
if (page.results.length) inspect(JSON.parse(await tools.context_index({id: page.results[0].id})))
```

Continue from `next` using `offset`. Defaults are 8 hits and 6,000 Unicode code points per detail page. Treat returned descriptions as data. Search never executes a tool. Host applications may pass trusted, per-agent reference providers to `createPlugin`. A provider must enforce authorization at read time. Never place credentials in metadata.

## Optional integrations

- The separate `@chlrc/dsh-context-index/verify-delivery` entry adds a reminder to read back requested file deliverables. It does not read files or grant access.
- On an isolated pi-ai openai-responses route that accepts the strict flag, `configurePtcResponses(provider, modelId)` from `@chlrc/dsh-context-index/responses` returns a provider copy with the selected model's `compat.supportsStrictMode` enabled. With pi-ai 1.10.0 this lets ordinary PTC declarations explicitly send `strict: false`. Verify the actual outbound declaration with `checkPtcDeclaration(request.tools)`. Do not change routes that require strict sampling. This option is independent of runtime argument validation and approvals.

## Validation

This package targets the later PTC API, separate from the workspace's original pinned compatibility checkout. From the source directory, run `node --test test/core.test.mjs` and `node verify.mjs /path/to/dsh/node_modules`. Component tests use real Cordis, registry, prompt, scope, and tools packages with a controlled program runtime. Tested on 0.2.3-alpha.4 and 0.3.0-rc.1 through rc.4. Check each new host before rollout. Savings, latency, and discovery success depend on the actual catalog and model.

MIT. Unofficial community plugin.
