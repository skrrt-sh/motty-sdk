// The SDK's packages at the version of this command, all released together.
export function starter(name: string, version: string) {
  return {
    'package.json': `${JSON.stringify(
      {
        name,
        private: true,
        type: 'module',
        main: 'src/motty.ts',
        scripts: {
          dev: 'bun --watch src/serve.ts',
          test: 'bun test',
          build: 'motty build',
          deploy: 'motty deploy',
          login: 'motty login',
          logout: 'motty logout',
        },
        dependencies: {
          '@mottyjs/adapters': version,
          '@mottyjs/core': version,
          '@mottyjs/serve': version,
        },
        devDependencies: {
          '@mottyjs/cli': version,
          '@mottyjs/test': version,
          '@types/bun': 'latest',
        },
      },
      null,
      2,
    )}\n`,

    'src/motty.ts': `import { model, motty, retry } from "@mottyjs/core";

export const luna = model("openai/gpt-6-luna");
export const sol = model("openai/gpt-6.1-sol");

// A request with tools comes from an agent at work, so it gets the stronger model
export default motty({ name: "${name}" })
  .route(({ request }) => (request.tools.length === 0 ? "quick" : "standard"), {
    quick: ({ prompt }) => luna.complete(prompt),
    standard: ({ prompt }) => retry(sol, 2).complete(prompt),
  });
`,

    'src/serve.ts': `import { openai } from "@mottyjs/adapters/openai";
import { serve } from "@mottyjs/serve";
import motty from "./motty";

// Your own key pays for every call, so it listens on this machine alone.
// The limits are the Hub's.
export default {
  ...serve(motty, ({ OPENAI_KEY }) => ({
    models: [openai({ key: OPENAI_KEY })],
    limits: { duration: 600_000, calls: 50 },
  })),
  hostname: "127.0.0.1",
};
`,

    'test/motty.test.ts': `import { expect, test } from "bun:test";
import { fake, on, run } from "@mottyjs/test";
import motty, { luna } from "../src/motty";

test("a question without tools gets the quick model's answer", async () => {
  const { route, answer } = await run(
    motty,
    { text: "What does git stash do?" },
    { models: [fake(on(luna, "quick reply"))] },
  );

  expect(route).toBe("quick");
  expect(await answer.text()).toBe("quick reply");
});
`,

    'tsconfig.json': `${JSON.stringify(
      {
        compilerOptions: {
          lib: ['ESNext'],
          target: 'ESNext',
          module: 'Preserve',
          moduleDetection: 'force',
          types: ['bun'],
          allowImportingTsExtensions: true,
          verbatimModuleSyntax: true,
          noEmit: true,
          strict: true,
          skipLibCheck: true,
          noUncheckedIndexedAccess: true,
        },
      },
      null,
      2,
    )}\n`,

    '.gitignore': 'node_modules/\ndist/\n.env\n',

    'README.md': `# ${name}

A motty, a model made of code with the [Motty SDK](https://github.com/motty-sh/motty-sdk). A
question without tools goes to a quick model and any other request to a stronger one.

## Run it

\`\`\`sh
bun install
bun test
\`\`\`

Put your OpenAI key in \`.env\` as \`OPENAI_KEY\`, and \`bun run dev\` serves it on
http://127.0.0.1:3000 over the Chat Completions, Responses and Messages APIs.

## Deploy it to the Hub

\`\`\`sh
bun motty login
bun run deploy
\`\`\`

\`bun motty login\` signs you in in the browser and keeps a deploy token on this machine. For CI
set \`MOTTY_DEPLOY_TOKEN\` to a token from https://motty.sh/deploy-tokens instead.

The first deploy makes a draft. Write its listing, set a markup and list it at
https://motty.sh/my-motties. On the Hub a motty calls only the base models the Hub serves and
nothing else outside, and a request runs at most 10 minutes and 50 model calls.
`,
  };
}
