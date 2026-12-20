import { createDocument } from "./library";
import type { DocumentRecord } from "./types";

interface SampleSource {
  title: string;
  source: string;
  kind: "md" | "txt";
  tags: string[];
  text: string;
}

/** Original sample notes written for this project. They are not excerpts of any published work. */
export const SAMPLE_SOURCES: SampleSource[] = [
  {
    title: "Linking notes instead of filing them",
    source: "linking-notes.md",
    kind: "md",
    tags: ["note-taking", "method"],
    text: `# Linking notes instead of filing them

## Why folders fail

A folder forces every note to live in exactly one place. A note about spaced repetition could sit under learning, under memory, or under software, and whichever shelf you choose will be wrong on some later day. Links let a note belong to several lines of thought at once, and they cost almost nothing to add while the idea is still fresh.

## What a useful link looks like

A link is only worth keeping when you can say why the two notes belong together. Writing one sentence of explanation beside each link turns a list of connections into an argument. When you return months later, the sentence tells you what you were thinking, which the bare link never will.

Short, atomic notes make linking easier. If a note covers one claim, it can be connected to the three other notes that support, contradict or extend that claim. If it covers five claims, every link is ambiguous.

## Reviewing the web

Once a week, open the notes you touched and ask which ones still have no links. Orphan notes are not failures. They are prompts: either the note is not yet understood well enough to connect, or it is not worth keeping. Deleting an orphan after a calm review is a healthy habit, and a smaller collection is easier to search.
`,
  },
  {
    title: "Spaced repetition and the forgetting curve",
    source: "spaced-repetition.md",
    kind: "md",
    tags: ["learning", "memory", "method"],
    text: `# Spaced repetition and the forgetting curve

## The basic observation

Memory fades quickly after first exposure and more slowly after each successful recall. Reviewing a fact just before you would have forgotten it strengthens the memory far more than rereading it the same afternoon. This is the idea behind spaced repetition: schedule reviews at growing intervals, such as one day, three days, one week, then one month.

## Recall beats rereading

Trying to retrieve an answer from memory, even and especially when you fail, produces stronger learning than looking at the answer again. Flashcards work because they force retrieval. Highlighting a page feels productive but mostly trains recognition, which is a weaker skill than recall.

## Keeping cards small

A card should ask for one fact or one relationship. Cards that demand a paragraph are reviewed reluctantly and graded dishonestly. When a topic is large, split it into several cards and let the schedule handle the repetition.

## Limits

Spaced repetition suits stable facts such as vocabulary, formulas and definitions. It does little for judgment or skills that need practice with feedback. Treat it as one tool for the memorization part of learning, not as a complete study method.
`,
  },
  {
    title: "Reading a research paper in three passes",
    source: "three-pass-reading.md",
    kind: "md",
    tags: ["reading", "research", "method"],
    text: `# Reading a research paper in three passes

## First pass: orientation

Spend about ten minutes. Read the title, abstract, introduction and conclusions, then glance at the section headings and figures. At the end you should be able to say what category of paper this is, what problem it addresses, and whether it deserves more of your time. Many papers stop here, and that is a fine outcome.

## Second pass: the argument

Read the paper with care but skip the proofs and the fine detail. Mark the figures and tables that carry the main results. Write down in your own words what the authors claim and what evidence they offer for each claim. Note references you have not read that seem central.

## Third pass: reconstruction

To really understand a paper, try to rebuild it. Imagine you are the author facing the same problem, and work out the approach before checking theirs. Differences between your version and the paper show you the hidden assumptions and the weak points. This pass can take hours, so reserve it for the few papers that matter to your own work.

## Capturing what you learned

After each paper, write a short note: the claim, the evidence, what you doubt, and which of your existing notes it connects to. Include the full citation so the note can be traced back to its source.
`,
  },
  {
    title: "Writing to think",
    source: "writing-to-think.txt",
    kind: "txt",
    tags: ["writing", "method"],
    text: `Writing to think

Many people treat writing as the last step, a way to report conclusions that already exist. In practice the conclusions often do not exist until the writing is attempted. A vague feeling of understanding collapses the moment you try to explain it in complete sentences, and that collapse is useful information.

Start with a rough draft that no one will read. The goal is to find out what you believe, not to impress a reader. Write the claim you think you hold, then write the strongest objection to it. If you cannot state an objection, you probably have not understood the claim.

Evergreen notes follow the same logic. An evergreen note is written in your own words, states one idea, and is revised each time you learn something that changes it. The title is a full statement, such as "Orphan notes signal unfinished thinking", so that scanning titles feels like scanning a list of beliefs.

When a note grows past a screen, split it. When two notes keep needing each other, merge or link them. Over time the collection becomes a record of how your thinking changed, which is more valuable than a pile of saved articles.

Quotation has a place, but copy sparingly. A highlighted passage you never rephrase is storage, not understanding. Keep the quote, add the source and page, and write one sentence on why it matters to you.
`,
  },
  {
    title: "Local-first software principles",
    source: "local-first.md",
    kind: "md",
    tags: ["software", "privacy"],
    text: `# Local-first software principles

## Your data lives on your device

A local-first application keeps its primary copy of the data on the device where you use it. The application keeps working without a network connection, and the speed of the interface does not depend on a server far away. Servers, when present, are optional helpers for backup or sharing.

## Ownership and longevity

When documents are stored in open, simple formats, they outlive the application that created them. Plain text, Markdown and JSON can be read decades later with tools that do not exist yet. A private library should always be exportable in a form that another program can read.

## Privacy by architecture

If text never leaves the browser, there is no server breach that can expose it. This is a structural guarantee rather than a policy promise. It also has costs: the browser decides how much can be stored, clearing site data deletes the library, and a second device sees nothing until you move the data yourself.

## Honest trade-offs

Local-first design gives up automatic sync and large-scale indexing in exchange for privacy and speed on modest collections. A few thousand notes are comfortable. Millions of documents need different infrastructure.
`,
  },
  {
    title: "Project retrospective checklist",
    source: "retrospective-checklist.md",
    kind: "md",
    tags: ["projects", "method"],
    text: `# Project retrospective checklist

## Before the meeting

Collect the facts: the original goal, the dates, what shipped, what was cut. Ask each participant to write down two things that went well and two that did not, privately, before anyone speaks. Doing this first prevents the loudest voice from setting the story.

## During the meeting

Walk through the timeline and mark the moments where a decision changed the outcome. For each problem, ask what made it easy to happen, not who caused it. A useful retrospective is blameless: it asks what the system allowed.

## Decisions and follow-up

Leave with at most three actions, each with an owner and a date. Long lists are forgotten. Record the actions in the project notes and link the retrospective to the plan it reviews, so the next planning session can find it.

## Revisiting

Schedule a short check a month later. Ask whether the actions were completed and whether they helped. A retrospective that is never revisited becomes a ritual, and rituals are easy to skip.
`,
  },
];

export function buildSampleLibrary(now: string = new Date().toISOString()): DocumentRecord[] {
  return SAMPLE_SOURCES.map((s, i) =>
    createDocument({
      title: s.title,
      source: s.source,
      kind: "md" === s.kind ? "md" : "txt",
      text: s.text,
      tags: s.tags,
      // Stagger timestamps so the order is stable.
      now: new Date(Date.parse(now) + i * 1000).toISOString(),
    }),
  );
}
