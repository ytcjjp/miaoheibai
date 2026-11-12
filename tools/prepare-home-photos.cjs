const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..'), assetRoot = path.join(root, 'app/src/main/assets');
const choices = require('./home-photo-selection.json'), base = require('../app/src/main/assets/recipes/data.js');
const sourceCommit = require('./recipe-selection.json').commit;
const oldSources = require('../app/src/main/assets/recipes/photo-sources.json');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
(async () => {
  const plan = [], unique = new Map(), covers = {}, sources = {}, credits = {};
  fs.mkdirSync(path.join(root, '.toolchain/home-photo-downloads'), { recursive: true });
  for (const choice of Object.values(choices)) {
    if (choice.from) continue;
    const key = hash(choice.commons ? 'commons/' + choice.commons : choice.howto).slice(0, 20);
    if (unique.has(key)) continue;
    const item = { key, commons: choice.commons || null, target: path.join(root, '.toolchain/home-photo-downloads', key),
      url: choice.howto ? 'https://raw.githubusercontent.com/Anduin2017/HowToCook/' + sourceCommit + '/' + choice.howto.split('/').map(encodeURIComponent).join('/') : null };
    plan.push(item); unique.set(key, item);
  }
  fs.writeFileSync(path.join(root, '.toolchain/home-photo-plan.json'), JSON.stringify(plan, null, 2));
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'download-home-photos.ps1')], { stdio: 'inherit', windowsHide: true });
  const metadata = readJson(path.join(root, '.toolchain/home-photo-metadata.json'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage(); await page.route('**/*', route => route.abort());
    for (const [name, choice] of Object.entries(choices)) {
      let image;
      if (choice.from) {
        const recipe = base.recipes.find(recipe => recipe.name === choice.from || (recipe.aliases || []).includes(choice.from));
        if (!recipe) throw new Error('Unknown reference dish: ' + choice.from);
        image = recipe.image; sources[image] = oldSources[image];
      } else {
        const key = hash(choice.commons ? 'commons/' + choice.commons : choice.howto).slice(0, 20), item = unique.get(key);
        image = 'recipes/photos/' + key + '.webp';
        const bytes = fs.readFileSync(item.target);
        if (bytes.length > 24 * 1024 * 1024) throw new Error('Photo too large: ' + name);
        await sharp(bytes).rotate().resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true }).webp({ quality: 76 }).toFile(path.join(assetRoot, image));
        const checksum = hash(fs.readFileSync(path.join(assetRoot, image)));
        if (choice.commons) {
          const info = metadata[key], meta = info.extmetadata;
          const author = await page.evaluate(html => new DOMParser().parseFromString(html, 'text/html').body.textContent.trim().replace(/\s+/g, ' '), meta.Artist.value);
          const credit = { author, title: choice.commons, license: meta.LicenseShortName.value, licenseUrl: meta.LicenseUrl ? meta.LicenseUrl.value : 'https://creativecommons.org/publicdomain/mark/1.0/',
            page: info.descriptionurl, original: info.url, changed: 'Resized and converted to WebP' };
          sources[image] = { ...credit, kind: 'commons', sha256: checksum }; credits[image] = credit;
        } else sources[image] = { path: choice.howto, sha256: checksum };
      }
      covers[name] = { image, note: choice.note || '' };
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(__dirname, 'home-recipe-photos.json'), JSON.stringify({ covers, sources }, null, 2) + '\n');
  fs.writeFileSync(path.join(assetRoot, 'recipes/photo-credits.js'), 'window.RecipePhotoCredits=' + JSON.stringify(credits, null, 2) + ';\n');
  console.log('Prepared covers and attribution for ' + Object.keys(covers).length + ' home recipes.');
})().catch(error => { console.error(error); process.exitCode = 1; });
