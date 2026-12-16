import { readFile } from "node:fs/promises";
import path from "node:path";
import postcss from "postcss";
import puppeteer from "puppeteer";
import { renderPrintableScrutinyMarkup } from "../../../../lib/printableScrutiny.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const maximumRequestBytes = 45 * 1024 * 1024;
const maximumSignatureBytes = 20 * 1024 * 1024;
const signatureFields = [
  ["login_staff_signature", "login_staff_signature"],
  ["assistant_signature", "assistant_signature"],
];
let browserPromise;
let activePdfJobs = 0;

class PdfInputError extends Error {}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validFieldGroups(groups) {
  return groups.every((group) =>
    isObject(group)
    && typeof group.title === "string"
    && Array.isArray(group.fields)
    && group.fields.every((field) =>
      Array.isArray(field) && field.length >= 2 && typeof field[0] === "string" && typeof field[1] === "string"
    )
  );
}

function invalidRequest(message) {
  return Response.json({ error: message }, { status: 400 });
}

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    }).then((browser) => {
      browser.on("disconnected", () => { browserPromise = null; });
      return browser;
    }).catch((error) => {
      browserPromise = null;
      throw error;
    });
  }
  return browserPromise;
}

async function getPrintStyles() {
  const css = await readFile(path.join(process.cwd(), "app", "globals.css"), "utf8");
  const stylesheet = postcss.parse(css);
  const printRules = stylesheet.nodes.find((node) =>
    node.type === "atrule" && node.name === "media" && node.params.trim() === "print"
  );
  if (!printRules) throw new Error("The print stylesheet is missing its print rules.");
  return printRules.toString();
}

async function signatureDataUrl(formData, fieldName) {
  const file = formData.get(fieldName);
  if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) return "";
  if (file.size > maximumSignatureBytes) {
    throw new PdfInputError(`${fieldName} exceeds the 20 MB signature-image limit.`);
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new PdfInputError(`${fieldName} must be a PNG, JPEG, or WebP image.`);
  }
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  return `data:${file.type};base64,${data}`;
}

export async function POST(request) {
  const contentLength = Number(request.headers.get("content-length"));
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    return invalidRequest("The PDF request must use multipart form data.");
  }
  if (Number.isFinite(contentLength) && contentLength > maximumRequestBytes) {
    return Response.json({ error: "The PDF request exceeds the 45 MB limit." }, { status: 413 });
  }
  if (activePdfJobs >= 2) {
    return Response.json({ error: "Another PDF is being generated. Try again shortly." }, { status: 429 });
  }
  activePdfJobs += 1;

  let page;
  try {
    const formData = await request.formData();
    const payloadText = formData.get("payload");
    if (typeof payloadText !== "string") return invalidRequest("The PDF form data is missing.");

    let payload;
    try {
      payload = JSON.parse(payloadText);
    } catch {
      return invalidRequest("The PDF form data is not valid JSON.");
    }

    if (
      !isObject(payload)
      || !isObject(payload.values)
      || Object.keys(payload.values).length > 300
      || !Array.isArray(payload.groups)
      || payload.groups.length > 20
      || !validFieldGroups(payload.groups)
      || (payload.rules !== undefined && (!Array.isArray(payload.rules) || payload.rules.length > 200 || payload.rules.some((rule) => !isObject(rule))))
      || (payload.documents !== undefined && (!Array.isArray(payload.documents) || payload.documents.length > 200 || payload.documents.some((document) => !isObject(document))))
      || (payload.recordNotes !== undefined && (!Array.isArray(payload.recordNotes) || payload.recordNotes.length > 500 || payload.recordNotes.some((note) => typeof note !== "string")))
    ) {
      return invalidRequest("The PDF form data is incomplete or invalid.");
    }

    const signatureUrls = {};
    for (const [fieldName, outputName] of signatureFields) {
      signatureUrls[outputName] = await signatureDataUrl(formData, fieldName);
    }

    const props = {
      values: payload.values,
      groups: payload.groups,
      rules: Array.isArray(payload.rules) ? payload.rules : [],
      documents: Array.isArray(payload.documents) ? payload.documents : [],
      recordNotes: Array.isArray(payload.recordNotes) ? payload.recordNotes : [],
      customerName: typeof payload.customerName === "string" ? payload.customerName : "",
      signatureUrls,
    };
    const markup = `<article class="print-form">${renderPrintableScrutinyMarkup(props)}</article>`;
    const printStyles = await getPrintStyles();
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>*,:before,:after{box-sizing:border-box}html,body{margin:0;padding:0}body{font-family:Arial,sans-serif}</style><style>${printStyles}</style></head><body>${markup}</body></html>`;

    const browser = await getBrowser();
    page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.emulateMediaType("print");
    await page.setContent(html, { waitUntil: "load" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
    });

    return new Response(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="5S-Energy-Scrutiny.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof PdfInputError) return invalidRequest(error.message);
    console.error("Searchable PDF generation failed:", error);
    return Response.json({ error: "Could not generate the searchable PDF. Please try again." }, { status: 500 });
  } finally {
    if (page) await page.close().catch((error) => {
      console.error("Could not close the PDF browser page:", error);
    });
    activePdfJobs -= 1;
  }
}
