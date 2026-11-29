import {expect,it} from '@rstest/core';
import {PDFDocument,PDFName,PDFString} from 'pdf-lib';
import {validateIssuedPdf} from './issued-statements';
it('accepts a plain PDF without changing its bytes',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();const bytes=Buffer.from(await pdf.save());
 expect(await validateIssuedPdf(bytes.toString('base64'))).toEqual(bytes);
});
it('rejects active PDF actions, malformed content and oversized uploads',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();pdf.catalog.set(PDFName.of('OpenAction'),pdf.context.obj({S:'JavaScript',JS:PDFString.of('alert(1)')}));
 await expect(validateIssuedPdf(Buffer.from(await pdf.save()).toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
 await expect(validateIssuedPdf(Buffer.from('not a pdf').toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
 await expect(validateIssuedPdf(Buffer.alloc(2*1024*1024+1).toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
});
