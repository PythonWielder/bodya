'use strict';
// Today's St. Marys flow, on top of the Honk River picture. No trustworthy reading, no label.
gauge('04182000').then(({ v, time }) => {
  const today = time.toDateString() === new Date().toDateString();
  const when = time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', ...(today ? {} : { weekday: 'short' }) });
  const el = document.getElementById('reading');
  el.textContent = `St. Marys: ${cfs(v)}, ${when} (USGS)`;
  el.hidden = false;
}).catch(() => {});
