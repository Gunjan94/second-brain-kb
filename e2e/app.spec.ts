import { expect, test, type Page } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { DOCX_PARAGRAPHS, PDF_PAGES, TXT_TEXT, makeDocx, makePdf } from "./fixtures";

const outDir = resolve("test-results");

function watchNetwork(page: Page) {
  const external: string[] = [];
  const errors: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (!/^(http:\/\/127\.0\.0\.1:5175|data:|blob:|about:)/.test(url)) external.push(url);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) errors.push(m.text());
  });
  return { external, errors };
}

async function addGeneratedFiles(page: Page) {
  await page.getByLabel("Tags for new items").fill("field-notes, generated");
  await page.getByTestId("file-input").setInputFiles([
    { name: "quokka-notes.txt", mimeType: "text/plain", buffer: Buffer.from(TXT_TEXT) },
    { name: "harbour-survey.pdf", mimeType: "application/pdf", buffer: makePdf(PDF_PAGES) },
    {
      name: "orchard-memo.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: await makeDocx(DOCX_PARAGRAPHS),
    },
  ]);
  await expect(page.getByRole("list", { name: "Recent imports" }).getByText(/Added/)).toHaveCount(3);
}

test("ingests TXT, PDF and DOCX, searches each and opens the cited source", async ({ page }) => {
  const net = watchNetwork(page);
  await page.goto("/");
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await addGeneratedFiles(page);
  await expect(page.getByTestId("doc-card")).toHaveCount(3);
  await expect(page.getByTestId("doc-card").filter({ hasText: "harbour survey" })).toContainText("3 pages");

  // TXT
  await page.getByLabel("Search your library").fill("quokkas burrows");
  const txtResult = page.getByTestId("result").first();
  await expect(txtResult).toContainText("quokka notes");
  await expect(txtResult.locator("mark").first()).toBeVisible();

  // PDF: page citation
  await page.getByLabel("Search your library").fill("seahorses reef");
  const pdfResult = page.getByTestId("result").first();
  await expect(pdfResult).toContainText("harbour survey");
  await expect(pdfResult).toContainText("harbour-survey.pdf");
  await expect(pdfResult.locator(".citation-line")).toContainText(/pp?\. 2/);
  await pdfResult.getByRole("button", { name: "Open source" }).click();
  const reader = page.getByTestId("reader");
  await expect(reader).toBeVisible();
  await expect(reader.getByTestId("citation")).toContainText(/p\. 2/);
  await expect(reader.getByTestId("citation")).toContainText("harbour-survey.pdf");
  await expect(reader.locator(".in-focus mark").filter({ hasText: /seahorse/i })).toHaveCount(1);
  await expect(reader.locator(".in-focus mark").filter({ hasText: /reef/i })).toHaveCount(1);
  await expect(reader.locator(".reader-text")).toContainText("Tidal measurements");
  await reader.getByRole("button", { name: "Whole document" }).click();
  await expect(reader.locator(".reader-text")).toContainText("Harbour Survey Report");
  await reader.getByRole("button", { name: "Close reader" }).click();
  await expect(reader).toHaveCount(0);

  // DOCX
  await page.getByLabel("Search your library").fill("heritage pears");
  await expect(page.getByTestId("result").first()).toContainText("orchard memo");
  await expect(page.getByTestId("result").first()).toContainText("field-notes");

  // Extractive panel is labelled as excerpts
  await expect(page.getByTestId("excerpts")).toContainText("not a generated answer");
  await expect(page.getByTestId("excerpts").locator("blockquote").first()).toContainText("heritage pears");

  // Unsupported file gives a readable error
  await page.getByTestId("file-input").setInputFiles({ name: "legacy.doc", mimeType: "application/msword", buffer: Buffer.from("x") });
  await expect(page.getByRole("list", { name: "Recent imports" })).toContainText("only TXT, Markdown, PDF and DOCX");

  expect(net.errors).toEqual([]);
  expect(net.external).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("sample library: ranked search, tag filter, source reader and confirmed removal", async ({ page }) => {
  const net = watchNetwork(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Load the sample library" }).click();
  await expect(page.getByTestId("doc-card")).toHaveCount(6);

  // tag filter narrows the overview
  await page.getByRole("button", { name: /^privacy/ }).click();
  await expect(page.getByTestId("doc-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear" }).first().click();
  await expect(page.getByTestId("doc-card")).toHaveCount(6);

  // ranked search with highlighted snippet and excerpts
  await page.getByLabel("Search your library").fill("forgetting curve spaced repetition");
  const first = page.getByTestId("result").first();
  await expect(first).toContainText("Spaced repetition and the forgetting curve");
  await expect(first.locator("mark").first()).toBeVisible();
  await expect(page.getByTestId("result-count")).toContainText("ranked by BM25");
  await expect(page.getByTestId("excerpts")).toContainText("Verbatim excerpts");

  // tag filter applies to search results
  await page.getByRole("button", { name: /^privacy/ }).click();
  await expect(page.getByTestId("result-count")).toContainText(/No passages matched|passage/);
  await expect(page.getByTestId("result").filter({ hasText: "Spaced repetition" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear" }).first().click();

  // open source: cited chunk with context
  await first.getByRole("button", { name: "Open source" }).click();
  const reader = page.getByTestId("reader");
  await expect(reader.getByTestId("citation")).toContainText("spaced-repetition.md");
  await expect(reader.getByTestId("citation")).toContainText(/chunk \d+ of \d+/);
  await expect(reader.locator(".in-focus")).not.toHaveCount(0);

  // removal needs confirmation
  await reader.getByRole("button", { name: "Remove document" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Remove \u201cSpaced repetition and the forgetting curve\u201d?");
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("Clear search").click();
  await expect(page.getByTestId("doc-card")).toHaveCount(6);
  await page.getByRole("button", { name: "Remove Spaced repetition and the forgetting curve" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove document" }).click();
  await expect(page.getByTestId("doc-card")).toHaveCount(5);
  // the notice appears only after the IndexedDB delete has finished
  await expect(page.getByTestId("toast")).toContainText("Document removed.");

  // persistence across reload (IndexedDB)
  await page.reload();
  await expect(page.getByTestId("doc-card")).toHaveCount(5);
  expect(net.errors).toEqual([]);
  expect(net.external).toEqual([]);
});

test("exports a search report and the library, then imports the library JSON", async ({ page }) => {
  await mkdir(outDir, { recursive: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Load the sample library" }).click();
  await expect(page.getByTestId("doc-card")).toHaveCount(6);

  // search report (standalone HTML)
  await page.getByLabel("Search your library").fill("orphan notes");
  const reportDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report (HTML)" }).click();
  const reportPath = resolve(outDir, "search-report.html");
  await (await reportDownload).saveAs(reportPath);
  const report = await readFile(reportPath, "utf-8");
  expect(report).toContain("&ldquo;orphan notes&rdquo;");
  expect(report).toContain("verbatim, not a generated answer");
  expect(report).toContain("<mark>");
  expect(report).not.toMatch(/<script/i);
  const reportPage = await page.context().newPage();
  await reportPage.goto(`file://${reportPath}`);
  await expect(reportPage.getByRole("heading", { name: /orphan notes/ })).toBeVisible();
  await reportPage.close();

  // library as HTML
  const htmlDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Library as HTML" }).click();
  const htmlPath = resolve(outDir, "library.html");
  await (await htmlDownload).saveAs(htmlPath);
  expect(await readFile(htmlPath, "utf-8")).toContain("Linking notes instead of filing them");

  // library JSON
  const jsonDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save library (JSON)" }).click();
  const jsonPath = resolve(outDir, "library.json");
  await (await jsonDownload).saveAs(jsonPath);
  const json = JSON.parse(await readFile(jsonPath, "utf-8"));
  expect(json.format).toBe("second-brain-kb.library");
  expect(json.documents).toHaveLength(6);

  // wipe via removals, then import into the empty library
  await page.getByLabel("Clear search").click();
  for (let i = 0; i < 6; i += 1) {
    await page.getByTestId("doc-card").first().getByRole("button", { name: /^Remove/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove document" }).click();
  }
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await page.getByTestId("import-input").setInputFiles(jsonPath);
  const importDialog = page.getByRole("dialog");
  await expect(importDialog).toContainText("6 new, 0 already in your library");
  await importDialog.getByRole("button", { name: "Merge into library" }).click();
  await expect(page.getByTestId("doc-card")).toHaveCount(6);

  // importing again merges nothing new
  await page.getByTestId("import-input").setInputFiles(jsonPath);
  await expect(page.getByRole("dialog")).toContainText("0 new, 6 already in your library");
  await page.getByRole("dialog").getByRole("button", { name: "Merge into library" }).click();
  await expect(page.getByTestId("toast")).toContainText("Merged 0 new documents");
  await expect(page.getByTestId("doc-card")).toHaveCount(6);

  // restored library is searchable after reload
  await page.reload();
  await page.getByLabel("Search your library").fill("local-first privacy");
  await expect(page.getByTestId("result").first()).toContainText("Local-first software principles");

  // a non-library file is rejected clearly
  await page.getByTestId("import-input").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
  await expect(page.getByTestId("toast")).toContainText("not a Second Brain KB library export");
});

test("storage panel states limits honestly", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("storage-panel").locator("summary").click();
  const panel = page.getByTestId("storage-panel");
  await expect(panel).toContainText("Nothing is uploaded");
  await expect(panel).toContainText("Clearing site data");
  await expect(panel).toContainText("The browser, not this app, sets the quota");
});

test("a query of only common words asks for a content word", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Load the sample library" }).click();
  await page.getByLabel("Search your library").fill("to be or not to be");
  await expect(page.getByTestId("result-count")).toHaveText("Only common words: add a content word");
  await expect(page.getByTestId("result")).toHaveCount(0);
});

test("shows the first 50 results and counts the rest", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("empty-state").waitFor();
  const files = Array.from({ length: 60 }, (_, i) => ({
    name: `herd-${i}.txt`,
    mimeType: "text/plain",
    buffer: Buffer.from(`Field note number ${i} says the zebra herd reached the watering hole.`),
  }));
  await page.getByTestId("file-input").setInputFiles(files);
  await expect(page.getByTestId("doc-card")).toHaveCount(60);
  await page.getByLabel("Search your library").fill("zebra");
  await expect(page.getByTestId("result-count")).toContainText("60 passages in 60 documents");
  await expect(page.getByTestId("result")).toHaveCount(50);
  await expect(page.getByTestId("more-results")).toContainText("10 more passages matched");
});

test("repairs damaged saved records instead of showing a blank page", async ({ page }) => {
  const net = watchNetwork(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Load the sample library" }).click();
  await expect(page.getByTestId("doc-card")).toHaveCount(6);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("second-brain-kb", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("documents", "readwrite");
          const store = tx.objectStore("documents");
          store.put({ id: "damaged-1", title: "Damaged notes", source: "x.txt", kind: "txt", text: "Marmots whistle at the ridge before the storm arrives." });
          store.put({ id: "damaged-2", title: "No text at all" });
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await expect(page.getByTestId("doc-card")).toHaveCount(7);
  await expect(page.getByTestId("toast")).toContainText("Some saved data was damaged");
  await page.getByLabel("Search your library").fill("marmots");
  await expect(page.getByTestId("result").first()).toContainText("Damaged notes");

  // the repair was saved: no notice on the next load
  await page.reload();
  await expect(page.getByTestId("doc-card")).toHaveCount(7);
  await expect(page.getByTestId("toast")).toHaveCount(0);
  expect(net.errors).toEqual([]);
});
