import { emailActionDeadline, renderTransactionalEmail } from './transactional-email';

/** Untouched account contact templates retain their bilingual copy and direct links. */
export type AccountEmailContext = {companyName:string;firstName?:string|null;expiresAt?:string;timeZone?:string};
export type AccountEmail = {subject:string;text:string;html:string};
const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
function textValue(value:string,max:number):string{if(!value.trim()||Array.from(value).length>max||/[\u0000-\u001f\u007f]/.test(value))throw Error('Invalid account email context');return value.trim();}
function safeLink(value:string):URL{const url=new URL(value);if(url.username||url.password||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error('Invalid account email link');return url;}
function deadline(context:AccountEmailContext|undefined,lang:'en'|'es'):string{
 if(!context?.expiresAt)return '';
 const date=new Date(context.expiresAt);if(!Number.isFinite(date.getTime()))throw Error('Invalid account email expiry');
 const label=new Intl.DateTimeFormat(lang==='en'?'en-US':'es-PR',{dateStyle:'medium',timeStyle:'short',timeZone:context.timeZone??'UTC'}).format(date);
 return `\n${lang==='en'?'Use it before':'Úsalo antes de'} ${label} (${context.timeZone??'UTC'}).`;
}
function build(link:string,subjects:[string,string],bodies:[string,string],buttons:[string,string],context?:AccountEmailContext):AccountEmail{
 const url=safeLink(link),company=context?textValue(context.companyName,200):null;
 const person=context?.firstName?textValue(context.firstName,160):null;
 const subject=company&&!subjects[0].startsWith(company)?`${company}: ${subjects[0]} / ${subjects[1]}`:`${subjects[0]} / ${subjects[1]}`;
 const sections=bodies.map((body,i)=>`${person?(i===0?`Hi ${person},`:`Hola, ${person}:`)+'\n\n':''}${body}`);
 const section=(i:number)=>`<section lang="${i===0?'en':'es'}" style="padding:28px 28px 30px"><h1 style="font-size:23px;line-height:1.3;margin:0 0 18px;color:#173c3a">${escapeHtml(subjects[i])}</h1>${sections[i].split('\n\n').map(p=>p===link?`<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0B6E69;color:#fff;text-decoration:none;padding:14px 22px;border-radius:24px;font-weight:600">${escapeHtml(buttons[i])}</a></p><p style="font-size:12px;overflow-wrap:anywhere;word-break:break-word;color:#566460">${escapeHtml(link)}</p>`:`<p style="margin:0 0 16px;line-height:1.6;white-space:pre-line">${escapeHtml(p)}</p>`).join('')}</section>`;
 const logo=new URL('/images/nevora-wordmark.png',url.origin).href;
 return {subject,text:`${company?company+'\n\n':''}${sections[0]}\n\n—\n\n${sections[1]}`,html:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;background:#F2F5F4;color:#243734;font-family:Inter,Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word"><table role="presentation" style="width:100%;table-layout:fixed;font-family:Inter,Arial,sans-serif;border:0;border-spacing:0"><tr><td style="padding:24px 12px"><table role="presentation" style="width:100%;max-width:580px;table-layout:fixed;font-family:Inter,Arial,sans-serif;margin:auto;border-spacing:0;background:#fff;border-radius:22px"><tr><td><div style="padding:28px;background:#e3f0ec;border-radius:22px 22px 0 0"><img src="${escapeHtml(logo)}" width="148" alt="NEVORA" style="display:block;max-width:100%;height:auto">${company?`<p style="margin:14px 0 0;font-size:15px;color:#173c3a">${escapeHtml(company)}</p>`:''}</div>${section(0)}<hr style="border:0;border-top:1px solid #dce5e1;margin:0 28px">${section(1)}</td></tr></table></td></tr></table></body></html>`};
}
export function invitationEmail(link: string, employeeId?: string, context?: AccountEmailContext): Promise<AccountEmail> {
  safeLink(link);
  const company = context ? textValue(context.companyName, 200) : null;
  const person = context?.firstName ? textValue(context.firstName, 160) : null;
  const id = employeeId ? textValue(employeeId, 200) : null;

  return renderTransactionalEmail({
    subject: company ? `${company} invited you to NEVORA` : 'Activate your NEVORA account',
    preview: 'Create a password to view your schedule, hours, and pay.',
    link,
    heading: 'Set up your NEVORA account',
    body: [
      ...(person ? [`Hi ${person},`] : []),
      `${company ?? 'Your company'} uses NEVORA for schedules, hours, and pay. Create a password to access your account.`,
    ],
    action: 'Set up my account',
    detail: id ? `Employee ID: ${id}` : undefined,
    timing: context?.expiresAt
      ? emailActionDeadline(context.expiresAt)
      : 'This link works once and expires in 7 days.',
    help: 'If you did not expect this invitation, contact your company.',
  });
}

export function recoveryEmail(link: string, context?: AccountEmailContext): Promise<AccountEmail> {
  safeLink(link);
  const company = context ? textValue(context.companyName, 200) : null;
  const person = context?.firstName ? textValue(context.firstName, 160) : null;
  const subject = 'Reset your NEVORA password';

  return renderTransactionalEmail({
    subject: company ? `${company}: ${subject}` : subject,
    preview: 'Use this one-time link to choose a new password.',
    link,
    heading: subject,
    body: [
      ...(person ? [`Hi ${person},`] : []),
      `A password reset was requested for your ${company ?? 'NEVORA'} account.`,
    ],
    action: 'Choose a new password',
    timing: context?.expiresAt
      ? emailActionDeadline(context.expiresAt)
      : 'This link works once and expires 15 minutes after it was requested.',
    help: 'If you did not request this, keep your existing password and contact your manager.',
  });
}

export function passwordChangedEmail(origin: string, context?: AccountEmailContext): Promise<AccountEmail> {
  const link = safeLink(origin).origin + '/login';
  const company = context ? textValue(context.companyName, 200) : null;
  const person = context?.firstName ? textValue(context.firstName, 160) : null;
  const subject = 'Your NEVORA password was changed';

  return renderTransactionalEmail({
    subject: company ? `${company}: ${subject}` : subject,
    preview: 'Your password changed and every device was signed out.',
    link,
    heading: 'Your password was changed',
    body: [
      ...(person ? [`Hi ${person},`] : []),
      `The password for your ${company ?? 'NEVORA'} account changed, and every device was signed out.`,
    ],
    action: 'Sign in',
    help: 'If you did not change your password, contact your company right away.',
  });
}

/** Employee contact email confirmation (Jose, Nov 30, 2026): sent to the NEW contact address. The contact email changes
 * only when its owner opens the link and confirms; password reset emails keep going to the registered address. */
export function contactEmailConfirmEmail(link:string,context?:AccountEmailContext):AccountEmail{
 const company=context?textValue(context.companyName,200):'NEVORA';
 return build(link,['Confirm your contact email for NEVORA','Confirma tu correo de contacto para NEVORA'],[
  `You asked to use this address as your contact email for your ${company} account. Open the link and confirm to finish. Until you do, your contact email stays the same. Password reset emails still go to the email your account was set up with.${deadline(context,'en')}\n\n${link}\n\nIf you didn't ask for this, ignore this email. Nothing changes.`,
  `Pediste usar esta dirección como tu correo de contacto en tu cuenta de ${company}. Abre el enlace y confirma para terminar. Hasta que lo hagas, tu correo de contacto sigue igual. Los correos para restablecer tu contraseña siguen llegando al correo con el que se creó tu cuenta.${deadline(context,'es')}\n\n${link}\n\nSi no lo pediste, ignora este correo. No cambia nada.`,
 ],['Confirm email','Confirmar correo'],context);
}
/** Owner sign-in email change (Jose, Dec 6, 2026, option A): sent to the NEW address after the Owner entered their
 * current password. The sign-in and recovery email changes only when the link is opened. */
export function ownerEmailConfirmEmail(link:string,context?:AccountEmailContext):AccountEmail{
 const company=context?textValue(context.companyName,200):'NEVORA';
 return build(link,['Confirm your new sign-in email for NEVORA','Confirma tu nuevo correo para iniciar sesión en NEVORA'],[
  `You asked to sign in to your ${company} account with this address. Open the link and confirm to finish. Until you do, you keep signing in with your current email, and password reset emails still go there. This link works once.${deadline(context,'en')}\n\n${link}\n\nIf you didn't ask for this, ignore this email. Nothing changes.`,
  `Pediste usar esta dirección para iniciar sesión en tu cuenta de ${company}. Abre el enlace y confirma para terminar. Hasta que lo hagas, sigues iniciando sesión con tu correo actual y los correos para restablecer tu contraseña siguen llegando ahí. Este enlace funciona una sola vez.${deadline(context,'es')}\n\n${link}\n\nSi no lo pediste, ignora este correo. No cambia nada.`,
 ],['Confirm email','Confirmar correo'],context);
}
/** "a•••@example.com": enough for the old address's reader to recognise the new one without spelling it out. */
export function maskedEmail(email:string):string{
 const at=email.lastIndexOf('@');
 if(at<1)return '•••';
 return `${Array.from(email.slice(0,at))[0]}•••${email.slice(at)}`;
}
/** Owner sign-in email change: the notice to the OLD address once the new one is confirmed (Jose approved it with
 * option A). The new address is masked. */
export function signInEmailChangedEmail(origin:string,context:AccountEmailContext&{newEmail:string}):AccountEmail{
 const link=safeLink(origin).origin+'/support',company=textValue(context.companyName,200),masked=maskedEmail(textValue(context.newEmail,254));
 return build(link,['Your NEVORA sign-in email changed','Cambió tu correo para iniciar sesión en NEVORA'],[
  `The email you use to sign in to your ${company} account changed to ${masked}. Password reset emails now go there, not to this address.\n\nIf you did this, there's nothing else to do. If you didn't, contact NEVORA support right away.\n\n${link}`,
  `El correo que usas para iniciar sesión en tu cuenta de ${company} cambió a ${masked}. Los correos para restablecer tu contraseña ahora llegan ahí, no a esta dirección.\n\nSi fuiste tú, no tienes que hacer nada más. Si no fuiste tú, comunícate de inmediato con la ayuda de NEVORA.\n\n${link}`,
 ],['NEVORA support','Ayuda de NEVORA'],context);
}
/** Company closure (Jose, Dec 5, 2026; docs/native/company-closure-contract.md): one notice to each employee after
 * their workplace closed its NEVORA account. Every session already ended; the link is NEVORA's support page. */
export function workspaceClosedEmail(origin:string,context:AccountEmailContext&{supportEmail:string}):AccountEmail{
 const link=safeLink(origin).origin+'/support',company=textValue(context.companyName,200),mail=textValue(context.supportEmail,254);
 return build(link,[`${company} closed its NEVORA account`,`${company} cerró su cuenta de NEVORA`],[
  `${company} stopped using NEVORA, so you can't sign in to it anymore. Talk to ${company} about your schedule, hours and pay.\n\nYour records are kept for the periods the law requires, then deleted. To ask about your information, write to ${mail}.\n\n${link}`,
  `${company} dejó de usar NEVORA, así que ya no puedes iniciar sesión. Habla con ${company} sobre tu horario, tus horas y tu pago.\n\nTus registros se guardan por el tiempo que exige la ley y luego se eliminan. Si tienes preguntas sobre tu información, escribe a ${mail}.\n\n${link}`,
 ],['NEVORA support','Ayuda de NEVORA'],context);
}
/** Invite by QR code (Jose, Dec 7, 2026, "A, 15-minute QR"): a notice to the person's registered email once their
 * account was set up from a QR code at their workplace, so a setup they didn't do is visible to them. No link
 * besides NEVORA's support page. */
export function qrActivationNoticeEmail(origin:string,context:AccountEmailContext):AccountEmail{
 const link=safeLink(origin).origin+'/support',company=textValue(context.companyName,200);
 return build(link,['Your NEVORA account was set up','Se configuró tu cuenta de NEVORA'],[
  `Your ${company} account in NEVORA was set up from a QR code shown at your workplace, and a password was chosen for it.\n\nIf you did this, there's nothing else to do. If you didn't, tell ${company} and contact NEVORA support right away.\n\n${link}`,
  `Tu cuenta de ${company} en NEVORA se configuró con un código QR que se mostró en tu trabajo, y se escogió una contraseña para ella.\n\nSi fuiste tú, no tienes que hacer nada más. Si no fuiste tú, avísale a ${company} y comunícate de inmediato con la ayuda de NEVORA.\n\n${link}`,
 ],['NEVORA support','Ayuda de NEVORA'],context);
}
