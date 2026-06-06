import { ACTIVITY_TYPES, CITIES, HERITAGE_SITES } from './data.js';
import './styles/style.css';

class HeritageMapApp {
  constructor() {
    this.map = null;
    this.markers = [];
    this.filteredMarkers = [];
    this.selectedTypes = new Set();
    this.selectedCities = new Set();
    this.filterFree = false;
    this.filterGuide = false;
    this.filterOnline = false;
    this.filterOffline = false;
    this.isDrawing = false;
    this.drawStart = null;
    this.drawRectangle = null;
    this.routePolyline = null;
    this.routeMarkers = [];
    this.distanceLabels = [];
    this.startMarker = null;
    this.recommendMarkers = [];
    this.recommendCircles = [];
    this.planSites = this.loadPlan();
    this.currentPopupSite = null;
    this.sortMode = 'auto';
    this.routeStartPoint = null;
    this.recommendStartPoint = null;
    this.isSelectingRecommendStart = false;
    this.draggedItem = null;

    this.timelineEnabled = true;
    this.currentTimelineDay = 1;
    this.isTimelinePlaying = false;
    this.timelinePlayInterval = null;
    this.timelinePlaySpeed = 1000;
    this.timelineStartDay = 1;
    this.timelineEndDay = 30;
    this.heritageDay = 13;
    this.parsedActivities = [];

    this.init();
  }

  init() {
    this.initMap();
    this.renderLegend();
    this.renderFilters();
    this.addMarkers();
    this.parseActivityDates();
    this.initTimeline();
    this.updateStats();
    this.renderPlan();
    this.bindEvents();
  }

