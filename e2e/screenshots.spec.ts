import { test } from "@playwright/test";
import { resolve } from "node:path";
import { DOCX_PARAGRAPHS, PDF_PAGES, TXT_TEXT, makeDocx, makePdf } from "./fixtures";

// Run with: npm run screenshots   (writes docs/screenshots/*.png)
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to regenerate docs/screenshots");

const dir = resolve("docs/screenshots");

async function settle(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Dismiss message" }).click({ timeout: 1000 }).catch(() => undefined);
  await page.evaluate(() => document.querySelector(".shelf")?.scrollTo(0, 0));
}

test("capture screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByTestId("empty-state").waitFor();
  await settle(page);
  await page.screenshot({ path: `${dir}/01-empty-shelf.png` });

  await page.getByRole("button", { name: "Load the sample library" }).click();
  await page.getByTestId("doc-card").first().waitFor();
  await page.getByLabel("Tags for new items").fill("generated");
  await page.getByTestId("file-input").setInputFiles([
    { name: "quokka-notes.txt", mimeType: "text/plain", buffer: Buffer.from(TXT_TEXT) },
    { name: "harbour-survey.pdf", mimeType: "application/pdf", buffer: makePdf(PDF_PAGES) },
    {
      name: "orchard-memo.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: await makeDocx(DOCX_PARAGRAPHS),
    },
  ]);
  await page.getByRole("list", { name: "Recent imports" }).getByText(/Added/).first().waitFor();
  await page.getByTestId("storage-panel").locator("summary").click();
  await settle(page);
  await page.screenshot({ path: `${dir}/02-library.png` });

  await page.getByLabel("Search your library").fill("spaced repetition forgetting curve");
  await page.getByTestId("result").first().waitFor();
  await settle(page);
  await page.screenshot({ path: `${dir}/03-search-results.png` });

  await page.getByTestId("result").first().getByRole("button", { name: "Open source" }).click();
  await page.getByTestId("reader").waitFor();
  await page.waitForTimeout(300);
  await settle(page);
  await page.screenshot({ path: `${dir}/04-source-reader.png` });

  await page.getByLabel("Search your library").fill("seahorses reef");
  await page.getByTestId("result").first().getByRole("button", { name: "Open source" }).click();
  await page.waitForTimeout(300);
  await settle(page);
  await page.screenshot({ path: `${dir}/05-pdf-citation.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Close reader" }).click();
  await page.getByLabel("Search your library").fill("orphan notes");
  await page.getByTestId("result").first().waitFor();
  await settle(page);
  await page.screenshot({ path: `${dir}/06-mobile.png` });
});
