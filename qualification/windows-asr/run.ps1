# Q-ASR-1 actual Windows public read-speech A/B only. Requires exact official Node binary, pinned public read-speech fixtures, admin for scoped temporary firewall rules.
param([Parameter(Mandatory)][string]$NodeExe,[Parameter(Mandatory)][string]$Repo,[Parameter(Mandatory)][string]$VoiceRoot,[Parameter(Mandatory)][string]$DeadlineUtc)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$deadline=[DateTime]::Parse($DeadlineUtc,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime()
$phase='preflight';$code='HOLD';$receipt=$null
$root=Join-Path ([IO.Path]::GetTempPath()) ('pair-q-asr-'+[guid]::NewGuid().ToString('N'))
$rule='PAIR-Q-ASR-'+[guid]::NewGuid().ToString('N')
$node=Join-Path $root 'node.exe'
$clean=$false
function Check-Deadline { if([DateTime]::UtcNow -ge $deadline){throw 'Q-ASR time budget exhausted'} }
function Hash-File($p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() }
function Verify-File($p,$hash,$size) { if((Get-Item -LiteralPath $p).Length -ne $size -or (Hash-File $p) -ne $hash){throw 'pinned download/member mismatch'} }
function Download-Exact($url,$out,$sha,$bytes) { Check-Deadline; $remaining=[Math]::Floor(($deadline-[DateTime]::UtcNow).TotalSeconds); if($remaining -lt 1){throw 'deadline exhausted'}; & curl.exe --fail --silent --show-error --location --proto '=https' --max-time ([Math]::Min($remaining,180)) --output $out $url 2>$null; if($LASTEXITCODE){throw 'official download failed'}; Verify-File $out $sha $bytes }
function Download-Integrity($url,$out,$integrity) { Check-Deadline; $remaining=[Math]::Floor(($deadline-[DateTime]::UtcNow).TotalSeconds); if($remaining -lt 1){throw 'deadline exhausted'}; & curl.exe --fail --silent --show-error --location --proto '=https' --max-time ([Math]::Min($remaining,90)) --output $out $url 2>$null; if($LASTEXITCODE){throw 'official npm download failed'}; $sha=[System.Security.Cryptography.SHA512]::Create(); $stream=[IO.File]::OpenRead($out); try{$actual=[Convert]::ToBase64String($sha.ComputeHash($stream))} finally{$stream.Dispose();$sha.Dispose()}; if($actual -ne $integrity){throw 'npm lock integrity mismatch'} }
function Extract-Tar($archive,$out) { New-Item -ItemType Directory -Path $out | Out-Null; $entries=@(& tar.exe -tf $archive 2>$null);if($LASTEXITCODE -or $entries.Count -eq 0 -or $entries.Count -gt 10000){throw 'archive roster failure'}; foreach($e in $entries){if($e -match '(^[/\\]|(^|/)\.\.(/|$)|\\|:)' -or $e -notmatch '^[A-Za-z0-9@_.+/-]+$'){throw 'unexpected archive member'}};& tar.exe -xf $archive -C $out 2>$null;if($LASTEXITCODE){throw 'archive extraction failed'}; if(@(Get-ChildItem -LiteralPath $out -Recurse -Force | Where-Object {$_.Attributes -band [IO.FileAttributes]::ReparsePoint}).Count){throw 'unexpected archive reparse member'} }
function Invoke-Node($nodeArgs,$timeout=150) {
 Check-Deadline
 # PowerShell 7 uses ProcessStartInfo.ArgumentList so paths and JSON tokens stay exact.
 $psi=[Diagnostics.ProcessStartInfo]::new();$psi.FileName=$node;$psi.UseShellExecute=$false;$psi.WorkingDirectory=$root;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 foreach($a in $nodeArgs){$psi.ArgumentList.Add([string]$a)}
 foreach($key in @($psi.Environment.Keys)){if($key -notin @('SystemRoot','WINDIR','TEMP','TMP','PATH','COMSPEC')){$null=$psi.Environment.Remove($key)}}
 $psi.Environment['TEMP']=$root;$psi.Environment['TMP']=$root;$psi.Environment['PATH']=(Join-Path $env:SystemRoot 'System32');$psi.Environment['PAIR_ASR_ROOT']=$root
 $p=[Diagnostics.Process]::Start($psi)
 try{$o=$p.StandardOutput.ReadToEndAsync();$e=$p.StandardError.ReadToEndAsync();$ms=[Math]::Min($timeout*1000, [Math]::Max(1,[int](($deadline-[DateTime]::UtcNow).TotalMilliseconds)));if(-not $p.WaitForExit($ms)){$p.Kill($true);if(-not $p.WaitForExit(5000)){throw 'owned Node did not exit'};throw 'isolated Node deadline'};if(-not $o.Wait(5000) -or -not $e.Wait(5000)){throw 'owned output handles did not close'};$s=$o.GetAwaiter().GetResult();$errText=$e.GetAwaiter().GetResult();if($s.Length -gt 65536 -or $errText.Length -gt 65536){throw 'output bound exceeded'};if($p.ExitCode -ne 0){if($phase -eq 'source-stage'){try{$typed=$s.Trim()|ConvertFrom-Json;if($typed.status -eq 'HOLD' -and $typed.code -in @('SOURCE_PINS','SOURCE_PATH','SOURCE_FILE_MISSING','SOURCE_FILE_TYPE','SOURCE_SHA_MISMATCH','SOURCE_WRITE','SOURCE_RECEIPT')){Write-Host ('Q_ASR_SOURCE_HOLD='+$typed.code)}}catch{}};throw 'isolated Node failed'};return $s.Trim()}finally{if(-not $p.HasExited){$p.Kill($true);if(-not $p.WaitForExit(5000)){throw 'owned Node did not exit'}};$p.Dispose()}
}
try {
 if(-not $IsWindows -or [Environment]::Is64BitProcess -ne $true){throw 'Windows x64/PowerShell7 required'}
 Verify-File $NodeExe '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6' 93944648
 if((& $NodeExe --version).Trim() -ne 'v24.22.3'){throw 'exact official Node required'}
 # Exact fixture custody is validated before model/native downloads.
 New-Item -ItemType Directory -Path $root | Out-Null
 Copy-Item -LiteralPath $NodeExe -Destination $node
 $manifestSrc=Join-Path $PSScriptRoot 'public-fixtures.json'
 $fixtures=Get-Content -LiteralPath $manifestSrc -Raw|ConvertFrom-Json
 Copy-Item -LiteralPath $manifestSrc -Destination $root
 $fixtureSource=@{}
 foreach($lang in @('zh','en')){
  $meta=$fixtures.clips.$lang
  $culture=if($lang -eq 'zh'){'zh-CN'}else{'en-US'}
  if($meta.culture -ne $culture -or $fixtures.license -ne 'CC0-1.0'){throw 'public fixture scope mismatch'}
  $file=Join-Path $VoiceRoot ($lang+'.wav')
  Verify-File $file $meta.sha256 $meta.bytes
  Copy-Item -LiteralPath $file -Destination $root
  $fixtureSource[$lang]=@{culture=$culture;source=$meta.id;sha256=$meta.sha256;license='CC0-1.0'}
 }
 # stage.mjs reads only physically materialized exact reviewed local source bytes; no subprocess Git or network.
 Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'observe.mjs') -Destination $root
 Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'probe.mjs') -Destination $root
 Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixtures.mjs') -Destination $root
 $phase='source-stage'
 $sourceRoster=Invoke-Node @((Join-Path $PSScriptRoot 'stage.mjs'),$root,$Repo)
 # Validate actual WAV format, content and duration before model/native downloads; shared parser returns metrics only.
 $phase='fixture-preflight'
 $fixtureProof=Invoke-Node @('--experimental-transform-types',(Join-Path $PSScriptRoot 'fixtures.mjs'),$root)
 # Exact pinned official npm archives; registry integrity from frozen upstream lock.
 $phase='pinned-downloads'
 $nm=Join-Path $root 'node_modules';New-Item -ItemType Directory -Path $nm|Out-Null
 $npm=@(
 @{name='sherpa-onnx-node';ver='1.13.8';integrity='MsDMBdhLFTZ1GwvcGSSQhnS7g/EA8OMH6IYysCVUOM7j8Icty9KRc0E6YT1A5fWBsZwRfKOeh88QC95aRvS8ag==';sha='db2a7b8b18d950b6e9ca5c1c919afec33fd3dd2bfef1aade0bea5a9fe7a1f0f1'},
 @{name='sherpa-onnx-win-x64';ver='1.13.8';integrity='oZF1c9VPOKtMwn83Bboc5XSWL+76BRoyB3eUuVnCknBKxwSULZU2Foia9VHWzU+n4I12rPsP6z6H9Rp1hD9o8g==';sha='fe522f02a5c113c2567a43982107ef41ae517f9a431931e90731e7e4d4341073'},
 @{name='zod';ver='4.6.6';integrity='4UmzQUF5fxvfcYHlbjBmejU+w+hbDnWFx4aS8kBx7nPBHcO2SqPbpAG8snbdg+Xse4pRefR98hgjFgIMCI/UhA==';sha='312553620ac82cbb25d505100fbb41c1e219b3cd6979cf93c3a1b4dd5b79e039'}
 )
 foreach($pkg in $npm){$a=Join-Path $root ($pkg.name+'.tgz');$u='https://registry.npmjs.org/'+$pkg.name+'/-/'+$pkg.name+'-'+$pkg.ver+'.tgz';Download-Integrity $u $a $pkg.integrity;if($pkg.sha -and (Hash-File $a) -ne $pkg.sha){throw 'official npm sha mismatch'};$stage=Join-Path $root ($pkg.name+'-extract');Extract-Tar $a $stage;Move-Item -LiteralPath (Join-Path $stage 'package') -Destination (Join-Path $nm $pkg.name)}
 $mt=Join-Path $root 'no-tts.tar.bz2'
 Download-Exact 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-win-x64-shared-MT-Release-no-tts-lib.tar.bz2' $mt 'a1253e665c4f236119c443c8932a8acfca32a546c78c05962d483c9a0eae21b7' 7536080
 $mtDir=Join-Path $root 'candidate-extract';Extract-Tar $mt $mtDir
 $lib=Join-Path $mtDir 'sherpa-onnx-v1.13.8-win-x64-shared-MT-Release-no-tts-lib/lib'
 $native=Join-Path $nm 'sherpa-onnx-win-x64'
 $expected=@{'onnxruntime.dll'='7f66f939a881baf4f46a2216496798edf4a1429878b646d12674aa62f27d8a25';'onnxruntime_providers_shared.dll'='551d0e1fe4c227d8542314ba718d52f4379e0c7bfe729a37c59833a884e27b4d';'sherpa-onnx-c-api.dll'='b0801cd8eeead83213c60b92cc004de6f3ac4cd4a9ac7c388c16b97c590f1e99';'sherpa-onnx-cxx-api.dll'='e709c46a63e4b84f3862aa0c843a804040b42ea054a398b420142f6c8e58ec77';'sherpa-onnx.node'='f5fd562bdc4bea167eee8ac981c6acd88c05cc8d2792b67d8951566818e293ca'}
 foreach($n in $expected.Keys){if((Hash-File (Join-Path $native $n)) -ne $expected[$n]){throw 'baseline native mismatch'}}
 foreach($n in @('onnxruntime.dll','onnxruntime_providers_shared.dll')){if((Hash-File (Join-Path $lib $n)) -ne $expected[$n]){throw 'candidate ORT differs'}}
 Verify-File (Join-Path $lib 'sherpa-onnx-c-api.dll') '86c7807d12982aa31c5cae57c686f30df9e5d5db4309b314d1efd5c873a8333c' 3249664
 Verify-File (Join-Path $lib 'sherpa-onnx-cxx-api.dll') 'b09238f19f35b568a524b907536917f8aafb7ba515d862c44fb352ed12facaa5' 259584
 # Licence scope: public fixed assets for temporary original inference only. No distribution grant asserted.
 $assets=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'model-assets.json') -Raw|ConvertFrom-Json
 Verify-File (Join-Path $PSScriptRoot 'model-assets.json') 'd46d8e9dd0493725535997100bd2c1389fd3d0ddc5d2e2aefa5495a996d3f5d5' 1242
 foreach($asset in @($assets.models.int8,$assets.tokens,$assets.vad)){Download-Exact $asset.url (Join-Path $root $asset.name) $asset.sha256 $asset.bytes}
 # Test actual nonloopback egress from dedicated executable before and after only its temporary program rules.
 $phase='network'
 $ip=[Net.Dns]::GetHostAddresses('registry.npmjs.org')|Where-Object {$_.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork}|Select-Object -First 1
 if(-not $ip){throw 'HOLD: no positive nonloopback IPv4 target'}
 $networkScript=Join-Path $PSScriptRoot 'network.mjs'
 $before=Invoke-Node @($networkScript,$ip.IPAddressToString,'allow') 10
 New-NetFirewallRule -Name ($rule+'-v4') -DisplayName $rule -Direction Outbound -Action Block -Enabled True -Profile Any -Program $node -RemoteAddress @('0.0.0.0-126.255.255.255','128.0.0.0-255.255.255.255')|Out-Null
 New-NetFirewallRule -Name ($rule+'-v6') -DisplayName $rule -Direction Outbound -Action Block -Enabled True -Profile Any -Program $node -RemoteAddress @('::/128','::2-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff')|Out-Null
 $addressExpected=@{'-v4'=@('0.0.0.0-126.255.255.255','128.0.0.0-255.255.255.255');'-v6'=@('::/128','::2-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff')}
 foreach($suffix in @('-v4','-v6')){
  $actual=Get-NetFirewallRule -PolicyStore ActiveStore -Name ($rule+$suffix)
  $app=$actual|Get-NetFirewallApplicationFilter
  $addresses=$actual|Get-NetFirewallAddressFilter
  if([string]$actual.Enabled -ne 'True' -or [string]$actual.Direction -ne 'Outbound' -or [string]$actual.Action -ne 'Block' -or [string]$actual.Profile -ne 'Any' -or [IO.Path]::GetFullPath($app.Program) -ine [IO.Path]::GetFullPath($node) -or @(Compare-Object @($addressExpected[$suffix]|Sort-Object) @($addresses.RemoteAddress|Sort-Object)).Count -ne 0){throw 'scoped firewall readback mismatch'}
 }
 $after=Invoke-Node @($networkScript,$ip.IPAddressToString,'deny-child') 10
 # Node child uses same exact exe. No additional host/runner traffic restriction.
 $phase='baseline-native'
 $baseline=Invoke-Node @((Join-Path $root 'probe.mjs'),$root,'baseline') 180
 $phase='candidate-native'
 Copy-Item -LiteralPath (Join-Path $lib 'sherpa-onnx-c-api.dll') -Destination (Join-Path $native 'sherpa-onnx-c-api.dll') -Force
 Copy-Item -LiteralPath (Join-Path $lib 'sherpa-onnx-cxx-api.dll') -Destination (Join-Path $native 'sherpa-onnx-cxx-api.dll') -Force
 Verify-File (Join-Path $native 'sherpa-onnx-c-api.dll') '86c7807d12982aa31c5cae57c686f30df9e5d5db4309b314d1efd5c873a8333c' 3249664
 Verify-File (Join-Path $native 'sherpa-onnx-cxx-api.dll') 'b09238f19f35b568a524b907536917f8aafb7ba515d862c44fb352ed12facaa5' 259584
 foreach($n in @('onnxruntime.dll','onnxruntime_providers_shared.dll','sherpa-onnx.node')){if((Hash-File (Join-Path $native $n)) -ne $expected[$n]){throw 'retained native member changed'}}
 $candidate=Invoke-Node @((Join-Path $root 'probe.mjs'),$root,'candidate') 180
 $phase='compare'
 $a=$baseline|ConvertFrom-Json;$b=$candidate|ConvertFrom-Json
 foreach($lang in @('zh','en')){$x=$a.results.$lang;$y=$b.results.$lang;foreach($field in @('fixtureSHA','doubleSHA','doubleDuration')){if($x.$field -ne $y.$field){throw 'cohort input mismatch'}};for($i=0;$i -lt 2;$i++){if($x.one[$i].normalized -ne $y.one[$i].normalized -or $x.one[$i].duration -ne $y.one[$i].duration){throw 'cohort transcript mismatch'}};if(($x.segments|ConvertTo-Json -Compress) -cne ($y.segments|ConvertTo-Json -Compress)){throw 'cohort VAD mismatch'}}
 $receipt=@{status='PASS';scope='actual Windows public reference local ASR A/B';publicFixtureSource=$fixtureSource;fixtures=$fixtureProof;sourceRoster=$sourceRoster;baseline=$a;candidate=$b;networkBefore=$before;networkAfter=$after;modelDistributionQualified=$false;hostUICancelTested=$false;firewallPolicyReadback=$true}
 $code='PASS'
 }catch {
 # Never print exception messages, child stderr, tokens, paths or other process diagnostics.
 $code='HOLD'
 }finally {
 $cleanupOK=$true
 try{
  # In case the test driver itself failed before joining its worker, only stop
  # process executable identities under this one unique dedicated Node path.
  $ownProcs=@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop|Where-Object {$_.ExecutablePath -and $_.ExecutablePath -ieq $node})
  foreach($ownedProc in $ownProcs){
   $proc=Get-Process -Id $ownedProc.ProcessId -ErrorAction SilentlyContinue
   if($proc -and $proc.Path -ieq $node){Stop-Process -Id $proc.Id -Force -ErrorAction Stop;$proc.WaitForExit(5000)|Out-Null}
  }
  if(@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop|Where-Object {$_.ExecutablePath -and $_.ExecutablePath -ieq $node}).Count -ne 0){$cleanupOK=$false}
 }catch{$cleanupOK=$false}
 if($cleanupOK){
 try{
  # Only the two GUID-owned rules; require successful store queries, not a
  # suppressed query error mistaken for absence.
  $names=@(($rule+'-v4'),($rule+'-v6'))
  $owned=@(Get-NetFirewallRule -PolicyStore PersistentStore -ErrorAction Stop|Where-Object {$_.Name -in $names})
  foreach($r in $owned){Remove-NetFirewallRule -PolicyStore PersistentStore -Name $r.Name -ErrorAction Stop}
  foreach($store in @('PersistentStore','ActiveStore')){if(@(Get-NetFirewallRule -PolicyStore $store -ErrorAction Stop|Where-Object {$_.Name -in $names}).Count -ne 0){$cleanupOK=$false}}
 }catch{$cleanupOK=$false}
 }
 try{if(Test-Path -LiteralPath $root){Remove-Item -LiteralPath $root -Recurse -Force};if(Test-Path -LiteralPath $root){$cleanupOK=$false}}catch{$cleanupOK=$false}
 if(-not $cleanupOK){Write-Output '{"status":"HOLD","phase":"cleanup","cleanup":false}';exit 1}
 $clean=$true
}
if($code -ne 'PASS'){Write-Output (@{status='HOLD';phase=$phase;cleanup=$true}|ConvertTo-Json -Compress);exit 1}
if($clean){$receipt.cleanup=$true;$receipt.firewallRulesAbsent=$true;$receipt.ownedNodeProcessesAbsent=$true;$receipt|ConvertTo-Json -Depth 12 -Compress}
