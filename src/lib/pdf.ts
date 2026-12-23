import PDFDocument from "pdfkit";

export const NAVY = "#0b2a5b";
export const BLUE = "#1668b3";
export const RED = "#d62027";
export const GREY = "#64748b";

export function buildPdf(make: (doc: PDFKit.PDFDocument) => void, opts: { size?: "A4"; layout?: "portrait" | "landscape"; margin?: number } = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: opts.size || "A4", layout: opts.layout || "portrait", margin: opts.margin ?? 40, bufferPages: true, info: { Title: "IHSPM Document", Author: "IHS Property Management" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    make(doc);
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const old = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font("Helvetica").fontSize(7.5).fillColor(GREY).text(
        `IHS Property Management (IHSPM)  ·  Integrity | Innovation | Service  ·  Generated ${new Date().toLocaleString("en-GB")}  ·  Page ${i + 1} of ${range.count}`,
        doc.page.margins.left, doc.page.height - 24, { align: "center", width: doc.page.width - doc.page.margins.left - doc.page.margins.right, lineBreak: false },
      );
      doc.page.margins.bottom = old;
    }
    doc.end();
  });
}

export function pdfHeader(doc: PDFKit.PDFDocument, title: string, subtitle?: string, company = "IHS Property Management (IHSPM)") {
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  doc.rect(doc.page.margins.left, doc.page.margins.top, width, 4).fill(NAVY);
  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(RED).text("IHSPM  ·  REAL ESTATE", { characterSpacing: 1 });
  doc.font("Helvetica-Bold").fontSize(17).fillColor(NAVY).text(company);
  doc.font("Helvetica").fontSize(8.5).fillColor(GREY).text("Integrity | Innovation | Service   ·   More than a home... a lifestyle");
  doc.moveDown(0.9);
  doc.font("Helvetica-Bold").fontSize(14).fillColor(NAVY).text(title);
  if (subtitle) doc.font("Helvetica").fontSize(9).fillColor(GREY).text(subtitle);
  doc.moveDown(0.5);
  doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.margins.left + width, doc.y).lineWidth(1).strokeColor("#dbe3ee").stroke();
  doc.moveDown(0.7);
}

export function pdfTable(doc: PDFKit.PDFDocument, headers: string[], rows: string[][], opts: { fontSize?: number; colWidths?: number[] } = {}) {
  const left = doc.page.margins.left;
  const usable = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const fs = opts.fontSize ?? 7.5;
  const widths = opts.colWidths ?? headers.map(() => usable / headers.length);
  const rowH = (cells: string[], bold: boolean) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs);
    let h = 0;
    cells.forEach((c, i) => { h = Math.max(h, doc.heightOfString(c || "", { width: widths[i] - 6 })); });
    return h + 7;
  };
  const drawRow = (cells: string[], bold: boolean, shade: boolean) => {
    const h = rowH(cells, bold);
    if (doc.y + h > doc.page.height - doc.page.margins.bottom - 6) {
      doc.addPage();
      drawRow(headers, true, true);
    }
    const y = doc.y;
    if (shade) doc.rect(left, y, usable, h).fill(bold ? "#e8eef6" : "#f8fafc");
    let x = left;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs).fillColor(bold ? NAVY : "#1e293b");
    cells.forEach((c, i) => {
      doc.text(String(c ?? ""), x + 3, y + 3.5, { width: widths[i] - 6 });
      x += widths[i];
    });
    doc.moveTo(left, y + h).lineTo(left + usable, y + h).lineWidth(0.4).strokeColor("#dbe3ee").stroke();
    doc.y = y + h;
  };
  doc.y += 2;
  drawRow(headers, true, true);
  rows.forEach((r, i) => drawRow(r, false, i % 2 === 1));
  if (rows.length === 0) {
    doc.font("Helvetica-Oblique").fontSize(fs + 1).fillColor(GREY).text("No records found for the selected filters.", left, doc.y + 8);
  }
}

export function pdfKeyValues(doc: PDFKit.PDFDocument, pairs: [string, string][], cols = 2) {
  const left = doc.page.margins.left;
  const usable = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const cw = usable / cols;
  let col = 0;
  let rowY = doc.y;
  for (const [k, v] of pairs) {
    if (col === 0) rowY = doc.y;
    const x = left + col * cw;
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(GREY).text(k.toUpperCase(), x, rowY, { width: cw - 8 });
    doc.font("Helvetica").fontSize(9.5).fillColor("#1e293b").text(v || "—", x, doc.y + 1, { width: cw - 8 });
    col++;
    if (col >= cols) {
      col = 0;
      doc.y += 10;
    } else {
      doc.y = rowY;
    }
  }
  if (col !== 0) doc.y += 16;
}
