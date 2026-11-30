$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object Windows.Forms.Form
try {
    $null = $form.Handle
    while ($null -ne ($line = [Console]::In.ReadLine())) {
        try {
            $request = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
            if (-not ([Windows.Forms.Control]::MouseButtons -band [Windows.Forms.MouseButtons]::Left)) {
                [Console]::WriteLine('None')
                continue
            }
            $data = New-Object Windows.Forms.DataObject
            $paths = New-Object Collections.Specialized.StringCollection
            $paths.AddRange([string[]] $request.paths)
            $data.SetFileDropList($paths)
            $preferred = if ($request.copy) { 1 } else { 2 }
            $data.SetData('Preferred DropEffect', [IO.MemoryStream]::new([BitConverter]::GetBytes([int]$preferred)))
            $effects = [Windows.Forms.DragDropEffects]::Copy -bor [Windows.Forms.DragDropEffects]::Move
            $result = $form.DoDragDrop($data, $effects)
            [Console]::WriteLine([string] $result)
        } catch { [Console]::WriteLine('Error') }
    }
} finally {
    $form.Dispose()
}
