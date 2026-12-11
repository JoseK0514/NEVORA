import {expect,it} from '@rstest/core';
import {PDFDocument,PDFName,PDFString} from 'pdf-lib';
import {validateIssuedPdf,issuedCursor} from './issued-statements';
it('accepts a plain PDF without changing its bytes',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();const bytes=Buffer.from(await pdf.save({useObjectStreams:false}));
 expect(await validateIssuedPdf(bytes.toString('base64'))).toEqual(bytes);
});
it('accepts a static pay stub with object and cross-reference streams and keeps its original bytes',async()=>{
 const pdf=await PDFDocument.create();
 pdf.addPage().drawText('Fictional pay statement');
 const bytes=Buffer.from(await pdf.save({useObjectStreams:true}));
 expect(bytes.toString('latin1')).toContain('/Type /ObjStm');
 expect(bytes.toString('latin1')).toContain('/Type /XRef');
 expect(await validateIssuedPdf(bytes.toString('base64'))).toEqual(bytes);
});
it('rejects active PDF actions, malformed content and oversized uploads',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();pdf.catalog.set(PDFName.of('OpenAction'),pdf.context.obj({S:'JavaScript',JS:PDFString.of('alert(1)')}));
 await expect(validateIssuedPdf(Buffer.from(await pdf.save({useObjectStreams:false})).toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
 await expect(validateIssuedPdf(Buffer.from('not a pdf').toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
 await expect(validateIssuedPdf(Buffer.alloc(2*1024*1024+1).toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
});

it('rejects action types represented as PDFName values in classic and compressed objects',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();pdf.context.register(pdf.context.obj({S:'GoToR',F:PDFString.of('other.pdf')}));
 await expect(validateIssuedPdf(Buffer.from(await pdf.save({useObjectStreams:false})).toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
 await expect(validateIssuedPdf(Buffer.from(await pdf.save({useObjectStreams:true})).toString('base64'))).rejects.toThrow('INVALID_ISSUED_PDF');
});

it('rejects malformed history cursors',()=>{
 expect(issuedCursor(null)).toBeNull();
 for(const value of ['not-json',Buffer.from(JSON.stringify({createdAt:'not a date',id:'11111111-1111-4111-8111-111111111111'})).toString('base64url'),'a'.repeat(513)])expect(()=>issuedCursor(value)).toThrow('INVALID_INPUT');
});
