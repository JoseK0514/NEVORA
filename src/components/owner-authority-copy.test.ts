import {describe,expect,it} from '@rstest/core';
import {ownApprover} from './timecards-own';
import {TIMECARDS_COPY} from './timecards-copy';
import {MANAGEMENT_CLOSE_COPY} from './management-close-copy';
import {MOBILE_ACCESS_COPY} from './mobile-access/copy';

describe('Owner authority and independent review wording',()=>{
  it('names an independent authorized reviewer for an Owner in both languages',()=>{
    expect(ownApprover(true,[],TIMECARDS_COPY.en).card).toBe('Another authorized reviewer approves your timecard.');
    expect(ownApprover(true,[],TIMECARDS_COPY.es).card).toBe('Otra persona autorizada aprueba tu tarjeta de tiempo.');
  });
  it('describes close-punch independence without assigning a superior manager',()=>{
    const message='Another authorized reviewer must close your punch.';
    expect(MANAGEMENT_CLOSE_COPY.en.message(message)).toBe(message);
    expect(MANAGEMENT_CLOSE_COPY.es.message(message)).toBe('Otra persona autorizada debe cerrar tu ponche.');
  });
  it('sends expired invitation holders to the actual authorized sender',()=>{
    expect(MOBILE_ACCESS_COPY.en.inviteInvalidBody).toBe('This link has expired or was already used. Ask an authorized Owner to send a new invitation.');
    expect(MOBILE_ACCESS_COPY.es.inviteInvalidBody).toBe('Este enlace venció o ya se usó. Pide a un dueño autorizado que te envíe una invitación nueva.');
  });
});
