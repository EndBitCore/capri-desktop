import test from 'node:test';
import assert from 'node:assert/strict';
import {songLine,cleanTitle} from '../src/renderer/js/songs.js';
globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
const {Pc}=await import('../src/renderer/js/pc.js');
test('music starts silently, including favourites and Night City songs',()=>{
 for(const title of ['In Love With Myself','I Really Want to Stay at Your House','Another song'])assert.equal(songLine({playing:true,title},'ru',{},1e9),null);
 let calls=0;const receiver={panel:{say(){calls++;}},voice:{play(){calls++;}}};Pc.prototype.onMusic.call(receiver,{playing:true,title:'In Love With Myself'});assert.equal(calls,0);assert.match(receiver.songKey,/In Love With Myself/);
});
test('music metadata titles remain clean',()=>{assert.deepEqual(cleanTitle('Artist - Song (Official Video) [4K]',''),{song:'Song',artist:'Artist'});});
