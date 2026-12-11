import { inflateSync } from 'node:zlib';
import { PDFArray, PDFCatalog, PDFName, PDFNull, PDFNumber, PDFPageLeaf, PDFPageTree, PDFParser, PDFRawStream, type PDFObject } from 'pdf-lib';

const MAX_OBJECTS = 2_000;
const MAX_PAGES = 20;
const MAX_XREF_ENTRIES = 10_000;
const MAX_STRUCTURAL_BYTES = 4 * 1024 * 1024;

function checkedInteger(value: PDFObject | undefined, maximum: number): number {
  const number = value instanceof PDFNumber ? value.asNumber() : NaN;
  if (!Number.isSafeInteger(number) || number < 0 || number > maximum) throw Error('Invalid PDF structure');
  return number;
}

/** pdf-lib inflates object and cross-reference streams as it parses them. Bound those before handing them back to
 * the parser. Page and image contents stay opaque and the stored download retains its original bytes. */
class IssuedPdfParser extends PDFParser {
  private remainingBytes = MAX_STRUCTURAL_BYTES;
  private objectCount = 0;

  override parseObject(): PDFObject {
    const object = super.parseObject();
    if (!(object instanceof PDFRawStream)) return object;
    const type = object.dict.lookup(PDFName.of('Type'));
    if (type !== PDFName.of('ObjStm') && type !== PDFName.of('XRef')) return object;
    const dict = object.dict.clone();
    const filterKey = PDFName.of('Filter');
    const paramsKey = PDFName.of('DecodeParms');
    const filter = dict.get(filterKey);
    const params = dict.get(paramsKey);
    if (filter !== undefined && filter !== PDFName.of('FlateDecode')) throw Error('Unsupported PDF structural filter');
    if (params !== undefined && params !== PDFNull) throw Error('Unsupported PDF structural parameters');
    if (this.remainingBytes <= 0) throw Error('PDF structural limit exceeded');
    const contents = filter ? inflateSync(object.contents, { maxOutputLength: this.remainingBytes }) : object.contents;
    this.remainingBytes -= contents.length;
    if (this.remainingBytes < 0) throw Error('PDF structural limit exceeded');

    if (type === PDFName.of('ObjStm')) {
      this.objectCount += checkedInteger(dict.get(PDFName.of('N')), MAX_OBJECTS);
      if (this.objectCount > MAX_OBJECTS) throw Error('PDF object limit exceeded');
      checkedInteger(dict.get(PDFName.of('First')), contents.length);
    } else {
      const size = checkedInteger(dict.get(PDFName.of('Size')), MAX_XREF_ENTRIES);
      const widths = dict.get(PDFName.of('W'));
      if (!(widths instanceof PDFArray) || widths.size() !== 3) throw Error('Invalid PDF cross-reference widths');
      const width = widths.asArray().reduce((sum, value) => sum + checkedInteger(value, 8), 0);
      const index = dict.get(PDFName.of('Index'));
      let count = size;
      if (index !== undefined) {
        if (!(index instanceof PDFArray) || index.size() % 2 !== 0 || index.size() > MAX_XREF_ENTRIES * 2) {
          throw Error('Invalid PDF cross-reference index');
        }
        count = 0;
        for (let i = 0; i < index.size(); i += 2) {
          const first = checkedInteger(index.get(i), size);
          count += checkedInteger(index.get(i + 1), size - first);
        }
      }
      if (!width || count > size || contents.length !== count * width) throw Error('Invalid PDF cross-reference length');
    }
    dict.delete(filterKey);
    dict.delete(paramsKey);
    return PDFRawStream.of(dict, contents);
  }
}

export async function readIssuedPdfObjects(bytes: Uint8Array) {
  const context = await new IssuedPdfParser(bytes, 50, true).parseDocument();
  if (context.trailerInfo.Encrypt) throw Error('Encrypted PDF');
  const objects = context.enumerateIndirectObjects();
  if (objects.length > MAX_OBJECTS) throw Error('PDF object limit exceeded');
  const catalog = context.lookup(context.trailerInfo.Root);
  if (!(catalog instanceof PDFCatalog)) throw Error('Invalid PDF catalog');
  const pending: (PDFPageTree | PDFPageLeaf)[] = [catalog.Pages()];
  const seen = new Set<PDFPageTree | PDFPageLeaf>();
  let pages = 0;
  for (const entry of pending) {
    if (seen.has(entry)) throw Error('Invalid PDF page tree');
    seen.add(entry);
    if (entry instanceof PDFPageLeaf) {
      if (++pages > MAX_PAGES) throw Error('PDF page limit exceeded');
    } else {
      const kids = entry.Kids();
      if (pending.length + kids.size() > MAX_OBJECTS) throw Error('PDF page tree limit exceeded');
      for (let i = 0; i < kids.size(); i += 1) {
        const child = kids.lookup(i);
        if (!(child instanceof PDFPageTree) && !(child instanceof PDFPageLeaf)) throw Error('Invalid PDF page');
        pending.push(child);
      }
    }
  }
  if (!pages) throw Error('Empty PDF');
  return objects;
}
