import L from 'leaflet'
import raw from '../data/gaoxin-classrooms.geojson?raw'

const rooms = JSON.parse(raw).features

export function roomsForFloor(building, floor) {
  return rooms.filter(({ properties: p }) => p.building === building && p.level + 'F' === floor)
}

// 文字随屏幕上的房间宽度缩写，缩至校园视角时隐藏，避免标号互相遮挡。
function labelFor(feature, width, height) {
  if (height < 16) return ''
  const { name, kind } = feature.properties
  if (kind === 'staffroom') return width >= 72 ? name : width >= 31 ? '休息' : ''
  const short = name.split('-')[1]
  if (width >= name.length * 8 + 8) return name
  // 保留分区字母，避免 B101 和 C101 同时显示成 101。
  return width >= short.length * 6 ? short : ''
}

export function createClassroomLayer(map, onSelect) {
  let activeId = null
  function style(feature) {
    const active = feature.id === activeId
    const staff = feature.properties.kind === 'staffroom'
    return {
      className: 'indoor-room',
      color: active ? '#103f39' : staff ? '#856126' : '#267467',
      weight: active ? 3 : 1.5,
      fillColor: active ? '#145e55' : staff ? '#ffe7a7' : '#bde9da',
      fillOpacity: 1,
      smoothFactor: 0,
    }
  }

  const polygons = L.geoJSON(null, {
    style,
    onEachFeature(feature, layer) {
      layer.on('click', () => onSelect(feature.id))
    },
  }).addTo(map)
  const labels = L.layerGroup().addTo(map)

  function updateLabels() {
    labels.clearLayers()
    polygons.eachLayer(layer => {
      const bounds = layer.getBounds()
      const size = map.project(bounds.getSouthEast()).subtract(map.project(bounds.getNorthWest()))
      const text = labelFor(layer.feature, size.x, size.y)
      if (!text) return
      const active = layer.feature.id === activeId
      const compact = size.x < text.length * 7.5
      labels.addLayer(L.marker(bounds.getCenter(), {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'room-label' + (active ? ' is-active' : '') + (compact ? ' compact' : ''),
          html: text,
          iconSize: [Math.round(size.x), 18],
        }),
      }))
    })
  }
  map.on('zoomend', updateLabels)

  function focus(id) {
    activeId = id
    polygons.setStyle(style)
    const selected = polygons.getLayers().find(layer => layer.feature.id === id)
    selected?.bringToFront()
    updateLabels()
    return (selected || polygons).getBounds()
  }

  return {
    focus,
    getBounds: () => polygons.getBounds(),
    show(features) {
      polygons.clearLayers()
      polygons.addData(features)
      focus(null)
    },
  }
}
