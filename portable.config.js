// The portable build (npm run dist:portable): a folder with Capri.exe, zipped. Unzip it on a USB stick and run
// Capri.exe from there: no install, no Node.js. A "portable" file next to the exe tells her to keep everything (her
// settings, log, file index, the downloaded brain and ears) in CapriData beside her, on the stick.
const base = require('./package.json').build;

module.exports = {
  ...base,
  extraFiles: [{ from: 'tools/portable', to: '.' }, { from: 'tools/portable-readme.txt', to: 'README.txt' }],
  win: { ...base.win, target: [{ target: 'zip', arch: ['x64'] }] },
  artifactName: 'Capri-Portable-${version}.${ext}',
};
