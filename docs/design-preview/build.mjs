/* Joins the real stylesheet, icons and sample screens into one HTML file.
   Usage: node docs/design-preview/build.mjs <output.html> */
import { readFileSync, writeFileSync } from 'node:fs';

const at = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = ['tokens', 'base', 'layout', 'components'].map((name) => at(`../../src/styles/${name}.css`)).join('\n');
const js = [at('../../src/icons/icons.js'), at('./text.js'), at('./preview.js')].join('\n').replace(/^import .*$/gm, '').replace(/^export /gm, '');

writeFileSync(process.argv[2], `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>TDA Accounting design</title>
<meta name="claude:search" content="Interactive design preview of an accounting app for tracking spending and income in USD and LBP. Click through the overview, new entry, entries, budgets, calendar, settings, admin and sign-in screens in English, Arabic or French, light or dark. Deep green navigation, white panels and marigold highlights. All figures are samples.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap">
<style>
${css}
/* Preview bar only, not part of the app */
#bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; padding: 6px 16px; background: var(--surface-sunken); font-size: var(--text-xs); }
#bar span { margin-inline-end: auto; }
#bar select, #bar button { min-height: 36px; padding-inline: 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); }
#content:focus { outline: 0; }
</style>
</head>
<body>
<div id="bar"></div>
<div id="root"></div>
<dialog class="nav-sheet on-deep" id="sheet"></dialog>
<div class="toast" id="toast" role="status" hidden></div>
<script type="module">
${js}
</script>
</body>
</html>
`);
