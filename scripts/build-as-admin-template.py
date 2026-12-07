"""Prepare a public, blank form from the supplied administrative DOCX (source unchanged)."""
import sys, copy, hashlib, json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from lxml import etree
from docx import Document

source = Path(sys.argv[1])
root = Path(__file__).resolve().parent.parent
out = root / 'assets' / 'as-administration'
out.mkdir(parents=True, exist_ok=True)
ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
fields = ['location', 'departure', 'return', 'responsible', 'phone', 'context', 'objectives', 'classes', 'teachers', 'expenses']
with ZipFile(source) as z:
    xml = etree.fromstring(z.read('word/document.xml'))
    tables = xml.findall('./w:body/w:tbl', ns)
    assert len(tables) == 11, 'Unexpected administrative template'
    private_values = [''.join(tables[i].find('./w:tr/w:tc[2]', ns).itertext()) for i in range(9)]
    style = copy.deepcopy(tables[0].find('.//w:tc[2]//w:rPr', ns))
    for index, field in enumerate(fields):
        cell = tables[index].find('./w:tr/w:tc[2]', ns)
        paragraphs = cell.findall('./w:p', ns)
        targets = paragraphs[:1] if index == 5 else paragraphs
        for p in targets:
            for t in p.findall('.//w:t', ns): t.text = ''
        texts = paragraphs[0].findall('.//w:t', ns)
        if texts: texts[0].text = '{{' + field + '}}'
        else:
            r = etree.SubElement(paragraphs[0], '{'+ns['w']+'}r')
            if style is not None: r.append(copy.deepcopy(style))
            etree.SubElement(r, '{'+ns['w']+'}t').text = '{{' + field + '}}'
    document = etree.tostring(xml, xml_declaration=True, encoding='UTF-8', standalone=True)
    with ZipFile(out / 'formulaire-sortie.docx', 'w', ZIP_DEFLATED) as target:
        for entry in z.infolist():
            content = z.read(entry.filename)
            if entry.filename == 'word/document.xml': content = document
            if entry.filename == 'docProps/core.xml':
                core = etree.fromstring(content)
                for child in core:
                    name = etree.QName(child).localname
                    child.text = '2000-01-01T00:00:00Z' if name in ['created','modified','lastPrinted'] else '1' if name == 'revision' else ''
                content = etree.tostring(core, xml_declaration=True, encoding='UTF-8', standalone=True)
            target.writestr(entry.filename, content)
    # Blank layout used as the PDF background; same original table geometry and branding.
    for t in xml.findall('.//w:t', ns):
        if t.text and t.text.startswith('{{'): t.text = ''
    with ZipFile(root / 'output/as-admin-template/blank.docx', 'w', ZIP_DEFLATED) as target:
        for entry in z.infolist():
            if entry.filename == 'docProps/core.xml':
                with ZipFile(out / 'formulaire-sortie.docx') as clean: content = clean.read(entry.filename)
            else: content = etree.tostring(xml, xml_declaration=True, encoding='UTF-8', standalone=True) if entry.filename == 'word/document.xml' else z.read(entry.filename)
            target.writestr(entry.filename, content)

doc = Document(source); s = doc.sections[0]
evidence = {
    'source_sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    'section_count': len(doc.sections), 'page_points': [s.page_width.pt, s.page_height.pt],
    'margins_points': [s.top_margin.pt, s.bottom_margin.pt, s.left_margin.pt, s.right_margin.pt],
    'slots': {field: {'table_index': i, 'cell_index': 1, 'font': 'Calibri', 'size_pt': 10} for i, field in enumerate(fields)},
    'preserve': 'All package parts except document.xml slot text and core.xml personal metadata; validation table untouched; source unchanged.',
    'annex': 'New page with participant name, first name and class; append before sectPr.'
}
(root / 'output/as-admin-template/artifact.md').write_text('# Administrative form template contract\n\n'+json.dumps(evidence, ensure_ascii=False, indent=2), encoding='utf-8')
with ZipFile(out / 'formulaire-sortie.docx') as check:
    text = '\n'.join(check.read(n).decode('utf-8', errors='ignore') for n in check.namelist() if n.endswith('.xml'))
    for sample in private_values:
        if len(sample.strip()) > 5:
            assert sample not in text, 'Example personal data leaked into public template'
print('Sanitized DOCX prepared; original unchanged; 10 replaceable slots, validation unchanged.')
