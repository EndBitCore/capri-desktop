'use strict';
const {powershell}=require('./apps');
const quote=value=>"'"+String(value).replace(/'/g,"''")+"'";
async function write(files,move,{includeImage=false,text}={}){
 if(process.platform!=='win32')return;
 const imageSnippet=includeImage&&!move&&files.length===1
  ?"; try { Add-Type -AssemblyName System.Drawing; $img=[System.Drawing.Image]::FromFile($files[0]); try { $bmp=[System.Drawing.Bitmap]::new($img); $data.SetImage($bmp) } finally { $img.Dispose() } } catch {}"
  :'';
 const textSnippet=typeof text==='string'&&text ? `; $data.SetText(${quote(text)})` : '';
 const script=`Add-Type -AssemblyName System.Windows.Forms; $files=[System.Collections.Specialized.StringCollection]::new(); @(${files.map(quote).join(',')}) | ForEach-Object { [void]$files.Add($_) }; $data=[System.Windows.Forms.DataObject]::new(); $data.SetFileDropList($files); $data.SetData('Preferred DropEffect',[System.IO.MemoryStream]::new([byte[]]@(${move?2:1},0,0,0)))${imageSnippet}${textSnippet}; [System.Windows.Forms.Clipboard]::SetDataObject($data,$true); 'ok'`;
 const result=await powershell(script);if(String(result).trim()!=='ok')throw Error('Windows не разрешила изменить буфер файлов. Повторите копирование.');
}
async function read(){
 if(process.platform!=='win32')return undefined;
 const result=await powershell("Add-Type -AssemblyName System.Windows.Forms; if([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { $data=[System.Windows.Forms.Clipboard]::GetDataObject(); $effect=$data.GetData('Preferred DropEffect'); $move=$false; if($effect -is [System.IO.MemoryStream]) { $effect.Position=0; $move=($effect.ReadByte() -band 2) -ne 0 }; [pscustomobject]@{ files=@([System.Windows.Forms.Clipboard]::GetFileDropList() | ForEach-Object { [string]$_ }); move=$move } | ConvertTo-Json -Compress } else { 'null' }");
 return JSON.parse(String(result).trim());
}
module.exports={write,read};
