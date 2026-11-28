/*
 * Config entries in `places` are one of:
 *   'placeId'                                   Google place
 *   ['placeId', 'Alias']                        Google place with an alias
 *   { osm: 'node/123', name?: 'Alias' }         OpenStreetMap element
 *   { name: 'Shop', hours: 'Mo-Fr 09:00-17:00' }            own hours, OSM opening_hours syntax
 *   { name: 'Shop', opening_hours: { periods: [...] } }     own hours, Google periods
 */
function placeType (placeConfig) {
  if (placeConfig === null || typeof placeConfig !== 'object' || Array.isArray(placeConfig)) return 'google'
  return placeConfig.osm !== undefined ? 'osm' : 'custom'
}

function getPlaceId (placeConfig) {
  return Array.isArray(placeConfig) ? placeConfig[0] : placeConfig
}

// Unique id of a config entry, whatever its type. Used to find cached data for it.
function placeKey (placeConfig, index) {
  const type = placeType(placeConfig)
  if (type === 'osm') return 'osm:' + placeConfig.osm
  if (type === 'custom') return 'custom:' + index
  return getPlaceId(placeConfig)
}

function replacePlaceNamesWithUsersOwnAlias (result, places) {
  places.forEach((place) => {
    if (Array.isArray(place)) {
      const placeId = place[0]
      const placeName = place[1]
      const placeToGiveAlias = result.find(p => p && placeId === p.place_id)
      if (placeToGiveAlias) {
        placeToGiveAlias.alias = placeName
      }
    }
  })
  return result
}

module.exports = { placeType, getPlaceId, placeKey, replacePlaceNamesWithUsersOwnAlias }
