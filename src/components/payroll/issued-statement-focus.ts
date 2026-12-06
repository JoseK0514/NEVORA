/** A disabled fieldset drops keyboard focus to body. Restore only the submit
 * interaction we own, after React has re-enabled it; never override a later
 * focus/pointer choice or a different workspace's form. */
export function trackIssuedStatementFocus(form: HTMLFormElement) {
  const doc = form.ownerDocument, target = doc.activeElement;
  if (!(target instanceof HTMLElement) || !form.contains(target)) return { restore() {}, cancel() {} };
  let moved = false, finished = false;
  const focus = (event: Event) => { if (event.target !== doc.body && event.target !== target) moved = true; };
  const pointer = (event: Event) => { if (!(event.target instanceof Node) || !target.contains(event.target)) moved = true; };
  const blur = () => { moved = true; };
  doc.addEventListener('focusin', focus);
  doc.addEventListener('pointerdown', pointer, true);
  doc.defaultView?.addEventListener('blur', blur);
  const cancel = () => {
    finished = true;
    doc.removeEventListener('focusin', focus);
    doc.removeEventListener('pointerdown', pointer, true);
    doc.defaultView?.removeEventListener('blur', blur);
  };
  return {
    cancel,
    restore() {
      if (finished) return;
      cancel();
      if (!moved && form.isConnected && target.isConnected && doc.visibilityState === 'visible'
        && !target.matches(':disabled') && (doc.activeElement === doc.body || doc.activeElement === target)) {
        target.focus({ preventScroll: true });
      }
    },
  };
}
