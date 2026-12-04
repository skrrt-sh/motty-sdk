# @mottyjs/cli

The `motty` command of the Motty SDK. It writes a starter motty, builds its bundle and deploys it
to the [Hub](https://motty.sh). It runs on Bun.

```sh
bunx @mottyjs/cli init my-motty
cd my-motty
bun install
bun run deploy
```

- **`motty init [folder]`** writes a starter into a new or empty folder and names the motty after
  it: a motty that routes between a quick and a stronger model, a serve file for running it with
  your own OpenAI key, a test, and the SDK packages at this version.
- **`motty build [entry]`** bundles `src/motty.ts`, or the entry given, into `dist/motty.js`, as
  the Hub takes it. It fails if the default export is not a motty, and warns when the bundle is
  over the 5 MiB the Hub takes.
- **`motty deploy [name]`** builds, then uploads `dist/motty.js` as `name`, by default the package
  name without its scope. `--no-build` uploads the bundle as it is.

The deploy token is read from `MOTTY_DEPLOY_TOKEN`, never from a flag, and Bun reads it from `.env`
too. Create one at [motty.sh/deploy-tokens](https://motty.sh/deploy-tokens). The Hub's API is
`https://api.motty.sh`, or `MOTTY_API_ORIGIN`, or `--api`.

The first deploy under a name makes a draft. Write its listing, set a markup and list it at
[motty.sh/my-motties](https://motty.sh/my-motties).
