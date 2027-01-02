# Native Windows PowerShell 5.1, local SAPI only. Save bounded fixed JSON and actual test WAVs.
param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference='Stop'
try{
 Add-Type -AssemblyName System.Speech
 $voices=@{}
 foreach($lang in @('zh','en')){
  $culture=if($lang -eq 'zh'){'zh-CN'}else{'en-US'}
  # ASCII source works in both PowerShell encodings; exact Chinese utterance codepoints.
  $sentence=if($lang -eq 'zh'){-join @(@(0x4eca,0x5929,0x6d4b,0x8bd5,0x8bed,0x97f3,0x8bc6,0x522b,0x3002) | ForEach-Object {[char]$_})}else{'This is a speech recognition test.'}
  $s=New-Object System.Speech.Synthesis.SpeechSynthesizer
  try{
   $v=@($s.GetInstalledVoices()|Where-Object {$_.Enabled -and $_.VoiceInfo.Culture.Name -eq $culture})
   if($v.Count -eq 0){throw 'SAPI_CULTURE_MISSING'}
   $s.SelectVoice($v[0].VoiceInfo.Name)
   if($s.Voice.Culture.Name -ne $culture -or $s.Voice.Name -ne $v[0].VoiceInfo.Name){throw 'SAPI_SELECTION_MISMATCH'}
   $fmt=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
   $file=Join-Path $Root ($lang+'.wav')
   $s.SetOutputToWaveFile($file,$fmt)
   $s.Speak($sentence)
   $s.SetOutputToNull()
   # Real RIFF PCM check before any Node/model/archive download, read actual data chunk.
   $bytes=[IO.File]::ReadAllBytes($file)
   if($bytes.Length -lt 46 -or [Text.Encoding]::ASCII.GetString($bytes,0,4) -ne 'RIFF' -or [Text.Encoding]::ASCII.GetString($bytes,8,4) -ne 'WAVE' -or [BitConverter]::ToUInt32($bytes,4) -ne $bytes.Length-8){throw 'SAPI_WAVE_HEADER'}
   $format=$false;$samples=0;$signal=$false
   for($i=12;$i+8 -le $bytes.Length;){
    $tag=[Text.Encoding]::ASCII.GetString($bytes,$i,4);$n=[BitConverter]::ToUInt32($bytes,$i+4);$pos=$i+8
    if($pos+$n -gt $bytes.Length){throw 'SAPI_WAVE_LENGTH'}
    if($tag -eq 'fmt '){if($n -lt 16 -or [BitConverter]::ToUInt16($bytes,$pos) -ne 1 -or [BitConverter]::ToUInt16($bytes,$pos+2) -ne 1 -or [BitConverter]::ToUInt32($bytes,$pos+4) -ne 16000 -or [BitConverter]::ToUInt32($bytes,$pos+8) -ne 32000 -or [BitConverter]::ToUInt16($bytes,$pos+12) -ne 2 -or [BitConverter]::ToUInt16($bytes,$pos+14) -ne 16){throw 'SAPI_WAVE_FORMAT'};$format=$true}
    if($tag -eq 'data'){if($samples -ne 0 -or $n%2 -ne 0 -or $n -lt 32000 -or $n -gt 320000){throw 'SAPI_AUDIO_DURATION'};$samples=$n/2;for($j=$pos;$j -lt $pos+$n;$j+=2){if([BitConverter]::ToInt16($bytes,$j)-ne 0){$signal=$true;break}}}
    $i=$pos+$n+($n%2)
   }
   if(-not $format -or -not $signal -or $samples -lt 16000){throw 'SAPI_AUDIO_INVALID'}
   $voices[$lang]=@{culture=$culture;selected=$true;sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant();seconds=$samples/16000}
  }finally{$s.Dispose()}
 }
 [IO.File]::WriteAllText((Join-Path $Root 'voices.json'),($voices|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
 Write-Output 'Q_ASR_SAPI=PASS'
}catch{Write-Output 'Q_ASR_SAPI=HOLD';exit 1}
