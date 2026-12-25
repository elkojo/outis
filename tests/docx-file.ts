import JSZip from 'jszip';

/** Every invented value in the test file, with the place it hides in. All of them must be gone from the result. */
export const HIDDEN_IN_DOCX = {
  body: ['Jiřina Dvořáková', 'Dvořákovou', '805305/9410', 'Lipová 482/7, 679 61 Horní Lhotka', '19-2000145399/0800'],
  table: ['Petr Šťastný', '+420 777 000 142'],
  textBox: ['Alena Králová'],
  header: ['Alfa Stavby s.r.o.', '99042380'],
  footer: ['info@alfa-stavby.example'],
  footnote: ['Tereza Hájková'],
  comment: ['Karel Svoboda'],
  deleted: ['Zdeněk Kolář'],
  inserted: ['Lucie Říhová'],
  link: ['jirina.dvorakova@example.cz'],
  picture: ['Marek Blažek'],
};
/** In the file properties and author fields, never in the text itself. */
export const HIDDEN_IN_PROPERTIES = ['Olga Vávrová', 'Kupní smlouva Dvořáková', 'Ivan Hruška', 'Machala'];

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:v="urn:schemas-microsoft-com:vml"';
const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const run = (text: string, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const par = (content: string, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${content}</w:p>`;
const cell = (text: string) => `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>${par(run(text))}</w:tc>`;
const BOLD = '<w:b/>';
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export async function buildDocx({ embedded = false } = {}): Promise<Buffer> {
  const by = 'w:id="1" w:author="Ivan Hruška" w:date="2025-12-01T10:00:00Z"';
  const document = [
    par(run('KUPNÍ SMLOUVA'), 'Heading1'),
    par(run('Prodávající: ') + run('Jiřina Dvo', BOLD) + run('řáková', `${BOLD}<w:i/>`) + run(', r. č. 805305/9410, bytem Lipová 482/7, 679 61 Horní Lhotka.')),
    par(run('S paní ') + run('Dvořákovou') + run(' bylo dohodnuto, že cena 1 250 000 Kč') + `<w:r><w:footnoteReference w:id="2"/></w:r>` + run(' půjde na účet 19-2000145399/0800.')),
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid><w:tr>${cell('Jednatel')}${cell('Petr Šťastný')}</w:tr><w:tr>${cell('Telefon')}${cell('+420 777 000 142')}</w:tr></w:tbl>`,
    par(run('Napište na ') + `<w:hyperlink r:id="rIdMail">${run('jirina.dvorakova@example.cz')}</w:hyperlink>` + run('.')),
    par(`<w:commentRangeStart w:id="5"/>${run('Předání proběhne do konce ledna.')}<w:commentRangeEnd w:id="5"/><w:r><w:commentReference w:id="5"/></w:r>`),
    par(run('Svědek: ') + `<w:del ${by}><w:r><w:delText>Zdeněk Kolář</w:delText></w:r></w:del><w:ins ${by.replace('"1"', '"3"')}>${run('Lucie Říhová')}</w:ins>`),
    par(`<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="2000000" cy="500000"/><wp:wrapNone/><wp:docPr id="7" name="Text Box 1"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></wps:spPr><wps:txbx><w:txbxContent>${par(run('Vyřizuje: Alena Králová'))}</w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>`),
    par(`<w:r><w:drawing><wp:inline><wp:extent cx="300000" cy="300000"/><wp:docPr id="8" name="Picture 1" descr="Podpis: Marek Blažek"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="podpis.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPic"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="300000" cy="300000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`),
  ].join('');

  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rel = (id: string, type: string, target: string, more = '') => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"${more}/>`;
  const part = (name: string, type: string) => `<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>${part('word/document.xml', 'document.main')}${part('word/styles.xml', 'styles')}${part('word/header1.xml', 'header')}${part('word/footer1.xml', 'footer')}${part('word/footnotes.xml', 'footnotes')}${part('word/comments.xml', 'comments')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`));
  zip.file('_rels/.rels', xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('r1', 'officeDocument', 'word/document.xml')}<Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>${rel('r3', 'extended-properties', 'docProps/app.xml')}</Relationships>`));
  zip.file('docProps/core.xml', xml(`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Kupní smlouva Dvořáková</dc:title><dc:creator>Olga Vávrová</dc:creator><cp:lastModifiedBy>Ivan Hruška</cp:lastModifiedBy></cp:coreProperties>`));
  zip.file('docProps/app.xml', xml(`<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Company>Machala a syn</Company><Manager>Machala</Manager></Properties>`));
  zip.file('word/document.xml', xml(`<w:document ${W}><w:body>${document}<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`));
  zip.file('word/_rels/document.xml.rels', xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rIdS', 'styles', 'styles.xml')}${rel('rIdH', 'header', 'header1.xml')}${rel('rIdF', 'footer', 'footer1.xml')}${rel('rIdN', 'footnotes', 'footnotes.xml')}${rel('rIdC', 'comments', 'comments.xml')}${rel('rIdPic', 'image', 'media/image1.png')}${rel('rIdMail', 'hyperlink', 'mailto:jirina.dvorakova@example.cz', ' TargetMode="External"')}${embedded ? rel('rIdX', 'package', 'embeddings/sheet1.xlsx') : ''}</Relationships>`));
  zip.file('word/styles.xml', xml(`<w:styles ${W}><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>`));
  zip.file('word/header1.xml', xml(`<w:hdr ${W}>${par(run('Alfa Stavby s.r.o., IČO 99042380'))}</w:hdr>`));
  zip.file('word/footer1.xml', xml(`<w:ftr ${W}>${par(run('Kontakt: info@alfa-stavby.example'))}</w:ftr>`));
  zip.file('word/footnotes.xml', xml(`<w:footnotes ${W}><w:footnote w:id="2">${par(run(' Odhad provedla Tereza Hájková.'))}</w:footnote></w:footnotes>`));
  zip.file('word/comments.xml', xml(`<w:comments ${W}><w:comment w:id="5" w:author="Ivan Hruška" w:initials="IH" w:date="2025-12-01T10:00:00Z">${par(run('Ověřit u pana Karel Svoboda.'))}</w:comment></w:comments>`));
  zip.file('word/media/image1.png', PIXEL, { base64: true });
  if (embedded) zip.file('word/embeddings/sheet1.xlsx', 'not a real sheet');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
