param(
  [string]$OutputPath = "aadhaar_centers.json"
)

$ErrorActionPreference = "Stop"

$query = @"
[out:json][timeout:60];
area["ISO3166-2"="IN-TG"][admin_level=4]->.telangana;
(
  node(area.telangana)["name"~"aadhaar|aadhar|uidai",i];
  way(area.telangana)["name"~"aadhaar|aadhar|uidai",i];
  relation(area.telangana)["name"~"aadhaar|aadhar|uidai",i];
  node(area.telangana)["operator"~"aadhaar|aadhar|uidai",i];
  way(area.telangana)["operator"~"aadhaar|aadhar|uidai",i];
  relation(area.telangana)["operator"~"aadhaar|aadhar|uidai",i];
);
out center tags;
"@

$encodedQuery = [System.Net.WebUtility]::UrlEncode($query)

$endpoints = @(
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass-api.de/api/interpreter"
)

$response = $null
foreach ($endpoint in $endpoints) {
  try {
    $response = Invoke-RestMethod `
      -Method Post `
      -Uri $endpoint `
      -Body "data=$encodedQuery" `
      -ContentType "application/x-www-form-urlencoded"
    break
  } catch {
    Write-Warning "Overpass request failed at ${endpoint}: $($_.Exception.Message)"
  }
}

if ($null -eq $response) {
  throw "All Overpass endpoints failed."
}

$centers = @()
foreach ($element in $response.elements) {
  $lat = if ($null -ne $element.lat) { $element.lat } else { $element.center.lat }
  $lng = if ($null -ne $element.lon) { $element.lon } else { $element.center.lon }
  if ($null -eq $lat -or $null -eq $lng) { continue }

  $tags = $element.tags
  $name = if ($tags.name) { $tags.name } else { "Aadhaar Centre" }
  $district = if ($tags."addr:district") { $tags."addr:district" } else { "Telangana" }
  $addressParts = @(
    $tags."addr:housename",
    $tags."addr:street",
    $tags."addr:city",
    $tags."addr:district",
    $tags."addr:postcode"
  ) | Where-Object { $_ }
  $address = if ($addressParts.Count -gt 0) { $addressParts -join ", " } else { $name }

  $centers += [pscustomobject]@{
    id = "osm-$($element.type)-$($element.id)"
    name = $name
    district = $district
    address = $address
    lat = [double]$lat
    lng = [double]$lng
    source = "openstreetmap-overpass"
  }
}

if ($centers.Count -eq 0) {
  throw "No Aadhaar-related centres were returned by Overpass. Try again later or import an official UIDAI/Google export."
}

$centers |
  Sort-Object district, name |
  ConvertTo-Json -Depth 6 |
  Set-Content -Encoding UTF8 -Path $OutputPath

Write-Host "Wrote $($centers.Count) centres to $OutputPath"
