import JSZip from 'jszip';

export interface PieChartSlice {
  label: string;
  value: number;
}

export interface SheetPieChartSpec {
  sheetIndex: number; // 1-based sheet number (1 = sheet1.xml)
  anchorCol: number; // 0-based column index to place the chart (e.g. tableCols + 1)
  anchorRow: number; // 0-based row index (e.g. 3 to align with table header)
  title: string;
  subtitle?: string;
  slices: PieChartSlice[];
}

const PIE_PALETTE = [
  '#2563EB', // Blue
  '#16A34A', // Green
  '#F59E0B', // Amber
  '#DC2626', // Red
  '#9333EA', // Purple
  '#0891B2', // Cyan
  '#EA580C', // Orange
  '#DB2777', // Pink
  '#4F46E5', // Indigo
  '#65A30D', // Lime
  '#0D9488', // Teal
  '#B45309', // Ochre
  '#7C3AED', // Violet
  '#0284C7', // Sky
  '#E11D48', // Rose
  '#475569', // Slate
];

function renderPieChartPng(
  title: string,
  subtitle: string | undefined,
  rawSlices: PieChartSlice[]
): { bytes: Uint8Array; displayWidth: number; displayHeight: number } | null {
  const slices = rawSlices
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);
  if (slices.length === 0 || typeof document === 'undefined') return null;

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) return null;

  const displayWidth = 680;
  const legendRows = Math.min(slices.length, 18);
  const displayHeight = Math.max(380, 110 + legendRows * 24 + 24);
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = displayWidth * scale;
  canvas.height = displayHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Background card
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, displayWidth, displayHeight);
  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, displayWidth - 1.5, displayHeight - 1.5);

  // Header bar
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(1.5, 1.5, displayWidth - 3, 54);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(1.5, 55.5);
  ctx.lineTo(displayWidth - 1.5, 55.5);
  ctx.stroke();

  // Title & subtitle
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 14px Calibri, Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 18, subtitle ? 21 : 28, displayWidth - 36);

  if (subtitle) {
    ctx.fillStyle = '#64748B';
    ctx.font = '11px Calibri, Segoe UI, Arial, sans-serif';
    ctx.fillText(subtitle, 18, 41, displayWidth - 36);
  }

  // Pie chart on left
  const cx = 178;
  const cy = 56 + (displayHeight - 56) / 2;
  const radius = Math.min(130, (displayHeight - 104) / 2);

  let startAngle = -Math.PI / 2;
  slices.forEach((slice, i) => {
    const frac = slice.value / total;
    const sweep = frac * Math.PI * 2;
    const endAngle = startAngle + sweep;
    const color = PIE_PALETTE[i % PIE_PALETTE.length];

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Percentage label inside slice when >= 4.5%
    if (frac >= 0.045) {
      const mid = startAngle + sweep / 2;
      const lx = cx + Math.cos(mid) * (radius * 0.64);
      const ly = cy + Math.sin(mid) * (radius * 0.64);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 11px Calibri, Segoe UI, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(frac * 100)}%`, lx, ly);
    }

    startAngle = endAngle;
  });

  // Legend & description on right side of the pie
  const legendX = 342;
  const legendW = displayWidth - legendX - 18;
  let curY = 76;

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 12px Calibri, Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Projects (${slices.length}) — Total: ${Math.round(total * 100) / 100}h`, legendX, curY);
  curY += 12;

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(legendX, curY);
  ctx.lineTo(legendX + legendW, curY);
  ctx.stroke();
  curY += 14;

  const maxVisible = 17;
  const visibleSlices =
    slices.length > maxVisible
      ? [
          ...slices.slice(0, maxVisible - 1),
          {
            label: `Others (${slices.length - (maxVisible - 1)} projects)`,
            value: slices.slice(maxVisible - 1).reduce((a, b) => a + b.value, 0),
          },
        ]
      : slices;

  const rowH = Math.min(23, Math.max(17, Math.floor((displayHeight - curY - 14) / Math.max(1, visibleSlices.length))));

  visibleSlices.forEach((slice, i) => {
    const color = PIE_PALETTE[i % PIE_PALETTE.length];
    const pct = ((slice.value / total) * 100).toFixed(1);
    const hrs = Math.round(slice.value * 100) / 100;

    // Color swatch
    ctx.fillStyle = color;
    ctx.fillRect(legendX, curY - 5, 11, 11);

    // Value + % aligned right
    const statText = `${hrs}h (${pct}%)`;
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 11px Calibri, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(statText, legendX + legendW, curY);

    // Project label truncated cleanly
    const statWidth = ctx.measureText(statText).width + 10;
    const maxLabelW = Math.max(80, legendW - 18 - statWidth);
    ctx.fillStyle = '#1E293B';
    ctx.font = '11px Calibri, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'left';
    let lbl = slice.label;
    while (lbl.length > 4 && ctx.measureText(lbl).width > maxLabelW) {
      lbl = `${lbl.slice(0, -2)}…`;
    }
    ctx.fillText(lbl, legendX + 17, curY);

    curY += rowH;
  });

  const dataUrl = canvas.toDataURL('image/png');
  const b64 = dataUrl.split(',')[1];
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { bytes, displayWidth, displayHeight };
}

