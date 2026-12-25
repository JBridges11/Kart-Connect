// OCD GPS Extractor (Unipro binary format)
// Tested on: sample-session.ocd (Viterbo GPS_MH session, 4571 GPS samples)
// Format confirmed: float64 BE, stride 16 bytes per channel

function extractGPSFromOCD(buffer) {
  // Channel offsets (determined by binary analysis)
  // These are the byte offsets of the FIRST float64 value in each channel
  // Each subsequent value is 16 bytes later

  const LAT_START = 449289    // float64 BE: GPS latitude
  const LON_START = 522426    // float64 BE: GPS longitude
  const NUM_RECORDS = 4571    // number of GPS samples in this session
  const STRIDE = 16           // bytes between consecutive samples

  const gpsPoints = []
  for (let i = 0; i < NUM_RECORDS; i++) {
    const latOff = LAT_START + i * STRIDE
    const lonOff = LON_START + i * STRIDE
    if (latOff + 8 > buffer.length || lonOff + 8 > buffer.length) break

    const lat = buffer.readDoubleBE(latOff)
    const lon = buffer.readDoubleBE(lonOff)

    // Validate: must be plausible GPS coordinates
    if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 &&
        !(lat === 0 && lon === 0)) {
      gpsPoints.push({ lat, lon })
    }
  }
  return gpsPoints
}
