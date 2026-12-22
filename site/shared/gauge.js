'use strict';
// The latest river flow from a USGS gauge, or an error if it can't be trusted. Honk River and the front page both use it.
async function gauge(site) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch('https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items?f=json&parameter_code=00060&monitoring_location_id=USGS-' + site, { signal: c.signal });
    if (!r.ok) throw Error(r.status);
    const p = (await r.json()).features[0].properties, v = Number(p.value);
    // Missing readings come back null or as large negative numbers; a day-old reading is not "now".
    if (p.value === null || !(v >= 0) || Date.now() - Date.parse(p.time) > 864e5) throw Error('no current reading');
    return { v, time: new Date(p.time) };
  } finally { clearTimeout(t); }
}
const cfs = v => Math.round(v).toLocaleString('en-US') + ' cu ft/s';
