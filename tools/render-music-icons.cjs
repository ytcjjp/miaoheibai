const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'app/src/main/res/drawable-nodpi');
(async () => {
  fs.mkdirSync(output, { recursive: true });
  for (const [name, source] of [['queue', 'list-todo'], ['close', 'x']]) {
    await sharp(path.join(root, 'app/src/main/assets/icons', source + '.svg')).resize(64, 64).png()
      .toFile(path.join(output, 'music_icon_' + name + '.png'));
  }
  const mask = await sharp(path.join(root, 'app/src/main/assets/icons/music-2.svg')).resize(64, 64).png().toBuffer();
  await sharp({ create: { width: 64, height: 64, channels: 4, background: '#ffffff' } })
    .composite([{ input: mask, blend: 'dest-in' }]).png().toFile(path.join(output, 'music_notification.png'));
})().catch(error => { console.error(error); process.exitCode = 1; });
