// Keep retired signatures in storage, but exclude them from lists and shared preview URLs.
function isActiveOffice(signature) {
  if (signature.template) {
    return ["ghothane-melbourne", "twgg-melbourne", "twgg-kathmandu"].includes(signature.template);
  }
  // Legacy records have only the rendered HTML. Ignore company names in legal notices.
  const contact = (signature.html || "").split(/Liability limited|Our Business|Disclaimer:/i)[0];
  return !/Sydney|Pokhara|Pitt[ +]Street/i.test(contact);
}
