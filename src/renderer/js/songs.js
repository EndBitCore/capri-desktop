export function cleanTitle(title = '', artist = '') {
  let song = String(title || '').replace(/\s*[([](?:official|lyrics?|audio|video|mv|hd|4k|hq|visuali[sz]er|music video|текст|клип|премьера)[^)\]]*[)\]]/gi, '').trim();
  let who = String(artist || '').replace(/\s*-\s*topic$/i, '').trim();
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(song);
  if (dash && (!who || /youtube|vevo|official/i.test(who) || dash[1].toLowerCase().includes(who.toLowerCase()))) { who = dash[1].trim(); song = dash[2].trim(); }
  return { song, artist: who };
}


// Starting music never produces an unsolicited scripted line.
export function songLine(){return null;}
