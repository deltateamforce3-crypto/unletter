// Turns Word, OpenDocument, web and text files into plain text, on this device.
export const TEXT_FILE = /\.(docx|odt|txt|md|html?)$/i;

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}
export function tidy(text) {
  return text.replace(/\r\n?/g, "\n").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
// A .docx or .odt is a zip. Reads only the parts whose names match.
export async function unzip(buffer, wanted) {
  const view = new DataView(buffer), out = new Map();
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), nameSize = view.getUint16(at + 28, true);
    const start = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameSize));
    if (wanted.test(name)) {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
      let data = new Blob([new Uint8Array(buffer, from, size)]).stream();
      if (method === 8) data = data.pipeThrough(new DecompressionStream("deflate-raw"));
      out.set(name, await new Response(data).text());
    }
    at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return out;
}
const parse = (xml, type = "application/xml") => new DOMParser().parseFromString(xml, type);
function officeText(xml) {
  const lines = [], all = [...parse(xml).querySelectorAll("*")];
  all.filter((n) => n.localName === "Fallback").forEach((n) => n.remove());     // second copies of text boxes
  const isLine = (n) => ["p", "h"].includes(n?.localName);
  const inside = (n) => { while ((n = n.parentElement)) if (isLine(n) || n.localName === "Fallback") return true; return false; };
  for (const p of all) {
    if (!isLine(p) || inside(p)) continue;
    let line = "";
    for (const n of p.querySelectorAll("*")) {
      if (n.localName === "t") line += n.textContent;                       // Word
      else if (["tab", "s"].includes(n.localName)) line += " ";
      else if (["br", "line-break"].includes(n.localName)) line += "\n";
    }
    const isOdt = p.namespaceURI?.includes("opendocument");
    lines.push(isOdt ? p.textContent : line);
  }
  return lines.join("\n");
}
export async function fileText(file) {
  const buffer = await file.arrayBuffer();
  if (/\.docx$/i.test(file.name)) {
    const parts = await unzip(buffer, /^word\/(header\d*|document|footer\d*)\.xml$/);
    const order = (name) => (name.includes("header") ? 0 : name.includes("document") ? 1 : 2);
    return tidy([...parts].sort(([a], [b]) => order(a) - order(b)).map(([, xml]) => officeText(xml)).join("\n"));
  }
  if (/\.odt$/i.test(file.name)) return tidy([...(await unzip(buffer, /^content\.xml$/)).values()].map(officeText).join("\n"));
  const text = decode(new Uint8Array(buffer));
  if (!/\.html?$/i.test(file.name)) return tidy(text);
  const page = parse(text, "text/html");
  page.querySelectorAll("script, style, noscript, template").forEach((n) => n.remove());
  page.querySelectorAll("p, div, br, li, tr, h1, h2, h3, h4, table").forEach((n) => n.before("\n"));
  return tidy(page.body.textContent);
}
