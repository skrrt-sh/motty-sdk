# @mottyjs/cli

The `motty` command of the Motty SDK. It writes a starter motty, builds its bundle and deploys it
to the [Hub](https://motty.sh). It runs on Bun.

```sh
bunx @mottyjs/cli init my-motty
cd my-motty
bun install
bun motty login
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
- **`motty login`** signs you in in the browser and saves a deploy token for this machine in
  `~/.config/motty/credentials.json`, or under `XDG_CONFIG_HOME`, readable by you alone.
- **`motty logout`** revokes that token on the Hub and deletes it.

A deploy takes its token from `MOTTY_DEPLOY_TOKEN` when it is set, else from `motty login`, and
never from a flag. Bun reads `MOTTY_DEPLOY_TOKEN` from `.env` too. On your own machine run
`bun motty login` once in the project. The starter's `login` and `logout` scripts run the same
commands. Each install keeps a random tag beside the credentials and names its token after the
host and the tag, so a new login replaces only its own. For CI set
`MOTTY_DEPLOY_TOKEN` to a token from
[motty.sh/deploy-tokens](https://motty.sh/deploy-tokens). The Hub is `https://motty.sh`, or
`MOTTY_APP_ORIGIN`, or `--app`, and its API `https://api.motty.sh`, or `MOTTY_API_ORIGIN`, or
`--api`.

The first deploy under a name makes a draft. Write its listing, set a markup and list it at
[motty.sh/my-motties](https://motty.sh/my-motties).
