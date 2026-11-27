#!/usr/bin/env bun
// Usage: bun fetch.ts <youtube-url-or-id> [lang,lang]
// Prints video metadata + full transcript to stdout.
import { fetchTranscript } from "./transcript.ts";

const [url, langs] = process.argv.slice(2);
if (!url) {
  console.error("Usage: bun fetch.ts <youtube-url-or-id> [en,de]");
  process.exit(1);
}

try {
  const t = await fetchTranscript(url, langs?.split(",") ?? ["en"]);
  console.log(`Title: ${t.title}
Channel: ${t.channel}
Length: ${Math.round(t.lengthSeconds / 60)} min
Captions: ${t.language}${t.auto ? " (auto-generated)" : ""}

<transcript>
${t.text}
</transcript>`);
} catch (e) {
  console.error(`Error: ${(e as Error).message}`);
  process.exit(1);
}
