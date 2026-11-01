import { validPoint } from './onboarding.ts';
import type { Point } from './types.ts';

export function locationMapDocument(initial: Point | null, primary: string): string {
  const point = validPoint(initial) ? { latitude: initial.latitude, longitude: initial.longitude } : null;
  const payload = JSON.stringify({ point, center: point || { latitude: 12.75, longitude: 121.49 }, primary: /^#[a-fA-F0-9]{6}$/.test(primary) ? primary : '#087f76' });
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src data: https://tile.openstreetmap.org https://unpkg.com; connect-src https://tile.openstreetmap.org;">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
    <style>html,body,#map{height:100%;width:100%;margin:0;background:#e9eff1}body{font-family:system-ui,sans-serif}</style></head><body>
    <div id="map" role="img" aria-label="Choose your service location"></div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
    <script>
    const payload=${payload};
    function notify(message){if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(message));}else{window.parent.postMessage({source:'hanaply-location',...message},'*');}}
    if(!window.L){notify({kind:'error'});}else{
      const map=L.map('map').setView([payload.center.latitude,payload.center.longitude],14);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'}).addTo(map);
      let marker=null;
      function select(point,announce=true){if(!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)||Math.abs(point.latitude)>90||Math.abs(point.longitude)>180)return;
        if(marker){marker.setLatLng([point.latitude,point.longitude]);}else{marker=L.circleMarker([point.latitude,point.longitude],{radius:9,color:payload.primary,fillColor:payload.primary,fillOpacity:.85}).addTo(map);}
        if(announce)notify({kind:'point',point});
      }
      if(payload.point)select(payload.point,false);
      map.on('click',event=>select({latitude:event.latlng.lat,longitude:event.latlng.lng}));
      notify({kind:'ready'});
    }</script></body></html>`;
}