  initMap() {
    this.map = L.map('map', {
      center: [30.9756, 112.2707],
      zoom: 7,
      minZoom: 6,
      maxZoom: 18,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(this.map);
  }

  createCustomIcon(site) {
    const typeConfig = ACTIVITY_TYPES[site.type];
    const activityCount = site.activities.length;
    const baseSize = 24;
    const size = baseSize + Math.min(activityCount * 3, 18);

    return L.divIcon({
      className: 'custom-marker',
      html: `<div style="background-color: ${typeConfig.color}; width: ${size}px; height: ${size}px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-size: ${12 + Math.min(activityCount, 6)}px; border: 3px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.3);">${typeConfig.icon}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  }

  createRouteNumberIcon(number, color) {
    return L.divIcon({
      className: 'route-number-marker',
      html: `<div style="background: linear-gradient(135deg, ${color} 0%, ${this.darkenColor(color, 20)} 100%); width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-size: 12px; font-weight: bold; border: 3px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.4);">${number}</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
  }

  createStartPointIcon() {
    return L.divIcon({
      className: 'start-point-marker',
      html: `<div style="background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%); width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-size: 18px; border: 4px solid white; box-shadow: 0 4px 12px rgba(231,76,60,0.5); animation: pulse 2s infinite;">🚩</div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
  }

  darkenColor(color, percent) {
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.max((num >> 16) - amt, 0);
    const G = Math.max(((num >> 8) & 0x00ff) - amt, 0);
    const B = Math.max((num & 0x0000ff) - amt, 0);
    return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
  }

  addMarkers() {
    HERITAGE_SITES.forEach((site) => {
      const icon = this.createCustomIcon(site);
      const marker = L.marker([site.lat, site.lng], { icon: icon });

      marker.bindPopup(() => this.createPopupContent(site));

      marker.on('popupopen', () => {
        this.currentPopupSite = site;
        setTimeout(() => this.bindPopupEvents(site), 100);
      });

      marker.siteData = site;
      this.markers.push(marker);
      marker.addTo(this.map);
    });

    this.filteredMarkers = [...this.markers];
    this.populateStartPointSelect();
  }

  populateStartPointSelect() {
    const select = document.getElementById('recommend-start');
    HERITAGE_SITES.forEach((site) => {
      const option = document.createElement('option');
      option.value = site.id;
      option.textContent = `${site.name} (${site.city})`;
      select.appendChild(option);
    });
  }

  populateRouteStartSelect() {
    const select = document.getElementById('route-start-point');
    select.innerHTML = '<option value="">自动选择最优起点</option>';
    this.planSites.forEach((site) => {
      const option = document.createElement('option');
      option.value = site.id;
      option.textContent = site.name;
      if (this.routeStartPoint === site.id) {
        option.selected = true;
      }
      select.appendChild(option);
    });
  }

  createPopupContent(site) {
    const template = document.getElementById('popup-template');
    const content = template.cloneNode(true);
    content.id = '';
    content.classList.remove('hidden');

    content.querySelector('.site-name').textContent = site.name;
    content.querySelector('.site-city').textContent = site.city;
    content.querySelector('.site-address').textContent = site.address;

    const ongoingList = content.querySelector('.activity-list.ongoing');
    const upcomingList = content.querySelector('.activity-list.upcoming');

    const ongoingActivities = site.activities.filter((a) => a.status === 'ongoing');
    const upcomingActivities = site.activities.filter((a) => a.status === 'upcoming');

    if (ongoingActivities.length === 0) {
      ongoingList.innerHTML = '<li class="no-activity">暂无正在举办的活动</li>';
    } else {
      ongoingList.innerHTML = ongoingActivities
        .map(
          (a) =>
            `<li><span class="activity-icon">${ACTIVITY_TYPES[a.type].icon}</span> <strong>${a.name}</strong><br><small>${a.date}</small></li>`,
        )
        .join('');
    }

    if (upcomingActivities.length === 0) {
      upcomingList.innerHTML = '<li class="no-activity">暂无即将举办的活动</li>';
    } else {
      upcomingList.innerHTML = upcomingActivities
        .map(
          (a) =>
            `<li><span class="activity-icon">${ACTIVITY_TYPES[a.type].icon}</span> <strong>${a.name}</strong><br><small>${a.date}</small></li>`,
        )
        .join('');
    }

    const freeTag = content.querySelector('.tag-free');
    const discountTag = content.querySelector('.tag-discount');
    const guideTag = content.querySelector('.tag-guide');

    freeTag.style.display = site.isFree ? 'inline-block' : 'none';
    discountTag.style.display = site.hasDiscount ? 'inline-block' : 'none';
    guideTag.style.display = site.canBookGuide ? 'inline-block' : 'none';

    const isInPlan = this.planSites.some((p) => p.id === site.id);
    const addBtn = content.querySelector('.btn-add-plan');
    const removeBtn = content.querySelector('.btn-remove-plan');

    if (isInPlan) {
      addBtn.classList.add('hidden');
      removeBtn.classList.remove('hidden');
    } else {
      addBtn.classList.remove('hidden');
      removeBtn.classList.add('hidden');
    }

    return content.innerHTML;
  }

  bindPopupEvents(site) {
    const popup = document.querySelector('.leaflet-popup-content');
    if (!popup) return;

    const addBtn = popup.querySelector('.btn-add-plan');
    const removeBtn = popup.querySelector('.btn-remove-plan');

    if (addBtn) {
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.addToPlan(site);
      });
    }

    if (removeBtn) {
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.removeFromPlan(site.id);
      });
    }
  }

  renderLegend() {
    const legendItems = document.getElementById('legend-items');
    legendItems.innerHTML = Object.entries(ACTIVITY_TYPES)
      .map(
        ([key, config]) => `
            <div class="legend-item">
                <span class="legend-color" style="background-color: ${config.color}"></span>
                <span class="legend-icon">${config.icon}</span>
                <span class="legend-text">${config.name}</span>
            </div>
        `,
      )
      .join('');
  }

  renderFilters() {
    const typeFilters = document.getElementById('type-filters');
    typeFilters.innerHTML = Object.entries(ACTIVITY_TYPES)
      .map(
        ([key, config]) => `
            <label class="checkbox-item">
                <input type="checkbox" class="filter-type" value="${key}">
                <span class="filter-color" style="background-color: ${config.color}"></span>
                <span>${config.icon} ${config.name}</span>
            </label>
        `,
      )
      .join('');

    const cityFilters = document.getElementById('city-filters');
    const cityCounts = {};
    HERITAGE_SITES.forEach((site) => {
      cityCounts[site.city] = (cityCounts[site.city] || 0) + 1;
    });

    cityFilters.innerHTML = CITIES.map(
      (city) => `
            <label class="checkbox-item">
                <input type="checkbox" class="filter-city" value="${city}">
                <span>${city} (${cityCounts[city] || 0})</span>
            </label>
        `,
    ).join('');
  }

  bindEvents() {
    document.querySelectorAll('.filter-type').forEach((checkbox) => {
      checkbox.addEventListener('change', (e) => {
        if (e.target.checked) {
          this.selectedTypes.add(e.target.value);
        } else {
          this.selectedTypes.delete(e.target.value);
        }
        this.applyFilters();
      });
    });

    document.querySelectorAll('.filter-city').forEach((checkbox) => {
      checkbox.addEventListener('change', (e) => {
        if (e.target.checked) {
          this.selectedCities.add(e.target.value);
        } else {
          this.selectedCities.delete(e.target.value);
        }
        this.applyFilters();
      });
    });

    document.getElementById('filter-free').addEventListener('change', (e) => {
      this.filterFree = e.target.checked;
      this.applyFilters();
    });

    document.getElementById('filter-guide').addEventListener('change', (e) => {
      this.filterGuide = e.target.checked;
      this.applyFilters();
    });

    document.getElementById('filter-online').addEventListener('change', (e) => {
      this.filterOnline = e.target.checked;
      this.applyFilters();
    });

    document.getElementById('filter-offline').addEventListener('change', (e) => {
      this.filterOffline = e.target.checked;
      this.applyFilters();
    });

    document.getElementById('reset-filters').addEventListener('click', () => {
      this.resetFilters();
    });

    document.getElementById('clear-plan').addEventListener('click', () => {
      this.clearPlan();
    });

    document.getElementById('btn-draw-rect').addEventListener('click', () => {
      this.startDrawing();
    });

    document.getElementById('btn-clear-draw').addEventListener('click', () => {
      this.clearDrawing();
    });

    document.getElementById('recommend-radius').addEventListener('input', (e) => {
      document.getElementById('radius-value').textContent = `${e.target.value} km`;
    });

    document.getElementById('btn-find-nearby').addEventListener('click', () => {
      this.findNearbySites();
    });

    document.getElementById('btn-clear-recommend').addEventListener('click', () => {
      this.clearRecommendations();
    });

    document.getElementById('recommend-start').addEventListener('change', (e) => {
      if (e.target.value === 'current') {
        const center = this.map.getCenter();
        this.setRecommendStartPoint(center.lat, center.lng, '地图中心');
      } else if (e.target.value) {
        const site = HERITAGE_SITES.find((s) => s.id === e.target.value);
        if (site) {
          this.setRecommendStartPoint(site.lat, site.lng, site.name);
        }
      }
    });

    document.getElementById('btn-change-start').addEventListener('click', () => {
      this.isSelectingRecommendStart = true;
      document.getElementById('recommend-start-marker').classList.add('hidden');
      alert('请在地图上点击选择起点位置');
    });

    document.getElementById('route-start-point').addEventListener('change', (e) => {
      this.routeStartPoint = e.target.value || null;
      this.renderPlan();
    });

    document.querySelectorAll('.btn-sort-mode').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('.btn-sort-mode').forEach((b) => b.classList.remove('active'));
        e.target.classList.add('active');
        this.sortMode = e.target.dataset.mode;
        this.renderPlan();
      });
    });

    document.getElementById('btn-optimize-route').addEventListener('click', () => {
      this.optimizeRoute();
    });

    this.map.on('click', (e) => {
      if (this.isDrawing) {
        if (!this.drawStart) {
          this.drawStart = e.latlng;
          this.drawRectangle = L.rectangle([this.drawStart, this.drawStart], {
            color: '#3498db',
            weight: 2,
            fillOpacity: 0.1,
            dashArray: '5,5',
          }).addTo(this.map);
        } else {
          this.finishDrawing(e.latlng);
        }
      } else if (this.isSelectingRecommendStart) {
        this.setRecommendStartPoint(e.latlng.lat, e.latlng.lng, '自定义位置');
        this.isSelectingRecommendStart = false;
      }
    });

    this.map.on('mousemove', (e) => {
      if (this.isDrawing && this.drawStart && this.drawRectangle) {
        this.drawRectangle.setBounds([this.drawStart, e.latlng]);
      }
    });

    this.map.on('mousemove', (e) => {
      if (this.isSelectingRecommendStart) {
        this.map.getContainer().style.cursor = 'crosshair';
      } else {
        this.map.getContainer().style.cursor = '';
      }
    });
  }

  setRecommendStartPoint(lat, lng, name) {
    this.recommendStartPoint = { lat, lng, name };

    if (this.startMarker) {
      this.map.removeLayer(this.startMarker);
    }

    this.startMarker = L.marker([lat, lng], {
      icon: this.createStartPointIcon(),
      zIndexOffset: 1000,
    }).addTo(this.map);

    this.startMarker
      .bindPopup(
        `<strong>🚩 起点</strong><br>${name}<br>纬度: ${lat.toFixed(4)}<br>经度: ${lng.toFixed(4)}`,
      )
      .openPopup();

    document.getElementById('recommend-start-marker').classList.remove('hidden');
    this.map.flyTo([lat, lng], 12);
  }

  calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  nearestNeighborSort(sites, startId = null) {
    if (sites.length < 2) return [...sites];

    const unvisited = [...sites];
    const route = [];
    let current;

    if (startId) {
      const startIndex = unvisited.findIndex((s) => s.id === startId);
      if (startIndex !== -1) {
        current = unvisited.splice(startIndex, 1)[0];
      } else {
        current = unvisited.shift();
      }
    } else {
      let minTotalDistance = Infinity;
      let bestStart = 0;

      for (let i = 0; i < unvisited.length; i++) {
        const testRoute = [unvisited[i]];
        const testUnvisited = [...unvisited];
        testUnvisited.splice(i, 1);
        let testCurrent = unvisited[i];
        let testTotal = 0;

        while (testUnvisited.length > 0) {
          let nearest = null;
          let nearestDist = Infinity;
          let nearestIdx = -1;

          for (let j = 0; j < testUnvisited.length; j++) {
            const dist = this.calculateDistance(
              testCurrent.lat,
              testCurrent.lng,
              testUnvisited[j].lat,
              testUnvisited[j].lng,
            );
            if (dist < nearestDist) {
              nearestDist = dist;
              nearest = testUnvisited[j];
              nearestIdx = j;
            }
          }

          testTotal += nearestDist;
          testRoute.push(nearest);
          testUnvisited.splice(nearestIdx, 1);
          testCurrent = nearest;
        }

        if (testTotal < minTotalDistance) {
          minTotalDistance = testTotal;
          bestStart = i;
        }
      }

      current = unvisited.splice(bestStart, 1)[0];
    }

    route.push(current);

    while (unvisited.length > 0) {
      let nearest = null;
      let nearestDist = Infinity;
      let nearestIdx = -1;

      for (let i = 0; i < unvisited.length; i++) {
        const dist = this.calculateDistance(
          current.lat,
          current.lng,
          unvisited[i].lat,
          unvisited[i].lng,
        );
        if (dist < nearestDist) {
          nearestDist = dist;
          nearest = unvisited[i];
          nearestIdx = i;
        }
      }

      route.push(nearest);
      unvisited.splice(nearestIdx, 1);
      current = nearest;
    }

    return route;
  }

  twoOptImprove(route) {
    if (route.length < 4) return route;

    let improved = true;
    let bestRoute = [...route];
    let bestDistance = this.calculateTotalDistance(bestRoute);

    while (improved) {
      improved = false;

      for (let i = 0; i < bestRoute.length - 2; i++) {
        for (let j = i + 2; j < bestRoute.length; j++) {
          const newRoute = this.twoOptSwap(bestRoute, i, j);
          const newDistance = this.calculateTotalDistance(newRoute);

          if (newDistance < bestDistance) {
            bestRoute = newRoute;
            bestDistance = newDistance;
            improved = true;
          }
        }
      }
    }

    return bestRoute;
  }

  twoOptSwap(route, i, j) {
    const newRoute = [...route];
    const segment = newRoute.slice(i, j + 1).reverse();
    newRoute.splice(i, j - i + 1, ...segment);
    return newRoute;
  }

  calculateTotalDistance(sites) {
    let total = 0;
    for (let i = 0; i < sites.length - 1; i++) {
      total += this.calculateDistance(
        sites[i].lat,
        sites[i].lng,
        sites[i + 1].lat,
        sites[i + 1].lng,
      );
    }
    return total;
  }

  optimizeRoute() {
    if (this.planSites.length < 3) {
      alert('至少需要3个点位才能优化路线');
      return;
    }

    const grouped = {};
    this.planSites.forEach((site) => {
      if (!grouped[site.city]) {
        grouped[site.city] = [];
      }
      grouped[site.city].push(site);
    });

    const optimizedSites = [];

    Object.entries(grouped).forEach(([city, sites]) => {
      if (sites.length >= 3) {
        let sorted = this.nearestNeighborSort(sites, this.routeStartPoint);
        sorted = this.twoOptImprove(sorted);
        grouped[city] = sorted;
      } else if (sites.length === 2) {
        grouped[city] = this.nearestNeighborSort(sites, this.routeStartPoint);
      }
    });

    const newPlanSites = [];
    Object.values(grouped).forEach((sites) => {
      newPlanSites.push(...sites);
    });

    this.planSites = newPlanSites;
    this.savePlan();
    this.renderPlan();

    alert('路线已优化！总里程可能已缩短。');
  }

  findNearbySites() {
    if (!this.recommendStartPoint) {
      alert('请先选择起点位置（下拉选择或点击地图）');
      return;
    }

    const radius = parseInt(document.getElementById('recommend-radius').value);
    const limit = parseInt(document.getElementById('recommend-limit').value);

    const sitesWithDistance = HERITAGE_SITES.map((site) => {
      const distance = this.calculateDistance(
        this.recommendStartPoint.lat,
        this.recommendStartPoint.lng,
        site.lat,
        site.lng,
      );
      return { ...site, distance };
    })
      .filter((site) => site.distance <= radius)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, limit);

    this.showRecommendations(sitesWithDistance, radius);
  }

  showRecommendations(sites, radius) {
    this.clearRecommendations();

    if (this.recommendStartPoint) {
      const circle = L.circle([this.recommendStartPoint.lat, this.recommendStartPoint.lng], {
        radius: radius * 1000,
        color: '#3498db',
        weight: 2,
        fillColor: '#3498db',
        fillOpacity: 0.1,
        dashArray: '10,5',
      }).addTo(this.map);
      this.recommendCircles.push(circle);
    }

    sites.forEach((site, index) => {
      const icon = this.createRecommendIcon(index + 1);
      const marker = L.marker([site.lat, site.lng], {
        icon: icon,
        zIndexOffset: 900,
      }).addTo(this.map);

      marker.bindPopup(() => this.createPopupContent(site));
      marker.siteData = site;
      this.recommendMarkers.push(marker);
    });

    const recommendList = document.getElementById('recommend-list');
    recommendList.innerHTML = sites
      .map(
        (site, index) => `
      <div class="recommend-item" data-site-id="${site.id}">
        <div class="recommend-rank">${index + 1}</div>
        <div class="recommend-info">
          <div class="recommend-name">
            <span class="site-type-icon">${ACTIVITY_TYPES[site.type].icon}</span>
            ${site.name}
          </div>
          <div class="recommend-city">${site.city}</div>
          <div class="recommend-distance">
            <span>📍 ${site.distance.toFixed(1)} km</span>
            <button class="btn btn-small btn-add-recommend" data-site-id="${site.id}">加入计划</button>
          </div>
        </div>
      </div>
    `,
      )
      .join('');

    recommendList.querySelectorAll('.recommend-item').forEach((item) => {
      item.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-add-recommend')) return;
        const siteId = item.getAttribute('data-site-id');
        const marker = this.markers.find((m) => m.siteData.id === siteId);
        if (marker) {
          this.map.flyTo(marker.getLatLng(), 14);
          marker.openPopup();
        }
      });
    });

    recommendList.querySelectorAll('.btn-add-recommend').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const siteId = btn.getAttribute('data-site-id');
        const site = HERITAGE_SITES.find((s) => s.id === siteId);
        if (site) {
          this.addToPlan(site);
          btn.textContent = '已添加';
          btn.disabled = true;
          btn.style.opacity = '0.5';
        }
      });
    });

    document.getElementById('recommend-results').classList.remove('hidden');
    document.getElementById('btn-clear-recommend').classList.remove('hidden');

    if (sites.length > 0) {
      const bounds = L.latLngBounds(sites.map((s) => [s.lat, s.lng]));
      bounds.extend([this.recommendStartPoint.lat, this.recommendStartPoint.lng]);
      this.map.fitBounds(bounds, { padding: [50, 50] });
    }
  }

  createRecommendIcon(rank) {
    return L.divIcon({
      className: 'recommend-marker',
      html: `<div style="background: linear-gradient(135deg, #f39c12 0%, #e67e22 100%); width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-size: 12px; font-weight: bold; border: 3px solid white; box-shadow: 0 2px 8px rgba(243,156,18,0.5);">${rank}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    });
  }

  clearRecommendations() {
    this.recommendMarkers.forEach((m) => this.map.removeLayer(m));
    this.recommendMarkers = [];
    this.recommendCircles.forEach((c) => this.map.removeLayer(c));
    this.recommendCircles = [];
    document.getElementById('recommend-results').classList.add('hidden');
    document.getElementById('btn-clear-recommend').classList.add('hidden');
  }

  applyFilters() {
    const timelineSites = this.getSitesWithActivitiesOnDay(this.currentTimelineDay);
    const timelineSiteIds = new Set(timelineSites.map((s) => s.id));

    this.filteredMarkers = this.markers.filter((marker) => {
      const site = marker.siteData;

      if (!timelineSiteIds.has(site.id)) {
        return false;
      }

      if (this.selectedTypes.size > 0 && !this.selectedTypes.has(site.type)) {
        return false;
      }

      if (this.selectedCities.size > 0 && !this.selectedCities.has(site.city)) {
        return false;
      }

      if (this.filterFree && !site.isFree && !site.hasDiscount) {
        return false;
      }

      if (this.filterGuide && !site.canBookGuide) {
        return false;
      }

      if (this.filterOnline && !site.hasOnline) {
        return false;
      }

      if (this.filterOffline && !site.hasOffline) {
        return false;
      }

      return true;
    });

    this.markers.forEach((marker) => {
      const site = marker.siteData;
      const isVisible = this.filteredMarkers.includes(marker);
      const hasActivityToday = timelineSiteIds.has(site.id);

      if (isVisible) {
        if (!this.map.hasLayer(marker)) {
          marker.addTo(this.map);
        }
        marker.setOpacity(1);
        const icon = this.createCustomIcon(site);
        marker.setIcon(icon);
      } else {
        if (hasActivityToday) {
          if (!this.map.hasLayer(marker)) {
            marker.addTo(this.map);
          }
          marker.setOpacity(0.3);
          const dimmedIcon = this.createDimmedCustomIcon(site);
          marker.setIcon(dimmedIcon);
        } else {
          if (this.map.hasLayer(marker)) {
            this.map.removeLayer(marker);
          }
        }
      }
    });

    this.updateStats();
    this.updateTimelineStats();
  }

  createDimmedCustomIcon(site) {
    const typeConfig = ACTIVITY_TYPES[site.type];
    const activityCount = site.activities.length;
    const baseSize = 24;
    const size = baseSize + Math.min(activityCount * 3, 18);

    return L.divIcon({
      className: 'custom-marker',
      html: `<div style="background-color: #94a3b8; width: ${size}px; height: ${size}px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-size: ${12 + Math.min(activityCount, 6)}px; border: 3px solid white; box-shadow: 0 2px 8px rgba(0,0,0,0.2); opacity: 0.5;">${typeConfig.icon}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  }

  resetFilters() {
    this.selectedTypes.clear();
    this.selectedCities.clear();
    this.filterFree = false;
    this.filterGuide = false;
    this.filterOnline = false;
    this.filterOffline = false;

    document.querySelectorAll('.filter-type, .filter-city').forEach((cb) => (cb.checked = false));
    document.getElementById('filter-free').checked = false;
    document.getElementById('filter-guide').checked = false;
    document.getElementById('filter-online').checked = false;
    document.getElementById('filter-offline').checked = false;

    this.resetTimeline();

    this.filteredMarkers = [...this.markers];
    this.markers.forEach((marker) => {
      const site = marker.siteData;
      const icon = this.createCustomIcon(site);
      marker.setIcon(icon);
      marker.setOpacity(1);
      if (!this.map.hasLayer(marker)) {
        marker.addTo(this.map);
      }
    });

    this.updateStats();
    this.updateTimelineStats();
  }

  updateStats() {
    const visibleSites = this.filteredMarkers.map((m) => m.siteData);
    document.getElementById('total-sites').textContent = visibleSites.length;

    const wuhanSites = visibleSites.filter((s) => s.city === '武汉市');
    document.getElementById('wuhan-sites').textContent = wuhanSites.length;

    const freeSites = visibleSites.filter((s) => s.isFree || s.hasDiscount);
    document.getElementById('free-sites').textContent = freeSites.length;
  }

  startDrawing() {
    this.isDrawing = true;
    this.drawStart = null;
    if (this.drawRectangle) {
      this.map.removeLayer(this.drawRectangle);
      this.drawRectangle = null;
    }
    document.getElementById('btn-draw-rect').classList.add('active');
    document.getElementById('selection-summary').classList.add('hidden');
  }

  finishDrawing(endLatlng) {
    this.isDrawing = false;
    document.getElementById('btn-draw-rect').classList.remove('active');

    if (!this.drawStart || !endLatlng) return;

    const bounds = L.latLngBounds(
      [Math.min(this.drawStart.lat, endLatlng.lat), Math.min(this.drawStart.lng, endLatlng.lng)],
      [Math.max(this.drawStart.lat, endLatlng.lat), Math.max(this.drawStart.lng, endLatlng.lng)],
    );

    this.drawRectangle.setBounds(bounds);
    this.showSelectionSummary(bounds);
  }

  clearDrawing() {
    this.isDrawing = false;
    this.drawStart = null;
    if (this.drawRectangle) {
      this.map.removeLayer(this.drawRectangle);
      this.drawRectangle = null;
    }
    document.getElementById('btn-draw-rect').classList.remove('active');
    document.getElementById('selection-summary').classList.add('hidden');
  }

  showSelectionSummary(bounds) {
    const selectedSites = this.markers
      .map((m) => m.siteData)
      .filter((site) => {
        const latlng = L.latLng(site.lat, site.lng);
        return bounds.contains(latlng);
      });

    if (selectedSites.length === 0) {
      document.getElementById('selection-summary').classList.add('hidden');
      return;
    }

    const typeCounts = {};
    let freeCount = 0;

    selectedSites.forEach((site) => {
      typeCounts[site.type] = (typeCounts[site.type] || 0) + 1;
      if (site.isFree || site.hasDiscount) {
        freeCount++;
      }
    });

    let totalActivities = 0;
    selectedSites.forEach((site) => {
      totalActivities += site.activities.length;
    });

    const summaryContent = document.getElementById('summary-content');
    summaryContent.innerHTML = `
            <p class="summary-item">
                <strong>点位总数：</strong>${selectedSites.length} 处
            </p>
            <p class="summary-item">
                <strong>活动总数：</strong>${totalActivities} 项
            </p>
            <div class="summary-section">
                <h5>按类型统计：</h5>
                ${Object.entries(typeCounts)
                  .map(
                    ([type, count]) => `
                    <div class="summary-type">
                        <span class="type-icon">${ACTIVITY_TYPES[type].icon}</span>
                        <span class="type-name">${ACTIVITY_TYPES[type].name}</span>
                        <span class="type-count">${count} 处</span>
                    </div>
                `,
                  )
                  .join('')}
            </div>
            <p class="summary-item highlight">
                <strong>惠民场馆：</strong>${freeCount} 处
            </p>
        `;

    document.getElementById('selection-summary').classList.remove('hidden');
  }

  loadPlan() {
    try {
      const saved = localStorage.getItem('heritagePlan');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  }

  savePlan() {
    localStorage.setItem('heritagePlan', JSON.stringify(this.planSites));
  }

  addToPlan(site) {
    if (!this.planSites.some((p) => p.id === site.id)) {
      this.planSites.push(site);
      this.savePlan();
      this.renderPlan();

      if (this.currentPopupSite && this.currentPopupSite.id === site.id) {
        this.map.closePopup();
        const marker = this.markers.find((m) => m.siteData.id === site.id);
        if (marker) {
          marker.openPopup();
        }
      }

      this.updateRouteLayer();
    }
  }

  removeFromPlan(siteId) {
    this.planSites = this.planSites.filter((p) => p.id !== siteId);
    this.savePlan();
    this.renderPlan();

    if (this.currentPopupSite && this.currentPopupSite.id === siteId) {
      this.map.closePopup();
      const marker = this.markers.find((m) => m.siteData.id === siteId);
      if (marker) {
        marker.openPopup();
      }
    }

    this.updateRouteLayer();
  }

  clearPlan() {
    if (confirm('确定要清空看展计划吗？')) {
      this.planSites = [];
      this.routeStartPoint = null;
      this.savePlan();
      this.renderPlan();
      this.updateRouteLayer();
    }
  }

  renderPlan() {
    const planContent = document.getElementById('plan-content');
    const planEmpty = document.getElementById('plan-empty');
    const routeSummary = document.getElementById('route-summary');
    const routeControls = document.getElementById('route-controls');

    if (this.planSites.length === 0) {
      planContent.innerHTML = '';
      planEmpty.classList.remove('hidden');
      routeSummary.classList.add('hidden');
      routeControls.classList.add('hidden');
      this.updateRouteLayer();
      return;
    }

    planEmpty.classList.add('hidden');
    routeControls.classList.remove('hidden');

    this.populateRouteStartSelect();

    const grouped = {};
    this.planSites.forEach((site) => {
      if (!grouped[site.city]) {
        grouped[site.city] = [];
      }
      grouped[site.city].push(site);
    });

    Object.keys(grouped).forEach((city) => {
      if (this.sortMode === 'auto' && grouped[city].length > 1) {
        grouped[city] = this.nearestNeighborSort(grouped[city], this.routeStartPoint);
      }
    });

    const sortedPlanSites = [];
    Object.values(grouped).forEach((sites) => {
      sortedPlanSites.push(...sites);
    });
    this.planSites = sortedPlanSites;
    this.savePlan();

    const colors = [
      '#e74c3c',
      '#3498db',
      '#2ecc71',
      '#f39c12',
      '#9b59b6',
      '#1abc9c',
      '#e67e22',
      '#34495e',
    ];

    let globalIndex = 0;
    planContent.innerHTML = Object.entries(grouped)
      .map(([city, sites], cityIndex) => {
        const cityColor = colors[cityIndex % colors.length];
        const cityItems = sites
          .map((site, index) => {
            const currentGlobalIndex = globalIndex++;
            return `
            <div class="plan-route-item ${this.sortMode === 'manual' ? 'draggable' : ''}"
                 data-site-id="${site.id}"
                 data-city-index="${cityIndex}"
                 data-item-index="${index}"
                 draggable="${this.sortMode === 'manual'}">
                <div class="route-node" style="background: linear-gradient(135deg, ${cityColor} 0%, ${this.darkenColor(cityColor, 20)} 100%);">
                    <span class="route-number">${index + 1}</span>
                </div>
                <div class="route-info">
                    <div class="route-site-name">
                        <span class="site-type-icon">${ACTIVITY_TYPES[site.type].icon}</span>
                        ${site.name}
                        ${index === 0 && this.routeStartPoint === site.id ? '<span class="start-badge">起点</span>' : ''}
                    </div>
                    <div class="route-site-address">${site.address}</div>
                    <div class="route-site-activities">
                        <small>${site.activities.length} 项活动</small>
                        ${index < sites.length - 1 ? `<small class="segment-distance"> → ${this.calculateDistance(site.lat, site.lng, sites[index + 1].lat, sites[index + 1].lng).toFixed(1)} km</small>` : ''}
                    </div>
                </div>
                <div class="route-item-actions">
                    ${
                      this.sortMode === 'manual' && sites.length > 1
                        ? `
                        <button class="btn-move-up" data-site-id="${site.id}" ${index === 0 ? 'disabled' : ''}>↑</button>
                        <button class="btn-move-down" data-site-id="${site.id}" ${index === sites.length - 1 ? 'disabled' : ''}>↓</button>
                    `
                        : ''
                    }
                    <button class="btn-remove-plan-item" data-site-id="${site.id}" title="移除">×</button>
                </div>
            </div>
            ${index < sites.length - 1 ? `<div class="route-connector" style="background: linear-gradient(to bottom, ${cityColor}, ${this.darkenColor(cityColor, 20)});"></div>` : ''}
            `;
          })
          .join('');

        return `
            <div class="plan-group" data-city="${city}">
                <h4 style="color: ${cityColor}; border-bottom-color: ${cityColor}50;">
                    ${city} (${sites.length} 处)
                </h4>
                <div class="plan-route-line">
                    ${cityItems}
                </div>
            </div>
          `;
      })
      .join('');

    this.bindPlanItemEvents();
    this.renderRouteSummary(grouped, colors);
    this.updateRouteLayer();
    routeSummary.classList.remove('hidden');
  }

  bindPlanItemEvents() {
    const planContent = document.getElementById('plan-content');

    planContent.querySelectorAll('.btn-remove-plan-item').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const siteId = btn.getAttribute('data-site-id');
        this.removeFromPlan(siteId);
      });
    });

    planContent.querySelectorAll('.plan-route-item').forEach((item) => {
      item.addEventListener('click', (e) => {
        if (
          e.target.closest('.btn-remove-plan-item') ||
          e.target.closest('.btn-move-up') ||
          e.target.closest('.btn-move-down')
        ) {
          return;
        }
        const siteId = item.getAttribute('data-site-id');
        const marker = this.markers.find((m) => m.siteData.id === siteId);
        if (marker) {
          this.map.flyTo(marker.getLatLng(), 13);
          marker.openPopup();
        }
      });
    });

    planContent.querySelectorAll('.btn-move-up').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const siteId = btn.getAttribute('data-site-id');
        this.moveSiteInPlan(siteId, -1);
      });
    });

    planContent.querySelectorAll('.btn-move-down').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const siteId = btn.getAttribute('data-site-id');
        this.moveSiteInPlan(siteId, 1);
      });
    });

    if (this.sortMode === 'manual') {
      planContent.querySelectorAll(".plan-route-item[draggable='true']").forEach((item) => {
        item.addEventListener('dragstart', (e) => {
          this.draggedItem = item;
          item.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', item.dataset.siteId);
        });

        item.addEventListener('dragend', () => {
          item.classList.remove('dragging');
          this.draggedItem = null;
          planContent.querySelectorAll('.plan-route-item').forEach((i) => {
            i.classList.remove('drag-over');
          });
        });

        item.addEventListener('dragover', (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (item !== this.draggedItem) {
            item.classList.add('drag-over');
          }
        });

        item.addEventListener('dragleave', () => {
          item.classList.remove('drag-over');
        });

        item.addEventListener('drop', (e) => {
          e.preventDefault();
          item.classList.remove('drag-over');

          if (!this.draggedItem || item === this.draggedItem) return;

          const draggedCity = this.draggedItem.dataset.cityIndex;
          const targetCity = item.dataset.cityIndex;

          if (draggedCity !== targetCity) {
            alert('只能在同一城市内调整顺序');
            return;
          }

          const draggedId = e.dataTransfer.getData('text/plain');
          const targetId = item.dataset.siteId;

          this.reorderSites(draggedId, targetId);
        });
      });
    }
  }

  moveSiteInPlan(siteId, direction) {
    const cityGroups = {};
    this.planSites.forEach((site) => {
      if (!cityGroups[site.city]) {
        cityGroups[site.city] = [];
      }
      cityGroups[site.city].push(site);
    });

    for (const city of Object.keys(cityGroups)) {
      const group = cityGroups[city];
      const index = group.findIndex((s) => s.id === siteId);
      if (index !== -1) {
        const newIndex = index + direction;
        if (newIndex >= 0 && newIndex < group.length) {
          [group[index], group[newIndex]] = [group[newIndex], group[index]];
          break;
        }
      }
    }

    this.planSites = [];
    Object.values(cityGroups).forEach((group) => {
      this.planSites.push(...group);
    });
    this.savePlan();
    this.renderPlan();
  }

  reorderSites(draggedId, targetId) {
    const cityGroups = {};
    this.planSites.forEach((site) => {
      if (!cityGroups[site.city]) {
        cityGroups[site.city] = [];
      }
      cityGroups[site.city].push(site);
    });

    for (const city of Object.keys(cityGroups)) {
      const group = cityGroups[city];
      const draggedIndex = group.findIndex((s) => s.id === draggedId);
      const targetIndex = group.findIndex((s) => s.id === targetId);

      if (draggedIndex !== -1 && targetIndex !== -1) {
        const [removed] = group.splice(draggedIndex, 1);
        group.splice(targetIndex, 0, removed);
        break;
      }
    }

    this.planSites = [];
    Object.values(cityGroups).forEach((group) => {
      this.planSites.push(...group);
    });
    this.savePlan();
    this.renderPlan();
  }

  renderRouteSummary(grouped, colors) {
    const routeContent = document.getElementById('route-content');
    const routeSegments = document.getElementById('route-segments');

    let totalSites = 0;
    let totalDistance = 0;
    const cityDistances = [];
    const allSegments = [];

    let colorIndex = 0;
    Object.entries(grouped).forEach(([city, sites]) => {
      totalSites += sites.length;

      if (sites.length > 1) {
        let cityDistance = 0;
        for (let i = 0; i < sites.length - 1; i++) {
          const dist = this.calculateDistance(
            sites[i].lat,
            sites[i].lng,
            sites[i + 1].lat,
            sites[i + 1].lng,
          );
          cityDistance += dist;
          allSegments.push({
            from: sites[i].name,
            to: sites[i + 1].name,
            distance: dist,
            color: colors[colorIndex % colors.length],
          });
        }
        totalDistance += cityDistance;
        cityDistances.push({
          city,
          distance: cityDistance,
          count: sites.length,
          color: colors[colorIndex % colors.length],
        });
      }
      colorIndex++;
    });

    const estimatedTime = totalDistance * 3;

    routeContent.innerHTML = `
            <div class="route-stats">
                <div class="route-stat">
                    <span class="stat-label">共 ${totalSites} 个点位</span>
                </div>
                <div class="route-stat">
                    <span class="stat-label">总路程约</span>
                    <span class="stat-value">${totalDistance.toFixed(1)} km</span>
                </div>
                <div class="route-stat">
                    <span class="stat-label">预计用时</span>
                    <span class="stat-value">${estimatedTime.toFixed(0)} 分钟</span>
                </div>
            </div>
            ${
              cityDistances.length > 0
                ? `
                <div class="city-distances">
                    ${cityDistances
                      .map(
                        (cd) => `
                        <div class="city-distance">
                            <span class="city-color-dot" style="background: ${cd.color}"></span>
                            <span>${cd.city}</span>
                            <span>${cd.distance.toFixed(1)} km (${cd.count}点)</span>
                        </div>
                    `,
                      )
                      .join('')}
                </div>
            `
                : ''
            }
        `;

    if (allSegments.length > 0) {
      routeSegments.innerHTML = `
        <h4 class="segments-title">📍 详细路段</h4>
        <div class="segments-list">
          ${allSegments
            .map(
              (seg, i) => `
            <div class="segment-item">
              <div class="segment-number" style="background: ${seg.color}">${i + 1}</div>
              <div class="segment-info">
                <div class="segment-from">${seg.from}</div>
                <div class="segment-arrow">↓</div>
                <div class="segment-to">${seg.to}</div>
              </div>
              <div class="segment-distance">${seg.distance.toFixed(1)} km</div>
            </div>
          `,
            )
            .join('')}
        </div>
      `;
    } else {
      routeSegments.innerHTML = '';
    }
  }

  createArrowIcon(rotation, color) {
    return L.divIcon({
      className: 'arrow-icon',
      html: `<div style="transform: rotate(${rotation}deg); color: ${color}; font-size: 20px; text-shadow: 0 0 3px white;">➤</div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });
  }

  parseActivityDates() {
    this.parsedActivities = [];

    HERITAGE_SITES.forEach((site) => {
      site.activities.forEach((activity) => {
        const parsed = this.parseDateString(activity.date);
        this.parsedActivities.push({
          siteId: site.id,
          siteName: site.name,
          city: site.city,
          activityName: activity.name,
          type: activity.type,
          status: activity.status,
          dateStr: activity.date,
          startDay: parsed.startDay,
          endDay: parsed.endDay,
          isPermanent: parsed.isPermanent,
          isDaily: parsed.isDaily,
          isWeekly: parsed.isWeekly,
          weekDay: parsed.weekDay,
        });
      });
    });
  }

  parseDateString(dateStr) {
    const result = {
      startDay: null,
      endDay: null,
      isPermanent: false,
      isDaily: false,
      isWeekly: false,
      weekDay: null,
    };

    if (dateStr.includes('常年') || dateStr.includes('每日')) {
      result.isPermanent = true;
      result.startDay = 1;
      result.endDay = 30;
      if (dateStr.includes('每日')) {
        result.isDaily = true;
      }
      return result;
    }

    if (dateStr.includes('每周')) {
      result.isWeekly = true;
      const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
      for (let i = 0; i < weekDays.length; i++) {
        if (dateStr.includes('每周' + weekDays[i])) {
          result.weekDay = i;
          break;
        }
      }
      result.startDay = 1;
      result.endDay = 30;
      return result;
    }

    const rangeMatch = dateStr.match(/(\d+)月(\d+)日[^\d]*(\d+)月(\d+)日/);
    if (rangeMatch) {
      const startMonth = parseInt(rangeMatch[1]);
      const startDate = parseInt(rangeMatch[2]);
      const endMonth = parseInt(rangeMatch[3]);
      const endDate = parseInt(rangeMatch[4]);

      if (startMonth === 6 && endMonth === 6) {
        result.startDay = startDate;
        result.endDay = endDate;
      } else if (startMonth === 6 && endMonth > 6) {
        result.startDay = startDate;
        result.endDay = 30;
      } else {
        result.isPermanent = true;
        result.startDay = 1;
        result.endDay = 30;
      }
      return result;
    }

    const singleMatch = dateStr.match(/(\d+)月(\d+)日/);
    if (singleMatch) {
      const month = parseInt(singleMatch[1]);
      const date = parseInt(singleMatch[2]);
      if (month === 6) {
        result.startDay = date;
        result.endDay = date;
      } else {
        result.isPermanent = true;
        result.startDay = 1;
        result.endDay = 30;
      }
      return result;
    }

    result.isPermanent = true;
    result.startDay = 1;
    result.endDay = 30;
    return result;
  }

  isActivityOnDay(activity, day) {
    if (activity.isPermanent) {
      return true;
    }

    if (activity.isWeekly && activity.weekDay !== null) {
      const date = new Date(2026, 5, day);
      if (date.getDay() === activity.weekDay) {
        return true;
      }
      return false;
    }

    if (activity.startDay !== null && activity.endDay !== null) {
      return day >= activity.startDay && day <= activity.endDay;
    }

    return true;
  }

  getActivitiesOnDay(day) {
    return this.parsedActivities.filter((a) => this.isActivityOnDay(a, day));
  }

  getSitesWithActivitiesOnDay(day) {
    const activities = this.getActivitiesOnDay(day);
    const siteIds = new Set(activities.map((a) => a.siteId));
    return HERITAGE_SITES.filter((s) => siteIds.has(s.id));
  }

  initTimeline() {
    this.renderTimelineMilestones();
    this.updateTimelineDisplay();
    this.bindTimelineEvents();
  }

  renderTimelineMilestones() {
    const milestonesContainer = document.getElementById('timeline-milestones');
    if (!milestonesContainer) return;

    const eventDays = new Set();

    this.parsedActivities.forEach((activity) => {
      if (activity.startDay && !activity.isPermanent && !activity.isWeekly) {
        eventDays.add(activity.startDay);
      }
    });

    let milestonesHTML = '';

    const heritageDayPos =
      ((this.heritageDay - this.timelineStartDay) / (this.timelineEndDay - this.timelineStartDay)) *
      100;
    milestonesHTML += `<div class="timeline-milestone heritage-day" style="left: ${heritageDayPos}%;" title="文化遗产日 (6月${this.heritageDay}日)"></div>`;

    eventDays.forEach((day) => {
      if (day !== this.heritageDay && day >= this.timelineStartDay && day <= this.timelineEndDay) {
        const pos =
          ((day - this.timelineStartDay) / (this.timelineEndDay - this.timelineStartDay)) * 100;
        milestonesHTML += `<div class="timeline-milestone" style="left: ${pos}%;" title="6月${day}日"></div>`;
      }
    });

    milestonesContainer.innerHTML = milestonesHTML;
  }

  updateTimelineDisplay() {
    const slider = document.getElementById('timeline-slider');
    const currentDateEl = document.getElementById('timeline-current-date');
    const fillEl = document.getElementById('timeline-fill');
    const heritageBadge = document.getElementById('timeline-heritage-badge');
    const timelineContainer = document.getElementById('timeline-container');

    if (!slider || !currentDateEl || !fillEl) return;

    slider.value = this.currentTimelineDay;
    currentDateEl.textContent = `2026年6月${this.currentTimelineDay}日`;

    const percentage =
      ((this.currentTimelineDay - this.timelineStartDay) /
        (this.timelineEndDay - this.timelineStartDay)) *
      100;
    fillEl.style.width = `${percentage}%`;

    if (this.currentTimelineDay === this.heritageDay) {
      heritageBadge.classList.add('active');
    } else {
      heritageBadge.classList.remove('active');
    }

    if (this.isTimelinePlaying) {
      timelineContainer.classList.add('playing');
    } else {
      timelineContainer.classList.remove('playing');
    }

    this.updateTimelineStats();
  }

  updateTimelineStats() {
    const timelineSites = this.getSitesWithActivitiesOnDay(this.currentTimelineDay);
    const timelineSiteIds = new Set(timelineSites.map((s) => s.id));

    const filteredSites = timelineSites.filter((site) => {
      if (this.selectedTypes.size > 0 && !this.selectedTypes.has(site.type)) {
        return false;
      }

      if (this.selectedCities.size > 0 && !this.selectedCities.has(site.city)) {
        return false;
      }

      if (this.filterFree && !site.isFree && !site.hasDiscount) {
        return false;
      }

      if (this.filterGuide && !site.canBookGuide) {
        return false;
      }

      if (this.filterOnline && !site.hasOnline) {
        return false;
      }

      if (this.filterOffline && !site.hasOffline) {
        return false;
      }

      return true;
    });

    const filteredActivityCount = filteredSites.reduce((count, site) => {
      const todayActivities = site.activities.filter((activity) => {
        const parsed = this.parseDateString(activity.date);
        return this.isActivityOnDay(parsed, this.currentTimelineDay);
      });
      return count + todayActivities.length;
    }, 0);

    const activityCountEl = document.getElementById('timeline-activity-count');
    const siteCountEl = document.getElementById('timeline-site-count');

    if (activityCountEl) activityCountEl.textContent = filteredActivityCount;
    if (siteCountEl) siteCountEl.textContent = filteredSites.length;
  }

  bindTimelineEvents() {
    const slider = document.getElementById('timeline-slider');
    const playBtn = document.getElementById('btn-timeline-play');
    const resetBtn = document.getElementById('btn-timeline-reset');
    const speedSelect = document.getElementById('timeline-speed');

    if (slider) {
      slider.addEventListener('input', (e) => {
        this.currentTimelineDay = parseInt(e.target.value);
        if (this.isTimelinePlaying) {
          this.pauseTimelinePlay();
        }
        this.updateTimelineDisplay();
        this.applyFilters();
      });

      slider.addEventListener('change', (e) => {
        this.currentTimelineDay = parseInt(e.target.value);
        this.updateTimelineDisplay();
        this.applyFilters();
      });
    }

    if (playBtn) {
      playBtn.addEventListener('click', () => {
        this.toggleTimelinePlay();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.resetTimeline();
      });
    }

    if (speedSelect) {
      speedSelect.addEventListener('change', (e) => {
        this.timelinePlaySpeed = parseInt(e.target.value);
        if (this.isTimelinePlaying) {
          this.pauseTimelinePlay();
          this.startTimelinePlay();
        }
      });
    }
  }

  toggleTimelinePlay() {
    if (this.isTimelinePlaying) {
      this.pauseTimelinePlay();
    } else {
      this.startTimelinePlay();
    }
  }

  startTimelinePlay() {
    if (this.isTimelinePlaying) return;

    this.isTimelinePlaying = true;
    const playBtn = document.getElementById('btn-timeline-play');
    if (playBtn) {
      playBtn.textContent = '⏸ 暂停';
      playBtn.classList.add('playing');
    }

    this.updateTimelineDisplay();

    this.timelinePlayInterval = setInterval(() => {
      this.currentTimelineDay++;
      if (this.currentTimelineDay > this.timelineEndDay) {
        this.currentTimelineDay = this.timelineStartDay;
      }
      this.updateTimelineDisplay();
      this.applyFilters();
    }, this.timelinePlaySpeed);
  }

  pauseTimelinePlay() {
    this.isTimelinePlaying = false;
    const playBtn = document.getElementById('btn-timeline-play');
    if (playBtn) {
      playBtn.textContent = '▶ 播放';
      playBtn.classList.remove('playing');
    }

    if (this.timelinePlayInterval) {
      clearInterval(this.timelinePlayInterval);
      this.timelinePlayInterval = null;
    }

    this.updateTimelineDisplay();
  }

  resetTimeline() {
    this.pauseTimelinePlay();
    this.currentTimelineDay = this.timelineStartDay;
    this.updateTimelineDisplay();
    this.applyFilters();
  }

  updateRouteLayer() {
    if (this.routePolyline) {
      this.routePolyline.clearLayers();
      this.routePolyline = null;
    }
    this.routeMarkers.forEach((m) => this.map.removeLayer(m));
    this.routeMarkers = [];
    this.distanceLabels.forEach((l) => this.map.removeLayer(l));
    this.distanceLabels = [];

    if (this.planSites.length < 2) return;

    const grouped = {};
    this.planSites.forEach((site) => {
      if (!grouped[site.city]) {
        grouped[site.city] = [];
      }
      grouped[site.city].push(site);
    });

    const colors = [
      '#e74c3c',
      '#3498db',
      '#2ecc71',
      '#f39c12',
      '#9b59b6',
      '#1abc9c',
      '#e67e22',
      '#34495e',
    ];

    this.routePolyline = L.layerGroup().addTo(this.map);

    let colorIndex = 0;
    Object.values(grouped).forEach((sites) => {
      if (sites.length > 1) {
        const color = colors[colorIndex % colors.length];
        const latlngs = sites.map((site) => [site.lat, site.lng]);

        const polyline = L.polyline(latlngs, {
          color: color,
          weight: 5,
          opacity: 0.8,
          lineJoin: 'round',
          lineCap: 'round',
        });
        this.routePolyline.addLayer(polyline);

        const polylineBg = L.polyline(latlngs, {
          color: 'white',
          weight: 8,
          opacity: 0.5,
          lineJoin: 'round',
          lineCap: 'round',
        });
        this.routePolyline.addLayer(polylineBg);
        polyline.bringToFront();

        for (let i = 0; i < sites.length - 1; i++) {
          const from = L.latLng(sites[i].lat, sites[i].lng);
          const to = L.latLng(sites[i + 1].lat, sites[i + 1].lng);

          const midPoint = L.latLng((from.lat + to.lat) / 2, (from.lng + to.lng) / 2);

          const angle = (Math.atan2(to.lat - from.lat, to.lng - from.lng) * 180) / Math.PI;
          const arrowIcon = this.createArrowIcon(-angle, color);
          const arrowMarker = L.marker(midPoint, {
            icon: arrowIcon,
            interactive: false,
          });
          this.routePolyline.addLayer(arrowMarker);

          const distance = this.calculateDistance(from.lat, from.lng, to.lat, to.lng);
          const perpAngle = ((angle + 90) * Math.PI) / 180;
          const offset = 0.008;
          const labelPos = L.latLng(
            midPoint.lat + Math.sin(perpAngle) * offset,
            midPoint.lng + Math.cos(perpAngle) * offset,
          );

          const distanceLabel = L.divIcon({
            className: 'distance-label',
            html: `<div style="background: white; color: ${color}; padding: 3px 8px; border-radius: 12px; font-size: 11px; font-weight: bold; border: 2px solid ${color}; box-shadow: 0 2px 6px rgba(0,0,0,0.2);">${distance.toFixed(1)} km</div>`,
            iconSize: [60, 24],
            iconAnchor: [30, 12],
          });
          const labelMarker = L.marker(labelPos, {
            icon: distanceLabel,
            interactive: false,
          });
          this.distanceLabels.push(labelMarker);
          this.routePolyline.addLayer(labelMarker);
        }

        sites.forEach((site, index) => {
          const numberIcon = this.createRouteNumberIcon(index + 1, color);
          const offset = 0.002;
          const perpAngle = 0;
          if (index < sites.length - 1) {
            const from = L.latLng(site.lat, site.lng);
            const to = L.latLng(sites[index + 1].lat, sites[index + 1].lng);
            const angle = Math.atan2(to.lat - from.lat, to.lng - from.lng);
            const perpAngleRad = angle + Math.PI / 2;
            const markerPos = L.latLng(
              site.lat + Math.sin(perpAngleRad) * offset,
              site.lng + Math.cos(perpAngleRad) * offset,
            );
            const numberMarker = L.marker(markerPos, {
              icon: numberIcon,
              interactive: false,
              zIndexOffset: 800,
            });
            this.routeMarkers.push(numberMarker);
            this.routePolyline.addLayer(numberMarker);
          } else if (index > 0) {
            const from = L.latLng(sites[index - 1].lat, sites[index - 1].lng);
            const to = L.latLng(site.lat, site.lng);
            const angle = Math.atan2(to.lat - from.lat, to.lng - from.lng);
            const perpAngleRad = angle + Math.PI / 2;
            const markerPos = L.latLng(
              site.lat + Math.sin(perpAngleRad) * offset,
              site.lng + Math.cos(perpAngleRad) * offset,
            );
            const numberMarker = L.marker(markerPos, {
              icon: numberIcon,
              interactive: false,
              zIndexOffset: 800,
            });
            this.routeMarkers.push(numberMarker);
            this.routePolyline.addLayer(numberMarker);
          } else {
            const numberMarker = L.marker([site.lat + offset, site.lng], {
              icon: numberIcon,
              interactive: false,
              zIndexOffset: 800,
            });
            this.routeMarkers.push(numberMarker);
            this.routePolyline.addLayer(numberMarker);
          }
        });

        colorIndex++;
      }
    });

    const bounds = this.planSites.map((s) => [s.lat, s.lng]);
    if (bounds.length > 0) {
      this.map.fitBounds(bounds, { padding: [80, 80] });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new HeritageMapApp();
});
