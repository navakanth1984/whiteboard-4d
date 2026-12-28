// Makes the public web page from PRIVACY_POLICY.md:  node build-policy-page.mjs <output file>
// GitHub turns the Markdown into HTML, so this needs the gh tool to be signed in.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const policy = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'PRIVACY_POLICY.md'), 'utf8')
  .replaceAll('\r\n', '\n').replace(/^(\*\*.*)$/gm, '$1  '); // keep the date, name and contact on separate lines
const blanks = policy.match(/\[[A-Z ]+\](?!\()/g);
if (blanks) {
  console.error(`PRIVACY_POLICY.md still has blanks to fill in: ${blanks.join(', ')}`);
  process.exit(1);
}
const body = execFileSync('gh', ['api', 'markdown', '-f', 'mode=markdown', '-F', 'text=@-'], { input: policy, encoding: 'utf8' })
  .replace(/<div class="markdown-heading"><(h\d)[^>]*>(.*?)<\/\1>.*?<\/div>/g, '<$1>$2</$1>'); // drop GitHub's empty heading links

fs.writeFileSync(process.argv[2], `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy Policy for BLEUUBOARD 4D</title>
<style>
:root { color-scheme: light dark; --text: #1b2333; --page: #fff; --line: #cfd6e4; --link: #0b57d0; }
@media (prefers-color-scheme: dark) { :root { --text: #e4e9f4; --page: #0d1220; --line: #38435c; --link: #9cc2ff; } }
body { margin: 0; background: var(--page); color: var(--text); font: 17px/1.6 system-ui, sans-serif; }
main { max-width: 42rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; overflow-wrap: anywhere; }
h1 { font-size: 1.9rem; line-height: 1.2; }
h2 { font-size: 1.3rem; margin-top: 2.2rem; }
a { color: var(--link); }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid var(--line); padding: .5rem .7rem; text-align: left; vertical-align: top; }
</style>
</head>
<body>
<main>
${body.trim()}
</main>
</body>
</html>
`);
console.log(`Wrote ${process.argv[2]}`);