/**
 * Embeds crisp high-DPI Pie Chart PNGs directly into an XLSX ArrayBuffer via OOXML drawings.
 */
export async function embedPieChartsInXlsx(
  xlsxBuffer: ArrayBuffer | Uint8Array,
  specs: SheetPieChartSpec[]
): Promise<Uint8Array> {
  if (!specs.length) {
    return xlsxBuffer instanceof Uint8Array ? xlsxBuffer : new Uint8Array(xlsxBuffer);
  }

  const zip = await JSZip.loadAsync(xlsxBuffer);
  let contentTypes = (await zip.file('[Content_Types].xml')?.async('string')) || '';
  if (!contentTypes) {
    return xlsxBuffer instanceof Uint8Array ? xlsxBuffer : new Uint8Array(xlsxBuffer);
  }

  let addedAnyPng = false;

  for (const spec of specs) {
    const rendered = renderPieChartPng(spec.title, spec.subtitle, spec.slices);
    if (!rendered) continue;

    const sIdx = spec.sheetIndex;
    const sheetPath = `xl/worksheets/sheet${sIdx}.xml`;
    let sheetXml = await zip.file(sheetPath)?.async('string');
    if (!sheetXml) continue;

    addedAnyPng = true;
    const mediaName = `chart_s${sIdx}.png`;
    const drawingName = `drawing${sIdx}.xml`;
    const cxEmu = Math.round(rendered.displayWidth * 9525);
    const cyEmu = Math.round(rendered.displayHeight * 9525);

    // 1. Add PNG media
    zip.file(`xl/media/${mediaName}`, rendered.bytes);

    // 2. Add drawing XML
    const drawingXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ` +
      `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<xdr:oneCellAnchor>` +
      `<xdr:from><xdr:col>${spec.anchorCol}</xdr:col><xdr:colOff>114300</xdr:colOff>` +
      `<xdr:row>${spec.anchorRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
      `<xdr:ext cx="${cxEmu}" cy="${cyEmu}"/>` +
      `<xdr:pic>` +
      `<xdr:nvPicPr><xdr:cNvPr id="${sIdx + 1}" name="ProjectPieChart${sIdx}"/><xdr:cNvPicPr/></xdr:nvPicPr>` +
      `<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
      `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm>` +
      `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>` +
      `</xdr:pic><xdr:clientData/>` +
      `</xdr:oneCellAnchor></xdr:wsDr>`;
    zip.file(`xl/drawings/${drawingName}`, drawingXml);

    // 3. Add drawing rels
    const drawingRelsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>` +
      `</Relationships>`;
    zip.file(`xl/drawings/_rels/${drawingName}.rels`, drawingRelsXml);

    // 4. Add/update worksheet rels
    const sheetRelsPath = `xl/worksheets/_rels/sheet${sIdx}.xml.rels`;
    const drawingRelTag = `<Relationship Id="rIdDrawing${sIdx}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/${drawingName}"/>`;
    const existingRels = await zip.file(sheetRelsPath)?.async('string');
    if (existingRels) {
      zip.file(sheetRelsPath, existingRels.replace('</Relationships>', `${drawingRelTag}</Relationships>`));
    } else {
      zip.file(
        sheetRelsPath,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawingRelTag}</Relationships>`
      );
    }

    // 5. Add <drawing r:id="..."/> to worksheet XML
    if (!sheetXml.includes('xmlns:r=')) {
      sheetXml = sheetXml.replace(
        '<worksheet ',
        '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      );
    }
    sheetXml = sheetXml.replace('</worksheet>', `<drawing r:id="rIdDrawing${sIdx}"/></worksheet>`);
    zip.file(sheetPath, sheetXml);

    // 6. Register drawing override in [Content_Types].xml
    const overrideTag = `<Override PartName="/xl/drawings/${drawingName}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;
    if (!contentTypes.includes(`/xl/drawings/${drawingName}`)) {
      contentTypes = contentTypes.replace('</Types>', `${overrideTag}</Types>`);
    }
  }

  if (addedAnyPng && !contentTypes.includes('Extension="png"')) {
    contentTypes = contentTypes.replace(
      '<Types ',
      '<Types '
    );
    const pngDefault = '<Default Extension="png" ContentType="image/png"/>';
    contentTypes = contentTypes.replace('</Types>', `${pngDefault}</Types>`);
  }

  zip.file('[Content_Types].xml', contentTypes);
  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
