// Page-wide accessibility basics applied to every HTML response:
// a skip link as the first focusable element and a #main target on <main>.
const SKIP_LINK = '<a class="skip-link" href="#main">Zum Inhalt springen</a>';

function addMainLandmarkId(html) {
  return html.replace(/<main\b([^>]*)>/i, (tag, attributes) => (
    /\bid\s*=/i.test(attributes) ? tag : `<main id="main"${attributes}>`
  ));
}

function addSkipLink(html) {
  let output = String(html || '');
  if (!/<body\b[^>]*>/i.test(output) || !/<main\b/i.test(output) || output.includes('class="skip-link"')) {
    return output;
  }
  output = addMainLandmarkId(output);
  const mainId = (output.match(/<main\b[^>]*\bid="([^"]+)"/i) || [])[1] || 'main';
  const link = SKIP_LINK.replace('href="#main"', `href="#${mainId}"`);
  return output.replace(/<body\b[^>]*>/i, (body) => `${body}\n    ${link}`);
}

function a11yTransform(html) {
  return addSkipLink(html);
}

module.exports = { addSkipLink, a11yTransform };
