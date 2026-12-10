import { build } from "esbuild";

await build({
  entryPoints: {main:"src/main.ts", "chat-plugin/main":"src/chat-plugin.ts"},
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/state", "@codemirror/view"],
  platform: "node",
  format: "cjs",
  target: "es2022",
  outdir: ".",
  sourcemap: process.argv[2] === "production" ? false : "inline",
  logLevel: "info",
});
