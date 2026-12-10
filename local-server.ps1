param(
  [int]$Port = 8787
)

$root = $PSScriptRoot
if (-not $root) { $root = Split-Path -Parent $MyInvocation.MyCommand.Path }

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()
Write-Host "SeekChat running at http://127.0.0.1:$Port/"

function Forward-Proxy($ctx, $targetUrl) {
  try {
    $req = [System.Net.HttpWebRequest]::Create($targetUrl)
    $req.Method = $ctx.Request.HttpMethod
    $req.Timeout = 120000
    $req.ReadWriteTimeout = 120000

    $auth = $ctx.Request.Headers["Authorization"]
    if ($auth) { $req.Headers.Add("Authorization", $auth) }
    if ($ctx.Request.ContentType) { $req.ContentType = $ctx.Request.ContentType }

    if ($ctx.Request.HasEntityBody) {
      $ms = New-Object System.IO.MemoryStream
      $ctx.Request.InputStream.CopyTo($ms)
      $bodyBytes = $ms.ToArray()
      $req.ContentLength = $bodyBytes.Length
      $reqStream = $req.GetRequestStream()
      $reqStream.Write($bodyBytes, 0, $bodyBytes.Length)
      $reqStream.Close()
    }

    $resp = $null
    try {
      $resp = $req.GetResponse()
    } catch [System.Net.WebException] {
      $resp = $_.Exception.Response
      if (-not $resp) {
        $ctx.Response.StatusCode = 502
        $errBytes = [System.Text.Encoding]::UTF8.GetBytes("Proxy error: $($_.Exception.Message)")
        $ctx.Response.OutputStream.Write($errBytes, 0, $errBytes.Length)
        return
      }
    }

    $ctx.Response.StatusCode = [int]$resp.StatusCode
    if ($resp.ContentType) { $ctx.Response.ContentType = $resp.ContentType }
    $ctx.Response.AddHeader("Cache-Control", "no-cache")

    $respStream = $resp.GetResponseStream()
    $buf = New-Object byte[] 4096
    while (($read = $respStream.Read($buf, 0, $buf.Length)) -gt 0) {
      $ctx.Response.OutputStream.Write($buf, 0, $read)
      $ctx.Response.OutputStream.Flush()
    }
    $resp.Close()
  } catch {
    $ctx.Response.StatusCode = 500
    $errBytes = [System.Text.Encoding]::UTF8.GetBytes("Local proxy error: $($_.Exception.Message)")
    $ctx.Response.OutputStream.Write($errBytes, 0, $errBytes.Length)
  }
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    $path = $ctx.Request.Url.AbsolutePath
    if ($path.StartsWith("/proxy/")) {
      $upstreamPath = $path.Substring("/proxy".Length)
      $target = "https://100milionseek.top" + $upstreamPath + $ctx.Request.Url.Query
      Forward-Proxy $ctx $target
    } else {
      $rel = $path.TrimStart("/")
      if ([string]::IsNullOrEmpty($rel)) { $rel = "index.html" }
      $file = Join-Path $root $rel
      if (Test-Path $file -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($file)
        $ct = switch ($ext) {
          ".html" { "text/html; charset=utf-8" }
          ".css"  { "text/css; charset=utf-8" }
          ".js"   { "application/javascript; charset=utf-8" }
          ".json" { "application/json; charset=utf-8" }
          default { "application/octet-stream" }
        }
        $bytes = [System.IO.File]::ReadAllBytes($file)
        $ctx.Response.ContentType = $ct
        $ctx.Response.ContentLength64 = $bytes.Length
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $ctx.Response.StatusCode = 404
      }
    }
  } finally {
    $ctx.Response.Close()
  }
}
