/** Native keyboard focus may scroll on the next animation frame. Observe the
 * real focused control inside the fixed-navigation bounds; never scroll it or
 * loosen the complete-visibility requirement on the test's behalf. */
export async function waitForCommunicationFocus(page, action, { timeout = 1500 } = {}) {
  const element = await action.elementHandle();
  if (!element) throw Error('The acknowledgement control is absent');
  try {
    const sample = await page.waitForFunction(e => {
      const r = e.getBoundingClientRect();
      const header = document.querySelector('.mobile-header')?.getBoundingClientRect();
      const nav = document.querySelector('.mobile-nav')?.getBoundingClientRect();
      const focused = {
        active: e === document.activeElement,
        documentFocused: document.hasFocus(),
        top: r.top,
        bottom: r.bottom,
        minimum: header?.height ? header.bottom : 0,
        maximum: nav?.height ? nav.top : innerHeight,
      };
      return focused.active && focused.top >= focused.minimum && focused.bottom <= focused.maximum ? focused : false;
    }, element, { polling: 'raf', timeout });
    try { return await sample.jsonValue(); } finally { await sample.dispose(); }
  } finally { await element.dispose(); }
}
