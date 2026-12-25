# Example tools

Small whole tools for [Eines de Butxaca](https://einesdebutxaca.cat). The app's
tool editor reads `index.json`, and starts from a copy of the one nearest to what
someone asked for, or takes only the parts it needs. You can do the same, by hand
or with your own agent.

Each folder is a complete tool with nothing outside it: zip what is inside
and it installs. Its `AGENTS.md` says how it is built.

## Adding one

Open a pull request with a folder and its entry in `index.json`:
`description` says what the tool does, `shows` what someone can learn from it
that the others do not show. Keep it small, and give it a `scenarios.json`
with what its rules must accept and refuse.

What is merged here ends up in people's tools and is read by the model that
edits them, so every pull request is read by a person first.

## Trying them

`node play/server.mjs` shows them at http://localhost:4180, as two people side
by side, on a stand-in for the app that keeps everything in memory.

## Testing them

`pnpm install`, then `test/run.sh` plays each as two people in both looks, with wrong
clocks, slow connections and writes that fail. An example you add needs its own
`test/<folder>.mjs`.
