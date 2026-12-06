import {expect,it} from '@rstest/core';
import {renderToStaticMarkup} from 'react-dom/server';
import {TimecardAbsenceCheck} from './timecard-absence-check';
it.each([['en','Check for a can’t-work request'],['es','Buscar una solicitud de no puedo trabajar']] as const)('starts with a closed, keyboard-native %s disclosure and no private destination', (lang,label)=>{
 const html=renderToStaticMarkup(<TimecardAbsenceCheck actorId="OWNER" employeeId="E" assignmentId="publication:shift" locationId="L" startDate="2026-09-21" endDate="2026-09-27" lang={lang}/>);
 expect(html).toContain(label);expect(html).toContain('type="button"');expect(html).toContain('aria-expanded="false"');expect(html).toContain('aria-controls=');expect(html).not.toContain('<a ');expect(html).not.toContain('publication:shift');
});
