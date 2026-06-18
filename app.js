const TELANGANA_CENTER = [17.85, 79.11];
const TELANGANA_ZOOM = 7;
const COVERAGE_RADIUS_KM = 8;

const TILES = {
  light: {
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; CARTO &copy; OpenStreetMap",
  },
  dark: {
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; CARTO &copy; OpenStreetMap",
  },
};

const STYLES = {
  default: {
    color: "#F28C28",
    weight: 1.5,
    fillColor: "#F28C28",
    fillOpacity: 0.12,
  },
  hover: {
    color: "#F28C28",
    weight: 2.5,
    fillOpacity: 0.22,
  },
  active: {
    color: "#CC292B",
    weight: 3,
    fillColor: "#CC292B",
    fillOpacity: 0.18,
  },
  dimmed: {
    color: "#888",
    weight: 0.5,
    fillColor: "#888",
    fillOpacity: 0.04,
  },
};

const state = {
  centres: [],
  districtGeo: null,
  currentView: "overview",
  selectedDistrict: null,
  districtLayers: {},
  theme: "light",
};

let map;
let tileLayer;
let markerLayer;
let lineLayer;
let districtLayerGroup;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const dom = {
  statCentres: $("#statCentres"),
  statDistricts: $("#statDistricts"),
  statAvgDist: $("#statAvgDist"),
  statMaxDist: $("#statMaxDist"),
  searchInput: $("#searchInput"),
  districtList: $("#districtList"),
  districtBadge: $("#districtBadge"),
  breadcrumbSep: $("#breadcrumbSep"),
  breadcrumbDistrict: $("#breadcrumbDistrict"),
  backBtn: $("#backBtn"),
  overviewPanel: $("#overviewPanel"),
  districtPanel: $("#districtPanel"),
  panelName: $("#panelName"),
  panelCentreCount: $("#panelCentreCount"),
  panelPairCount: $("#panelPairCount"),
  panelSort: $("#panelSort"),
  panelDistances: $("#panelDistances"),
  themeToggle: $("#themeToggle"),
  themeLabel: $("#themeLabel"),
  themeIcon: $("#themeIcon"),
};

init();

async function init() {
  const [centreRes, geoRes] = await Promise.all([
    fetch("aadhaar_centers.json"),
    fetch("telangana_districts.geojson"),
  ]);

  state.centres = await centreRes.json();
  state.districtGeo = await geoRes.json();

  setupTheme();
  setupMap();
  renderDistrictCards();
  renderAllMarkers();
  renderStats();
  bindEvents();
}

function setupTheme() {
  state.theme = localStorage.getItem("aadhaar-theme") || "light";
  applyTheme();
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  localStorage.setItem("aadhaar-theme", state.theme);
  applyTheme();
}

function applyTheme() {
  document.body.setAttribute("data-theme", state.theme);
  dom.themeLabel.textContent = state.theme === "dark" ? "Dark" : "Light";
  dom.themeIcon.textContent = state.theme === "dark" ? "D" : "L";

  if (!map) return;
  if (tileLayer) map.removeLayer(tileLayer);
  const tile = TILES[state.theme];
  tileLayer = L.tileLayer(tile.url, { maxZoom: 19, attribution: tile.attribution }).addTo(map);
  tileLayer.bringToBack();
}

