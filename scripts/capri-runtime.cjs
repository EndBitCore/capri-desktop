'use strict';
// Keep Electron's original binary available for tests and upgrades.
if (process.platform !== 'win32') process.exit(0);
const fs = require('node:fs');
const path = require('node:path');
const source = require('electron');
const target = path.join(path.dirname(source), 'Capri.exe');
const icon = path.resolve(__dirname, '../assets/icons/capri.ico');
if (fs.existsSync(target) && [source, icon, __filename].every(file =>
  fs.statSync(file).mtimeMs <= fs.statSync(target).mtimeMs)) process.exit(0);
const {NtExecutable, NtExecutableResource, Resource, Data} = require('resedit');
const exe = NtExecutable.from(fs.readFileSync(source), {ignoreCert:true});
const resources = NtExecutableResource.from(exe);
const icons = Data.IconFile.from(fs.readFileSync(icon)).icons.map(entry => entry.data);
for (const group of Resource.IconGroupEntry.fromEntries(resources.entries)) {
  Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, icons);
}
for (const version of Resource.VersionInfo.fromEntries(resources.entries)) {
  for (const lang of version.getAllLanguagesForStringValues()) {
    version.setStringValues(lang, {ProductName:'Capri', FileDescription:'Capri',
      InternalName:'Capri', OriginalFilename:'Capri.exe'});
  }
  version.outputToResourceEntries(resources.entries);
}
resources.outputResource(exe);
fs.writeFileSync(target + '.tmp', Buffer.from(exe.generate()));
fs.renameSync(target + '.tmp', target);
