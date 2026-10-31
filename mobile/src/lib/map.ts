import type { Origin, Worker } from './types.ts';

export function mapDocument(workers: Worker[], origin: Origin, primary: string): string {
  const validPoint = (latitude: unknown, longitude: unknown) => typeof latitude === 'number' && typeof longitude === 'number' && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const markers = workers.filter(worker => validPoint(worker.latitude, worker.longitude))
    .map(worker => ({ id: worker.worker_id, name: worker.full_name, latitude: worker.latitude, longitude: worker.longitude, available: worker.is_available && worker.verification_status === 'Verified' }));
  const data = JSON.stringify({ markers, origin: validPoint(origin.latitude, origin.longitude) ? origin : { latitude: 12.75, longitude: 121.49, label: 'Bongabong reference point' }, primary: /^#[a-fA-F0-9]{6}$/.test(primary) ? primary : '#087f76' })
    .replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src data: https://tile.openstreetmap.org https://unpkg.com; connect-src https://tile.openstreetmap.org;">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
    <style>html,body,#map{height:100%;width:100%;margin:0;background:#e9eff1}body{font-family:system-ui,sans-serif}.leaflet-tooltip{font-size:13px}</style>
    </head><body><div id="map" role="img" aria-label="Worker locations around Bongabong"></div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
    <script>
      const payload=${data};
      function notify(message){if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(message));}else{window.parent.postMessage({source:'hanaply-map',...message},'*');}}
      if(!window.L){notify({kind:'error'});}else{
        const map=L.map('map').setView([payload.origin.latitude,payload.origin.longitude],12);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'}).addTo(map);
        const label=document.createElement('span');label.textContent=payload.origin.label;
        L.circleMarker([payload.origin.latitude,payload.origin.longitude],{radius:7,color:'#526e78',fillColor:'#ffffff',fillOpacity:1}).addTo(map).bindTooltip(label);
        const bounds=[[payload.origin.latitude,payload.origin.longitude]];
        for(const worker of payload.markers){
          const text=document.createElement('span');text.textContent=worker.name;
          L.circleMarker([worker.latitude,worker.longitude],{radius:8,color:worker.available?payload.primary:'#7a8990',fillColor:worker.available?payload.primary:'#bcc8cd',fillOpacity:.85}).addTo(map).bindTooltip(text).on('click',()=>notify({kind:'select',id:worker.id}));
          bounds.push([worker.latitude,worker.longitude]);
        }
        if(bounds.length>1)map.fitBounds(bounds,{padding:[25,25],maxZoom:14});
        notify({kind:'ready'});
      }
    </script></body></html>`;
}