function setupMap() {
  map = L.map("map", {
    zoomControl: false,
    attributionControl: true,
  }).setView(TELANGANA_CENTER, TELANGANA_ZOOM);

  L.control.zoom({ position: "bottomleft" }).addTo(map);
  
  const HomeControl = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd: function() {
      const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
      const btn = L.DomUtil.create('a', '', container);
      btn.innerHTML = '🏠';
      btn.href = '#';
      btn.title = 'Zoom to Telangana';
      btn.style.display = 'flex';
      btn.style.alignItems = 'center';
      btn.style.justifyContent = 'center';
      btn.style.fontSize = '16px';
      btn.style.textDecoration = 'none';

      L.DomEvent.on(btn, 'click', function(e) {
        L.DomEvent.stop(e);
        const bounds = districtLayerGroup.getBounds();
        if (bounds.isValid()) map.flyToBounds(bounds.pad(0.06), { duration: 0.8 });
      });
      return container;
    }
  });
  map.addControl(new HomeControl());

  applyTheme();

  districtLayerGroup = L.geoJSON(state.districtGeo, {
    style: () => ({ ...STYLES.default }),
    onEachFeature: (feature, layer) => {
      const name = getDistrictName(feature);
      state.districtLayers[name] = layer;
      const count = centresInDistrict(name).length;
      const gaps = coverageGapCount(centresInDistrict(name));

      layer.bindTooltip(`<strong>${name}</strong><br>${count} centres, ${gaps} gaps`, {
        sticky: true,
        direction: "top",
      });

      layer.on("mouseover", () => {
        if (state.currentView === "overview") layer.setStyle(STYLES.hover);
      });
      layer.on("mouseout", () => {
        if (state.currentView === "overview") layer.setStyle(STYLES.default);
        if (state.currentView === "district" && state.selectedDistrict !== name) layer.setStyle(STYLES.dimmed);
      });
      layer.on("click", () => selectDistrict(name));
    },
  }).addTo(map);

  markerLayer = L.layerGroup().addTo(map);
  lineLayer = L.layerGroup().addTo(map);

  const bounds = districtLayerGroup.getBounds();
  if (bounds.isValid()) map.fitBounds(bounds.pad(0.06));
}

function renderAllMarkers() {
  markerLayer.clearLayers();
  lineLayer.clearLayers();

  state.centres.forEach((centre) => {
    if (isHeadquarterCentre(centre)) {
      L.marker([centre.lat, centre.lng], { icon: createCentreIcon("hq") })
        .bindPopup(createPopup(centre))
        .addTo(markerLayer);
    }
  });

  dom.overviewPanel.innerHTML = `
    <div class="overview-stat">
      <span>🏢 Aadhaar Centres</span>
      <span>Click a district to show distance analysis and gaps.</span>
    </div>`;
}

function renderDistrictMarkers(districtName) {
  markerLayer.clearLayers();
  lineLayer.clearLayers();

  const districtCentres = centresInDistrict(districtName);
  const nearestPairs = buildNearestPairs(districtCentres);
  const gapById = new Map(nearestPairs.map((pair) => [pair.from.id, pair.distance > COVERAGE_RADIUS_KM]));

  districtCentres.forEach((centre) => {
    const type = isHeadquarterCentre(centre) ? "hq" : gapById.get(centre.id) ? "gap" : "standard";

    L.marker([centre.lat, centre.lng], { icon: createCentreIcon(type) })
      .bindPopup(createPopup(centre))
      .addTo(markerLayer);
  });

  nearestPairs.forEach((pair) => {
    const isGap = pair.distance > COVERAGE_RADIUS_KM;
    L.polyline(
      [
        [pair.from.lat, pair.from.lng],
        [pair.to.lat, pair.to.lng],
      ],
      {
        color: isGap ? "#CC292B" : "#118A45",
        weight: isGap ? 3 : 2,
        opacity: isGap ? 0.78 : 0.42,
        dashArray: isGap ? "8 5" : "6 4",
      }
    )
      .bindTooltip(`${pair.distance.toFixed(1)} km - ${isGap ? "gap over 8 km" : "within 8 km"}`, { sticky: true })
      .addTo(lineLayer);
  });
}

function createCentreIcon(type) {
  const size = type === "hq" ? 30 : 24;
  return L.divIcon({
    className: `aadhaar-pin aadhaar-pin-${type}`,
    html: `<div class="aadhaar-pin-marker ${type}"></div>`,
    iconSize: [size, size],
    iconAnchor: type === "hq" ? [size / 2, size / 2] : [size / 2, size],
  });
}

function createPopup(centre) {
  const pairs = buildNearestPairs([centre]);
  const nearest = pairs.length ? pairs[0] : null;
  const nearestHtml = nearest
    ? `<div class="popup-distance">Nearest centre: ${shortName(nearest.to)} (${nearest.distance.toFixed(1)} km)</div>`
    : "";

  return `<div class="center-popup">
    <strong>${centre.name}</strong>
    <div class="popup-address">${centre.address}</div>
    <div class="popup-district">${centre.district}</div>
    ${nearestHtml}
  </div>`;
}

