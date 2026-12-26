import type { CitationSegment, CitationSource } from "@/components/citations";
import type { AgentMessage, AgentSource, ReadResult } from "./agent-shared";

const CITATION = /\s*\[((?:workflow|run|ticket):[\w-]+)\]/g;
const CITATION_BEFORE_STOP =
  /((?:\s*\[(?:workflow|run|ticket):[\w-]+\])+)([.,;:!?]+)/g;
// The start of a citation that is still being written
const OPEN_CITATION = /\s*\[[a-z]*(?::[\w-]*)?$/;

// The first group stays with the sentence before, a line break does not
const SENTENCE_END = /([.!?] +)|()\n/g;
const OUTER_SPACES = /^ +| +$/g;

/** Everything the agent read in this chat, by citation */
export function collectSources(
  messages: AgentMessage[]
): Map<string, AgentSource> {
  const sources = new Map<string, AgentSource>();
  for (const part of messages.flatMap(({ parts }) => parts)) {
    const output = "output" in part ? (part.output as Partial<ReadResult>) : {};
    for (const source of output?.sources ?? []) {
      sources.set(source.cite, source);
    }
  }
  return sources;
}

/** The text without citations, for an answer that is still being written */
export function hideCitations(text: string): string {
  return text.replace(CITATION, "").replace(OPEN_CITATION, "");
}

function toCitationSource(source: AgentSource): CitationSource {
  return {
    title: source.title,
    site: source.kind,
    date: new Date(source.at).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }),
    url: source.url,
    quote: source.quote,
  };
}

/** Where the last sentence or line of the text starts */
function findLastSentence(text: string): number {
  const end = text.trimEnd().length;
  let start = 0;
  for (const match of text.matchAll(SENTENCE_END)) {
    if (match.index + match[0].length < end) {
      start = match.index + (match[1] ?? "").length;
    }
  }
  return start;
}

/** Splits an answer into the sentences that each citation is about */
export function parseCitations(
  text: string,
  known: Map<string, AgentSource>
): { segments: CitationSegment[]; sources: CitationSource[] } {
  const segments: CitationSegment[] = [];
  const cited: AgentSource[] = [];
  const ordered = text.trim().replace(CITATION_BEFORE_STOP, "$2$1");
  let start = 0;

  // Citations puts a space after each segment itself
  const push = (segment: CitationSegment) => {
    const trimmed = segment.text.replace(OUTER_SPACES, "");
    if (trimmed || segment.source || segment.ungrounded) {
      segments.push({ ...segment, text: trimmed });
    }
  };

  for (const match of ordered.matchAll(CITATION)) {
    const before = ordered.slice(start, match.index);
    const claimStart = findLastSentence(before);
    start = match.index + match[0].length;
    const source = known.get(match[1]);
    if (source && !cited.includes(source)) {
      cited.push(source);
    }
    push({ text: before.slice(0, claimStart) });
    push({
      text: before.slice(claimStart),
      ...(source
        ? { source: cited.indexOf(source) + 1 }
        : { ungrounded: true }),
    });
  }
  push({ text: ordered.slice(start) });
  return { segments, sources: cited.map(toCitationSource) };
}
