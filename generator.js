const form = document.getElementById("generator-form");
const overlay = document.getElementById("generator-overlay");
const picker = document.getElementById("generator-template");
const fields = document.getElementById("generator-fields");
const submit = document.getElementById("generator-submit");
const errorBox = document.getElementById("generator-error");
let editingId;
let requestNumber = 0;
let buildSignature;
let sourceHtml;
let originalHtml;

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.toggle("show", Boolean(message));
}

function closeGenerator() {
  requestNumber++;
  overlay.classList.remove("open");
  overlay.setAttribute("aria-hidden", "true");
}

function openGenerator(saved) {
  editingId = saved?.id;
  picker.value = saved?.template || defaultOffice(saved);
  form.scrollTop = 0;
  submit.textContent = saved ? "Save changes" : "Generate signature";
  overlay.classList.add("open");
  overlay.setAttribute("aria-hidden", "false");
  picker.focus();
  loadOffice(saved);
}

// Earlier signatures stored only their rendered HTML and company.
function defaultOffice(saved) {
  const content = saved?.html || "";
  if (saved?.companyId === "twgg") {
    if (content.includes("Pokhara Centre")) return "twgg-all";
    if (content.includes("New Baneshwor")) return "twgg-kathmandu";
    if (content.includes("Newroad, Pokhara")) return "twgg-pokhara";
    return "twgg-melbourne";
  }
  if (content.includes("Sydney Office")) return "ghothane-both";
  return content.includes("Pitt Street") ? "ghothane-sydney" : "ghothane-melbourne";
}

async function loadOffice(saved) {
  const request = ++requestNumber;
  const definition = generatorTemplates[picker.value];
  fields.textContent = "Loading signature…";
  submit.disabled = true;
  showError("");
  try {
    const previous = saved?.originalHtml || (saved && !saved.template && saved.html);
    let html = previous;
    if (!html) {
      const response = await fetch(definition.file);
      if (!response.ok) throw new Error();
      html = await response.text();
    }
    if (request !== requestNumber) return;
    sourceHtml = html;
    originalHtml = previous || undefined;
    fields.replaceChildren();
    buildSignature = createEditor(html, saved?.values);
    submit.disabled = false;
  } catch {
    fields.replaceChildren();
    showError("Could not load this signature. Try Reset defaults from the hosted site.");
  }
}

