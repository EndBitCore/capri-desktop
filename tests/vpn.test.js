'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseKey, makeConfig } = require('../src/main/vpn');
test('VLESS Reality, WS and TLS parameters survive import', () => {
  const p = parseKey('vless://123@example.com:443?security=reality&pbk=public&sid=ab&sni=tls.example&type=ws&path=%2Fsocket&host=ws.example');
  assert.equal(p.type,'vless'); assert.equal(p.tls,true);
  assert.equal(p['reality-opts']['public-key'],'public');
  assert.equal(p['ws-opts'].path,'/socket'); assert.equal(p.servername,'tls.example');
});
test('SS, Trojan, Hysteria2 and VMess import', () => {
  assert.equal(parseKey('ss://' + Buffer.from('aes-128-gcm:secret').toString('base64url') + '@example.com:443').password,'secret');
  assert.equal(parseKey('trojan://secret@example.com:443').type,'trojan');
  assert.equal(parseKey('hy2://secret@example.com:443').type,'hysteria2');
  assert.equal(parseKey('vmess://' + Buffer.from(JSON.stringify({add:'example.com',port:'443',id:'id',net:'ws',path:'/ws',tls:'tls'})).toString('base64'))['ws-opts'].path,'/ws');
});
test('Bypass rules precede VPN catch-all, URL normalizes to domain', () => {
  const c = makeConfig({key:'trojan://secret@example.com:443',mode:'tun',route:'all',domains:'https://example.org/page',programs:'game.exe'});
  assert.deepEqual(c.rules,['DOMAIN-SUFFIX,example.org,DIRECT','PROCESS-NAME,game.exe,DIRECT','MATCH,Capri']);
  assert.equal(c.tun.enable,true); assert.equal(c['allow-lan'],false);
  assert.equal(makeConfig({key:'trojan://secret@example.com:443',mode:'proxy',route:'direct'}).rules.at(-1),'MATCH,DIRECT');
});
test('Reject malformed rules, unsupported keys and insecure TLS', () => {
  assert.throws(() => makeConfig({key:'trojan://secret@example.com:443',mode:'tun',route:'all',domains:'example.org,DIRECT'}));
  assert.throws(() => parseKey('unsupported://a@example.com:443'));
  assert.throws(() => parseKey('trojan://secret@example.com:443?allowInsecure=1'));
});