function selectDistrict(name) {
  state.currentView = "district";
  state.selectedDistrict = name;

  Object.entries(state.districtLayers).forEach(([districtName, layer]) => {
    if (districtName === name) {
      layer.setStyle(STYLES.active);
      layer.bringToFront();
    } else {
      layer.setStyle(STYLES.dimmed);
    }
  });

  const layer = state.districtLayers[name];
  if (layer) map.flyToBounds(layer.getBounds().pad(0.15), { duration: 0.8, maxZoom: 10 });

  renderDistrictMarkers(name);
  renderDistrictPanel(name);

  dom.breadcrumbSep.style.display = "";
  dom.breadcrumbDistrict.textContent = name;
  dom.backBtn.classList.add("visible");
  dom.districtPanel.classList.add("visible");
  dom.overviewPanel.style.display = "none";

  $$(".district-card").forEach((card) => card.classList.toggle("active", card.dataset.district === name));
  const activeCard = document.querySelector(`.district-card[data-district="${cssEscape(name)}"]`);
  if (activeCard) activeCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function resetToOverview() {
  state.currentView = "overview";
  state.selectedDistrict = null;

  Object.values(state.districtLayers).forEach((layer) => layer.setStyle(STYLES.default));

  renderAllMarkers();
  dom.breadcrumbSep.style.display = "none";
  dom.breadcrumbDistrict.textContent = "";
  dom.backBtn.classList.remove("visible");
  dom.districtPanel.classList.remove("visible");
  dom.overviewPanel.style.display = "";
  $$(".district-card").forEach((card) => card.classList.remove("active"));
}

function renderDistrictPanel(name) {
  const districtCentres = centresInDistrict(name);
  const pairs = buildNearestPairs(districtCentres);
  const gapCount = pairs.filter((pair) => pair.distance > COVERAGE_RADIUS_KM).length;

  dom.panelName.textContent = name;
  dom.panelCentreCount.textContent = `${districtCentres.length} centres`;
  dom.panelPairCount.textContent = `${gapCount} gaps over ${COVERAGE_RADIUS_KM} km`;

  if (districtCentres.length < 2) {
    dom.panelDistances.innerHTML = `<div class="no-distances">Add at least two centres for distance analysis.</div>`;
    return;
  }

  renderDistancePairs(pairs);
}

function renderDistancePairs(pairs) {
  const sortDir = dom.panelSort.value;
  const sorted = [...pairs].sort((a, b) => (sortDir === "desc" ? b.distance - a.distance : a.distance - b.distance));
  const maxDist = Math.max(...sorted.map((pair) => pair.distance), COVERAGE_RADIUS_KM);

  dom.panelDistances.innerHTML = sorted
    .map((pair, index) => {
      const isGap = pair.distance > COVERAGE_RADIUS_KM;
      const barWidth = Math.min((pair.distance / maxDist) * 100, 100);
      return `<div class="distance-row ${isGap ? "coverage-gap" : "coverage-ok"}" style="animation-delay: ${index * 0.03}s">
        <div class="distance-pair">
          <div class="distance-from">${shortName(pair.from)}</div>
          <div class="distance-arrow">Nearest centre:</div>
          <div class="distance-to">${shortName(pair.to)}</div>
        </div>
        <div class="distance-value">${pair.distance.toFixed(1)} km</div>
        <div class="coverage-status">${isGap ? "Needs centre within 8 km" : "Within 8 km"}</div>
        <div class="distance-bar-wrap">
          <div class="distance-bar" style="width: ${barWidth}%"></div>
        </div>
      </div>`;
    })
    .join("");
}

function renderDistrictCards() {
  const districts = districtNamesFromGeoJson();
  dom.districtBadge.textContent = districts.length;

  dom.districtList.innerHTML = districts
    .map((name) => {
      const centres = centresInDistrict(name);
      const gaps = coverageGapCount(centres);
      const gapLevel = gaps === 0 ? "good" : gaps <= 2 ? "watch" : "alert";
      const coverageScore = Math.max(0, Math.round(((centres.length - gaps) / Math.max(centres.length, 1)) * 100));
      return `<div class="district-card ${gapLevel}" data-district="${name}" tabindex="0">
        <div class="district-card-icon" aria-label="District headquarters">🏢</div>
        <div class="district-card-info">
          <div class="district-card-topline">
            <div class="district-card-name">${name}</div>
            <div class="district-card-centres">${centres.length}</div>
          </div>
          <div class="district-card-meta">
            <span>${gaps} gaps over ${COVERAGE_RADIUS_KM} km</span>
            <span>${coverageScore}% covered</span>
          </div>
          <div class="district-card-progress" aria-hidden="true">
            <span style="width: ${coverageScore}%"></span>
          </div>
        </div>
      </div>`;
    })
    .join("");
}

function filterDistrictCards(term) {
  const lower = term.toLowerCase();
  $$(".district-card").forEach((card) => {
    const name = card.dataset.district.toLowerCase();
    card.style.display = name.includes(lower) ? "" : "none";
  });
}

function renderStats() {
  const districts = districtNamesFromGeoJson();
  const allPairs = buildNearestPairs(state.centres);
  const avgNearest = averagePairDistance(allPairs);
  const maxNearest = allPairs.length > 0 ? Math.max(...allPairs.map((pair) => pair.distance)) : 0;

  dom.statCentres.textContent = state.centres.length;
  dom.statDistricts.textContent = districts.length;
  dom.statAvgDist.textContent = `${avgNearest.toFixed(1)} km`;
  dom.statMaxDist.textContent = `${maxNearest.toFixed(1)} km`;
  
  const maxLabel = dom.statMaxDist.nextElementSibling;
  if (maxLabel && maxLabel.classList.contains('stat-label')) {
    maxLabel.textContent = "Max Gap";
  }
}

function bindEvents() {
  dom.themeToggle.addEventListener("click", toggleTheme);
  dom.searchInput.addEventListener("input", (event) => filterDistrictCards(event.target.value));

  dom.districtList.addEventListener("click", (event) => {
    const card = event.target.closest(".district-card");
    if (card) selectDistrict(card.dataset.district);
  });

  dom.districtList.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      const card = event.target.closest(".district-card");
      if (card) selectDistrict(card.dataset.district);
    }
  });

  dom.backBtn.addEventListener("click", resetToOverview);
  dom.panelSort.addEventListener("change", () => {
    if (state.selectedDistrict) renderDistancePairs(buildNearestPairs(centresInDistrict(state.selectedDistrict)));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.currentView === "district") resetToOverview();
  });
}