function createEditor(html, values) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const signOff = doc.querySelector("table");
  const rows = [...signOff.rows];
  const title = rows.pop().cells[0];
  const person = rows.pop().cells[0];
  const updates = [];

  function section(title, open = false) {
    const group = document.createElement("details");
    group.open = open;
    const summary = document.createElement("summary");
    summary.textContent = title;
    group.append(summary);
    fields.append(group);
    return group;
  }

  const controls = {};
  function field(group, label, value, type = "text", id = "") {
    const wrapper = document.createElement("label");
    wrapper.className = "generator-field";
    const input = document.createElement(type === "textarea" ? "textarea" : "input");
    if (type === "textarea") input.rows = Math.min(10, Math.ceil(value.length / 75) + 1);
    else input.type = type;
    if (id) input.id = "generator-" + id;
    const key = id || label;
    controls[key] = input;
    input.value = values?.[key] ?? value;
    input.autocomplete = "off";
    wrapper.append(label, input);
    group.append(wrapper);
    return input;
  }

  const personal = section("Personal details and closing", true);
  const name = field(personal, "Full name", person.textContent.trim(), "text", "name");
  const position = field(personal, "Position", title.textContent.trim(), "text", "position");
  name.required = true;
  const emailLink = doc.querySelector('a[href^="mailto:"]');
  const phoneLink = doc.querySelector('a[href^="tel:"]');
  const email = field(personal, "Email", emailLink.textContent.trim().replace(/\u200b/g, ""), "email", "email");
  const phone = field(personal, "Phone", phoneLink.textContent.trim(), "tel", "phone");
  const closing = field(personal, "Closing salutation", rows.map(row => row.textContent.trim()).join("\n"), "textarea", "closing");
  updates.push(() => {
    person.textContent = name.value.trim();
    title.textContent = position.value.trim();
    if (!title.textContent) title.closest("tr").remove();
    for (const line of closing.value.split("\n").filter(line => line.trim())) {
      const row = rows[0]?.cloneNode(true) || document.createElement("tr");
      const cell = row.cells[0] || row.insertCell();
      cell.textContent = line.trim();
      person.closest("tr").before(row);
    }
    rows.forEach(row => row.remove());
    for (const [link, input, prefix] of [[emailLink, email, "mailto:"], [phoneLink, phone, "tel:"]]) {
      const value = input.value.trim();
      if (!value) link.closest("tr").remove();
      else {
        (link.querySelector("span") || link).textContent = value;
        link.href = prefix + (input === phone ? value.replace(/[^+\d]/g, "") : value);
      }
    }
  });

  const contacts = section("Website and office details");
  const notices = section("Notices and disclaimer");
  const media = section("Logo, icons and social links");
  let office = "";
  const labels = [
    [/Office$|Centre$/, "Office heading"],
    [/^PO Box/i, "Postal address"],
    [/^Liability limited/, "Liability statement"],
    [/^In order to reduce/, "Cyber fraud warning"],
    [/^Our Business/, "Referral message"],
    [/^Disclaimer:/, "Disclaimer"],
    [/^Any views/, "Views and advice"],
    [/^Although every/, "Virus disclaimer"],
  ];
  for (const cell of doc.querySelectorAll("td")) {
    if (signOff.contains(cell) || cell.querySelector("table")) continue;
    const value = cell.textContent.trim();
    if (!value || value === "|" || cell.contains(emailLink) || cell.contains(phoneLink)) continue;
    const link = cell.querySelector("a");
    const target = cell.querySelector("span") || link || cell;
    const href = link?.getAttribute("href") || "";
    const isPhone = href.startsWith("tel:");
    const isMap = href.includes("maps.");
    const label = labels.find(([pattern]) => pattern.test(value))?.[1] ||
      (isPhone ? "Office phone" : isMap ? "Street address" : "Website");
    if (label === "Office heading") office = value;
    const group = link || label === "Office heading" || label === "Postal address" ? contacts : notices;
    const caption = office && group === contacts ? office + " · " + label : label;
    const input = field(group, caption, value, group === notices ? "textarea" : "text");
    const url = link && field(group, caption + (isPhone ? " dial number" : " link"),
      isPhone ? href.slice(4) : href, isPhone ? "tel" : "url");
    if (link) {
      input.addEventListener("input", () => {
        if (isMap) url.value = input.value ? "https://maps.google.com/?q=" + encodeURIComponent(input.value) : "";
        if (isPhone) url.value = input.value.split("/")[0].replace(/[^+\d]/g, "");
        if (label === "Website") url.value = input.value ? "https://" + input.value.split("|")[0].trim().replace(/^https?:\/\//i, "") : "";
      });
    }
    updates.push(() => {
      if (!input.value.trim()) {
        cell.closest("tr").remove();
        return;
      }
      if (input.value !== value) {
        target.replaceChildren();
        input.value.split("\n").forEach((line, index) => {
          if (index) target.append(doc.createElement("br"));
          target.append(line);
        });
      }
      if (!url) return;
      if (!url.value) link.replaceWith(...link.childNodes);
      else if (isPhone) link.href = "tel:" + url.value.replace(/[^+\d]/g, "");
      else link.href = url.value;
    });
  }

  for (const img of doc.images) {
    const link = img.closest("a");
    const label = img === doc.images[0] ? "Logo" : img.alt;
    const src = field(media, label + " image URL", img.src, "url");
    const alt = field(media, label + " alternative text", img.alt);
    const destination = link && field(media, label + " link", link.href, "url");
    updates.push(() => {
      if (!src.value) {
        if (link) link.closest("td").remove();
        else img.remove();
        return;
      }
      img.src = src.value;
      img.alt = alt.value;
      if (link && !destination.value) link.replaceWith(img);
      else if (link) link.href = destination.value;
    });
  }

  return () => {
    const values = Object.fromEntries(Object.entries(controls).map(([key, input]) => [key, input.value]));
    updates.forEach(update => update());
    const output = doc.head.innerHTML + doc.body.innerHTML;
    return {
      values, name: name.value.trim(), email: email.value.trim(),
      position: position.value.trim(), html: output,
    };
  };
}

document.getElementById("open-generator").addEventListener("click", () => openGenerator());
document.getElementById("generator-cancel").addEventListener("click", closeGenerator);
document.getElementById("restore-defaults").addEventListener("click", () => loadOffice());
picker.addEventListener("change", () => loadOffice());
overlay.addEventListener("click", event => {
  if (event.target === overlay) closeGenerator();
});
form.addEventListener("invalid", event => {
  const group = event.target.closest("details");
  if (group) group.open = true;
}, true);
form.addEventListener("submit", event => {
  event.preventDefault();
  if (submit.disabled) return;
  for (const input of fields.querySelectorAll('input[type="url"]')) {
    if (input.value && !/^https?:\/\//i.test(input.value)) {
      input.closest("details").open = true;
      input.focus();
      showError("Use a web address starting with https:// or http://.");
      return;
    }
  }
  if (!document.getElementById("generator-name").value.trim()) {
    showError("Enter a full name.");
    return;
  }
  const template = picker.value;
  const definition = generatorTemplates[template];
  const signatures = loadGeneratedSignatures();
  const signature = {
    id: editingId || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    companyId: definition.companyId,
    template,
    variant: picker.selectedOptions[0].textContent,
    generated: true,
    ...buildSignature(),
  };
  signature.originalHtml = originalHtml;
  if (editingId) {
    const index = signatures.findIndex(item => item.id === editingId);
    if (index < 0) {
      showError("This signature has already been deleted.");
      return;
    }
    signatures[index] = signature;
  } else {
    signatures.push(signature);
  }
  try {
    saveGeneratedSignatures(signatures);
  } catch {
    fields.replaceChildren();
    buildSignature = createEditor(sourceHtml, signature.values);
    showError("Browser storage is full or unavailable. Free up space and try again.");
    return;
  }
  closeGenerator();
  renderCompany(companies.find(company => company.id === definition.companyId));
});
