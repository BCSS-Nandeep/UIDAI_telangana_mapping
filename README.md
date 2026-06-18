# Telangana Aadhaar Centre Dashboard

Static Leaflet + OpenStreetMap dashboard for Aadhaar centre mapping in Telangana.

## Run

Open `index.html` through a local static server so browser `fetch()` can load the JSON files.

```powershell
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Data Flow

```text
aadhaar_centers.json
        ↓
JavaScript
        ↓
Leaflet + OpenStreetMap
        ↓
Interactive Website
```

## Current Dashboard Rules

- Telangana overview shows district HQ Aadhaar centre pins only.
- Clicking a district zooms in and shows all 6-8 centres for that district.
- Distance lines are calculated only between centres in the same district.
- Any centre whose nearest same-district centre is more than 8 km away is highlighted as a coverage gap.
- HQ centres use a green marker; coverage gaps use an orange/red marker.
- Every JSON point is validated to sit inside its own district polygon.

## Refresh With Scraped Data

An OpenStreetMap/Overpass scraper is included:

```powershell
.\scripts\scrape_aadhaar_centers.ps1
```

It searches Telangana for Aadhaar/Aadhar/UIDAI-tagged map features and rewrites
`aadhaar_centers.json`. This is useful for open map data, but not a substitute
for an official UIDAI/Google verified centre export.

## Replace With Official Data

The app reads `aadhaar_centers.json`. Each record needs:

```json
{
  "id": "unique-id",
  "name": "Centre name",
  "district": "District",
  "address": "Full address",
  "lat": 17.385,
  "lng": 78.4867,
  "source": "uidai/bhuvan/google/manual"
}
```

The included records are district-polygon generated coordinates so the dashboard works immediately and does not show pins outside district boundaries. For production, replace them with verified UIDAI/Google/Bhuvan centre exports.

`telangana_districts.geojson` is a simplified prototype overlay. Replace it with an official district boundary GeoJSON for accurate district shapes.
