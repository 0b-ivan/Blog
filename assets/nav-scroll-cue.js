(() => {
  const mobile = globalThis.matchMedia('(max-width: 620px)');

  // Which primary-nav entry a path belongs to; one place for every view, so
  // each page (articles, tags, archive, status included) shows its section.
  const SECTIONS = [
    [/^\/(posts|preview)\//, '/#posts'],
    [/^\/tags(\/|$)/, '/#topics'],
    [/^\/snippets(\/|$)/, '/snippets/'],
    [/^\/glossary(\/|$)/, '/glossary'],
    [/^\/knowledge(\/|$)/, '/knowledge'],
    [/^\/(archive|history)(\/|$)/, '/archive'],
    [/^\/status(\/|$)/, '/status']
  ];

  // "Wissen" disclosure: toggles its menu, closes on Escape, outside click
  // and when focus leaves; shows as current when one of its pages is open.
  const setupGroups = (nav) => {
    nav.querySelectorAll('[data-nav-group]').forEach((group) => {
      const toggle = group.querySelector('.nav-group__toggle');
      if (!toggle) return;
      const setOpen = (open) => {
        toggle.setAttribute('aria-expanded', String(open));
        group.classList.toggle('is-open', open);
      };
      group.classList.toggle('is-current', Boolean(group.querySelector('a[aria-current="page"]')));
      toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && group.classList.contains('is-open')) {
          setOpen(false);
          toggle.focus();
        }
      });
      group.addEventListener('focusout', (event) => {
        if (!group.contains(event.relatedTarget)) setOpen(false);
      });
      globalThis.document.addEventListener('click', (event) => {
        if (!group.contains(event.target)) setOpen(false);
      });
    });
  };

  const markCurrent = (nav) => {
    const path = globalThis.location.pathname;
    const match = SECTIONS.find(([pattern]) => pattern.test(path));
    nav.querySelectorAll('a').forEach((link) => {
      if (match && link.getAttribute('href') === match[1]) {
        link.setAttribute('aria-current', 'page');
      } else if (link.getAttribute('aria-current') === 'page') {
        link.removeAttribute('aria-current');
      }
    });
  };

  globalThis.document.querySelectorAll('.site-header').forEach((header) => {
    const nav = header.querySelector('.main-nav');
    if (!nav) return;

    markCurrent(nav);
    setupGroups(nav);

    let interacted = false;

    const update = () => {
      const overflow = mobile.matches && nav.scrollWidth > nav.clientWidth + 4;
      const atEnd = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4;

      header.classList.toggle('has-nav-overflow', overflow);
      header.classList.toggle('nav-scroll-cue', overflow && !interacted && !atEnd);
    };

    nav.addEventListener('scroll', () => {
      if (nav.scrollLeft > 4) interacted = true;
      update();
    }, { passive: true });

    mobile.addEventListener?.('change', update);
    globalThis.addEventListener('resize', update, { passive: true });
    globalThis.requestAnimationFrame(update);
  });
})();
