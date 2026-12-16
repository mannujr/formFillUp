import { renderPrintableScrutinyMarkup } from "../lib/printableScrutiny.mjs";

export default function PrintableScrutinyForm({ values, groups, rules = [], documents = [], recordNotes = [], customerName = "", signatureUrls = {} }) {
  const markup = renderPrintableScrutinyMarkup({
    values, groups, rules, documents, recordNotes, customerName, signatureUrls,
  });

  // The shared renderer escapes every dynamic value before returning this markup.
  return (
    <article className="print-form" dangerouslySetInnerHTML={{ __html: markup }} />
  );
}
