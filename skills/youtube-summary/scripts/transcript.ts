// Fetches a YouTube transcript (manual or auto-generated) without external tools.

type CaptionTrack = { baseUrl: string; languageCode: string; kind?: string; name?: { runs?: { text: string }[]; simpleText?: string } };

export type Transcript = { videoId: string; title: string; channel: string; lengthSeconds: number; language: string; auto: boolean; text: string };

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

export function parseVideoId(input: string): string {
  if (/^[\w-]{11}$/.test(input)) return input;
  const url = new URL(input);
  if (url.hostname === "youtu.be") return url.pathname.slice(1, 12);
  const v = url.searchParams.get("v");
  if (v) return v;
  const m = url.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{11})/);
  if (m) return m[1]!;
  throw new Error(`Cannot find a video ID in: ${input}`);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function pickTrack(tracks: CaptionTrack[], langs: string[]): CaptionTrack {
  for (const lang of langs) {
    const manual = tracks.find((t) => t.languageCode.startsWith(lang) && t.kind !== "asr");
    if (manual) return manual;
    const auto = tracks.find((t) => t.languageCode.startsWith(lang));
    if (auto) return auto;
  }
  return tracks.find((t) => t.kind !== "asr") ?? tracks[0]!;
}

export async function fetchTranscript(input: string, langs = ["en"]): Promise<Transcript> {
  const videoId = parseVideoId(input);

  const html = await (await fetch(`https://www.youtube.com/watch?v=${videoId}`, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en" } })).text();
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  if (!apiKey) throw new Error("Could not read YouTube page (blocked or consent wall?)");

  const res = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ context: { client: { clientName: "ANDROID", clientVersion: "20.10.38" } }, videoId }),
  });
  const player: any = await res.json();

  const status = player.playabilityStatus?.status;
  if (status && status !== "OK") throw new Error(`Video not playable: ${player.playabilityStatus?.reason ?? status}`);

  const tracks: CaptionTrack[] = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  if (tracks.length === 0) throw new Error("This video has no transcript.");

  const track = pickTrack(tracks, langs);
  const xml = await (await fetch(track.baseUrl.replace("&fmt=srv3", ""), { headers: { "User-Agent": UA } })).text();

  // Two possible formats: <text start dur>..</text> or srv3 <p t d><s>..</s></p>
  const chunks = [...xml.matchAll(/<(?:text|p)\b[^>]*>([\s\S]*?)<\/(?:text|p)>/g)]
    .map((m) => decodeEntities(decodeEntities(m[1]!).replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (chunks.length === 0) throw new Error("Transcript was empty.");

  const d = player.videoDetails ?? {};
  return {
    videoId,
    title: d.title ?? "",
    channel: d.author ?? "",
    lengthSeconds: Number(d.lengthSeconds ?? 0),
    language: track.languageCode,
    auto: track.kind === "asr",
    text: chunks.join(" "),
  };
}