function buildNearestPairs(items, searchSpace = state.centres) {
  const pairs = [];
  items.forEach((from) => {
    let nearest = null;
    let minDistance = Infinity;

    searchSpace.forEach((to) => {
      if (from.id === to.id) return;
      const distance = haversine(from, to);
      if (distance < minDistance) {
        minDistance = distance;
        nearest = to;
      }
    });

    if (nearest) pairs.push({ from, to: nearest, distance: minDistance });
  });
  return pairs;
}

function coverageGapCount(items) {
  return buildNearestPairs(items).filter((pair) => pair.distance > COVERAGE_RADIUS_KM).length;
}

function averagePairDistance(pairs) {
  if (pairs.length === 0) return 0;
  return pairs.reduce((sum, pair) => sum + pair.distance, 0) / pairs.length;
}

function centresInDistrict(district) {
  return state.centres.filter((centre) => centre.district === district);
}

function districtNamesFromGeoJson() {
  return state.districtGeo.features.map(getDistrictName).sort((a, b) => a.localeCompare(b));
}

function getDistrictName(feature) {
  return feature.properties.dtname || feature.properties.district;
}

function isHeadquarterCentre(centre) {
  return centre.district === "Hyderabad" && Boolean(centre.is_hq || /\b(HQ|Central)\b/i.test(centre.name));
}

function shortName(centre) {
  return centre.name.replace(/^(Aadhaar Seva Kendra|CSC Aadhaar Centre|Post Office Aadhaar|Bank Aadhaar Centre|Aadhaar Enrollment Centre) - /, "");
}

function cssEscape(value) {
  if (window.CSS && CSS.escape) return CSS.escape(value);
  return value.replace(/"/g, '\\"');
}

function haversine(a, b) {
  if (typeof L !== "undefined" && L.latLng) {
    return L.latLng(a.lat, a.lng).distanceTo(L.latLng(b.lat, b.lng)) / 1000;
  }
  const radiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radiusKm * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function toRad(value) {
  return (value * Math.PI) / 180;
}
