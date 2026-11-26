'use strict';

// Her eyes on your local network: who's on it (the router, other PCs, phones, a printer, a TV…, with their names when
// they give them), what one device is (by the services it answers on: shared folders, a printer, a camera, a web
// page), its shared folders, and the router's page or a share opened for you. Only looking: nothing on the network
// is changed from here (the fixes are in doctor.js: fix_pc).

const { ps } = require('./doctor');

const WIN = process.platform === 'win32';
const HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[\p{L}\p{N}][\p{L}\p{N}.-]{0,252})$/u; // an address or a name, nothing else

// every address of your /24 woken at once (in parallel, 0.4 s each), then the neighbours Windows knows, with names
const DEVICES = `$cfg = Get-NetIPConfiguration | Where-Object { $_.NetAdapter.Status -eq 'Up' -and $_.IPv4DefaultGateway } | Select-Object -First 1
if (-not $cfg) { '{"error":"not connected to a network"}'; return }
$ip = @($cfg.IPv4Address.IPAddress)[0]; $gw = @($cfg.IPv4DefaultGateway.NextHop)[0]; $prefix = @($cfg.IPv4Address.PrefixLength)[0]
$base = ($ip -split '\\.')[0..2] -join '.'
$pings = 1..254 | ForEach-Object { (New-Object System.Net.NetworkInformation.Ping).SendPingAsync("$base.$_", 400) }
try { [void][Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]$pings, 4000) } catch { }
$alive = @{}
for ($i = 1; $i -le 254; $i++) { $t = $pings[$i - 1]; if ($t.Status -eq 'RanToCompletion' -and $t.Result.Status -eq 'Success') { $alive["$base.$i"] = $t.Result.RoundtripTime } }
$n = @(Get-NetNeighbor -AddressFamily IPv4 -InterfaceIndex $cfg.InterfaceIndex | Where-Object { $_.IPAddress -like "$base.*" -and $_.LinkLayerAddress -and $_.LinkLayerAddress -notmatch '^(FF-){5}FF$|^(00-){5}00$' -and $_.State -ne 'Unreachable' })
$ips = @(@($alive.Keys) + @($n | ForEach-Object { $_.IPAddress }) + @($ip) | Sort-Object -Unique)
$tasks = @{}
foreach ($a in $ips) { $tasks[$a] = [System.Net.Dns]::GetHostEntryAsync($a) }
try { [void][Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($tasks.Values), 3000) } catch { }
$list = foreach ($a in ($ips | Sort-Object { [version]$_ })) {
  $t = $tasks[$a]; $name = if ($t.Status -eq 'RanToCompletion' -and $t.Result.HostName -ne $a) { $t.Result.HostName } else { '' }
  $mac = ($n | Where-Object IPAddress -eq $a | Select-Object -First 1).LinkLayerAddress
  [pscustomobject]@{ ip = $a; name = $name; mac = $mac; ping_ms = $alive[$a]; is = $(if ($a -eq $gw) { 'router' } elseif ($a -eq $ip) { 'this PC' } else { '' }) }
}
[pscustomobject]@{ this_pc = "$ip/$prefix"; router = $gw; adapter = $cfg.InterfaceAlias; count = @($list).Count; devices = @($list) } | ConvertTo-Json -Depth 4 -Compress`;

// what a device is: the services it answers on, its name, its shared folders
const DEVICE = (host) => `$h = '${host}'
$ports = @{ 80 = 'web page (http)'; 443 = 'web page (https)'; 445 = 'shared folders (SMB)'; 139 = 'shared folders (NetBIOS)'; 3389 = 'Remote Desktop'; 22 = 'SSH'; 9100 = 'printer (RAW)'; 631 = 'printer (IPP)'; 515 = 'printer (LPD)'; 554 = 'camera / video stream (RTSP)'; 8080 = 'web page (8080)'; 5000 = 'NAS / web (5000)'; 8009 = 'Chromecast / smart TV'; 8008 = 'Chromecast / smart TV'; 62078 = 'iPhone / iPad'; 5555 = 'Android (adb)'; 53 = 'DNS (a router)' }
$checks = foreach ($p in $ports.Keys) { $c = New-Object Net.Sockets.TcpClient; [pscustomobject]@{ port = $p; client = $c; wait = $c.BeginConnect($h, $p, $null, $null) } }
Start-Sleep -Milliseconds 700
$open = @(foreach ($x in $checks) { if ($x.client.Connected) { "$($x.port): $($ports[$x.port])" }; $x.client.Close() })
$name = try { [System.Net.Dns]::GetHostEntry($h).HostName } catch { '' }
$shares = @()
if ($open -match '^(445|139):') { $shares = @(net view "\\\\$h" /all 2>&1 | ForEach-Object { "$_".TrimEnd() } | Where-Object { $_ -and $_ -notmatch '^-+$|^(?:Shared resources|Общие ресурсы|Share name|Имя общего ресурса|The command|Команда|System error|Системная ошибка)' } | Select-Object -First 25) }
$ping = (New-Object System.Net.NetworkInformation.Ping).Send($h, 800)
[pscustomobject]@{ host = $h; name = $name; answers_ping = $ping.Status -eq 'Success'; ping_ms = $ping.RoundtripTime; open_services = $open; shared_folders = $shares } | ConvertTo-Json -Depth 4 -Compress`;

const parse = (out) => {
  try { return JSON.parse(out); } catch { return out; }
};

/**
 * local_network: { action: 'devices' | 'device' | 'open', host? }. `open` opens the router's page (host empty or the
 * router), or a device's shared folders (\\host, \\host\share) in Explorer, through `opener`.
 */
async function act({ action = 'devices', host = '' } = {}, { openUrl, openPath } = {}) {
  if (!WIN) return { ok: false, error: 'only on Windows' };
  const h = String(host || '').trim().replace(/^\\\\/, '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (action === 'devices') {
    const res = await ps(DEVICES, 60000);
    const data = parse(res.output);
    return data?.error ? { ok: false, error: data.error } : { ok: true, network: data };
  }
  if (action === 'device') {
    if (!HOST.test(h)) return { ok: false, error: 'which device? give its address (192.168.1.20) or its name' };
    const res = await ps(DEVICE(h.replace(/'/g, "''")), 30000);
    return { ok: true, device: parse(res.output) };
  }
  if (action === 'open') {
    // a share (\\PC\folder): in Explorer; else the device's web page (the router's settings)
    const raw = String(host || '').trim();
    if (/^\\\\[^\\/:*?"<>|]+(?:\\[^\\/:*?"<>|]+)*\\?$/.test(raw)) {
      const err = await openPath?.(raw);
      return err ? { ok: false, error: err } : { ok: true, opened: raw };
    }
    let target = h;
    if (!target) {
      const gw = (await ps("@(Get-NetIPConfiguration | Where-Object { $_.NetAdapter.Status -eq 'Up' -and $_.IPv4DefaultGateway })[0].IPv4DefaultGateway.NextHop", 20000)).output.trim();
      if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(gw)) return { ok: false, error: 'no router found (not connected?)' };
      target = gw;
    }
    if (!HOST.test(target)) return { ok: false, error: 'not an address' };
    const url = /^https?:\/\//.test(String(host)) ? String(host) : `http://${target}`;
    await openUrl?.(url);
    return { ok: true, opened: url, note: 'the router\'s login is usually on its sticker (admin/admin, or written under it)' };
  }
  return { ok: false, error: `unknown action "${action}"` };
}

module.exports = { act, DEVICES, DEVICE, HOST };
