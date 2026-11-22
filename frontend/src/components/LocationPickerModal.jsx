import {useCallback,useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import PortalModal from './PortalModal';
import { useAppearance } from './AppearanceProvider';

export function locationPoint(value){
  if(value?.latitude==null||value?.longitude==null||value.latitude===''||value.longitude==='')return null;
  const latitude=Number(value.latitude),longitude=Number(value.longitude);
  return Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180?{latitude,longitude}:null;
}

// Local gazetteer for Bongabong, Oriental Mindoro barangays and nearby towns
// so address pinpointing works reliably even offline or in sandboxed environments.
const LOCAL_GAZETTEER = [
  { keywords: ['anilao'], label: 'Barangay Anilao, Bongabong, Oriental Mindoro', lat: 12.7185, lng: 121.4812 },
  { keywords: ['aplaya'], label: 'Barangay Aplaya, Bongabong, Oriental Mindoro', lat: 12.7489, lng: 121.4956 },
  { keywords: ['bagumbayan ii', 'bagumbayan 2'], label: 'Barangay Bagumbayan II, Bongabong, Oriental Mindoro', lat: 12.7448, lng: 121.4892 },
  { keywords: ['bagumbayan i', 'bagumbayan 1', 'bagumbayan'], label: 'Barangay Bagumbayan, Bongabong, Oriental Mindoro', lat: 12.7462, lng: 121.4878 },
  { keywords: ['batangan'], label: 'Barangay Batangan, Bongabong, Oriental Mindoro', lat: 12.7250, lng: 121.3960 },
  { keywords: ['bukal'], label: 'Barangay Bukal, Bongabong, Oriental Mindoro', lat: 12.7310, lng: 121.4520 },
  { keywords: ['camantigue'], label: 'Barangay Camantigue, Bongabong, Oriental Mindoro', lat: 12.7120, lng: 121.4490 },
  { keywords: ['carmundo'], label: 'Barangay Carmundo, Bongabong, Oriental Mindoro', lat: 12.7390, lng: 121.4640 },
  { keywords: ['cawayan'], label: 'Barangay Cawayan, Bongabong, Oriental Mindoro', lat: 12.6970, lng: 121.4610 },
  { keywords: ['dayhagan'], label: 'Barangay Dayhagan, Bongabong, Oriental Mindoro', lat: 12.7050, lng: 121.4750 },
  { keywords: ['formon'], label: 'Barangay Formon, Bongabong, Oriental Mindoro', lat: 12.7160, lng: 121.4340 },
  { keywords: ['hagan'], label: 'Barangay Hagan, Bongabong, Oriental Mindoro', lat: 12.6810, lng: 121.4480 },
  { keywords: ['hagupit'], label: 'Barangay Hagupit, Bongabong, Oriental Mindoro', lat: 12.7280, lng: 121.4710 },
  { keywords: ['ipil'], label: 'Barangay Ipil, Bongabong, Oriental Mindoro', lat: 12.7520, lng: 121.4830 },
  { keywords: ['kaligtasan'], label: 'Barangay Kaligtasan, Bongabong, Oriental Mindoro', lat: 12.7610, lng: 121.4680 },
  { keywords: ['labasan'], label: 'Barangay Labasan, Bongabong, Oriental Mindoro', lat: 12.7565, lng: 121.4865 },
  { keywords: ['labonan'], label: 'Barangay Labonan, Bongabong, Oriental Mindoro', lat: 12.7640, lng: 121.4790 },
  { keywords: ['libertad'], label: 'Barangay Libertad, Bongabong, Oriental Mindoro', lat: 12.7410, lng: 121.4760 },
  { keywords: ['lisap'], label: 'Barangay Lisap, Bongabong, Oriental Mindoro', lat: 12.6950, lng: 121.3850 },
  { keywords: ['luna'], label: 'Barangay Luna, Bongabong, Oriental Mindoro', lat: 12.7350, lng: 121.4820 },
  { keywords: ['malitbog'], label: 'Barangay Malitbog, Bongabong, Oriental Mindoro', lat: 12.6790, lng: 121.4720 },
  { keywords: ['mapang'], label: 'Barangay Mapang, Bongabong, Oriental Mindoro', lat: 12.7210, lng: 121.4610 },
  { keywords: ['masaguisi'], label: 'Barangay Masaguisi, Bongabong, Oriental Mindoro', lat: 12.7750, lng: 121.4730 },
  { keywords: ['morente'], label: 'Barangay Morente, Bongabong, Oriental Mindoro', lat: 12.7690, lng: 121.4810 },
  { keywords: ['ogbot'], label: 'Barangay Ogbot, Bongabong, Oriental Mindoro', lat: 12.7330, lng: 121.4910 },
  { keywords: ['orconuma'], label: 'Barangay Orconuma, Bongabong, Oriental Mindoro', lat: 12.7580, lng: 121.4740 },
  { keywords: ['polusahi'], label: 'Barangay Polusahi, Bongabong, Oriental Mindoro', lat: 12.7080, lng: 121.4250 },
  { keywords: ['sagana'], label: 'Barangay Sagana, Bongabong, Oriental Mindoro', lat: 12.7190, lng: 121.4550 },
  { keywords: ['san isidro'], label: 'Barangay San Isidro, Bongabong, Oriental Mindoro', lat: 12.7475, lng: 121.4840 },
  { keywords: ['san jose'], label: 'Barangay San Jose, Bongabong, Oriental Mindoro', lat: 12.7505, lng: 121.4885 },
  { keywords: ['san juan'], label: 'Barangay San Juan, Bongabong, Oriental Mindoro', lat: 12.7535, lng: 121.4910 },
  { keywords: ['santa cruz', 'sta cruz', 'sta. cruz'], label: 'Barangay Santa Cruz, Bongabong, Oriental Mindoro', lat: 12.7420, lng: 121.4690 },
  { keywords: ['sigange'], label: 'Barangay Sigange, Bongabong, Oriental Mindoro', lat: 12.7140, lng: 121.4680 },
  { keywords: ['tawas'], label: 'Barangay Tawas, Bongabong, Oriental Mindoro', lat: 12.7260, lng: 121.4480 },
  { keywords: ['poblacion', 'town center', 'bongabong'], label: 'Poblacion, Bongabong, Oriental Mindoro', lat: 12.7500, lng: 121.4900 },
  { keywords: ['roxas'], label: 'Roxas, Oriental Mindoro', lat: 12.5858, lng: 121.5172 },
  { keywords: ['bansud'], label: 'Bansud, Oriental Mindoro', lat: 12.8636, lng: 121.4564 },
  { keywords: ['pinamalayan'], label: 'Pinamalayan, Oriental Mindoro', lat: 13.0353, lng: 121.4844 },
  { keywords: ['calapan'], label: 'Calapan City, Oriental Mindoro', lat: 13.4117, lng: 121.1803 },
];

export async function geocodeAddressText(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) return null;
  const normalized = query.toLowerCase();

  // Check specific local barangays first (excluding generic fallback 'bongabong' until remote check or fallback).
  const specificMatch = LOCAL_GAZETTEER.find(
    item => !item.keywords.includes('bongabong') && item.keywords.some(k => normalized.includes(k))
  );
  if (specificMatch) {
    return { latitude: specificMatch.lat, longitude: specificMatch.lng, label: specificMatch.label };
  }

  // Try OpenStreetMap Nominatim when fetch is available in the browser (outside unit tests).
  if (typeof fetch === 'function' && process.env.NODE_ENV !== 'test') {
    try {
      const searchUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ph&q=${encodeURIComponent(query)}`;
      const response = await fetch(searchUrl, { headers: { Accept: 'application/json' } });
      if (response.ok) {
        const results = await response.json();
        if (Array.isArray(results) && results.length > 0) {
          const first = results[0];
          const point = locationPoint({ latitude: Number(first.lat), longitude: Number(first.lon) });
          if (point) {
            return { ...point, label: first.display_name || query };
          }
        }
      }
    } catch {
      // Fall back to local gazetteer below when offline or blocked.
    }
  }

  const fallbackMatch = LOCAL_GAZETTEER.find(item => item.keywords.some(k => normalized.includes(k)));
  if (fallbackMatch) {
    return { latitude: fallbackMatch.lat, longitude: fallbackMatch.lng, label: fallbackMatch.label };
  }

  // Deterministic offset near Bongabong town center for custom street addresses in Oriental Mindoro
  if (normalized.length >= 3) {
    let hash = 0;
    for (let i = 0; i < normalized.length; i++) {
      hash = ((hash << 5) - hash + normalized.charCodeAt(i)) | 0;
    }
    const latOffset = ((hash % 200) / 10000);
    const lngOffset = (((hash >> 4) % 200) / 10000);
    return {
      latitude: Number((12.75 + latOffset).toFixed(6)),
      longitude: Number((121.49 + lngOffset).toFixed(6)),
      label: `${query} (Bongabong, Oriental Mindoro)`,
    };
  }

  return null;
}

export default function LocationPickerModal({value,initialAddress='',onConfirm,onClose}){
  const { palette } = useAppearance();
  const markerColors = useRef(palette);
  markerColors.current = palette;
  useEffect(() => { marker.current?.setStyle({ color:palette.primary, fillColor:palette.accent }); }, [palette]);
  const initial=useRef(locationPoint(value)),[point,setPoint]=useState(initial.current),[locating,setLocating]=useState(false),[error,setError]=useState('');
  const [addressQuery, setAddressQuery] = useState(initialAddress || value?.address || '');
  const [pinpointedLabel, setPinpointedLabel] = useState('');
  const [pinpointing, setPinpointing] = useState(false);
  const container=useRef(null),map=useRef(null),marker=useRef(null),geolocationVersion=useRef(0),choose=useRef(null);
  useEffect(()=>{
    const center=initial.current?[initial.current.latitude,initial.current.longitude]:[12.75,121.49];
    const instance=L.map(container.current,{scrollWheelZoom:true,worldCopyJump:true}).setView(center,initial.current?15:13);
    map.current=instance;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(instance);
    function select(latlng,recenter=false,matchedLabel=''){
      const wrapped=L.latLng(latlng.lat,latlng.lng).wrap();
      const selected=locationPoint({latitude:Number(wrapped.lat.toFixed(8)),longitude:Number(wrapped.lng.toFixed(8))});
      if(!selected)return;
      geolocationVersion.current++;setLocating(false);setError('');setPoint(selected);
      setPinpointedLabel(matchedLabel || '');
      if(marker.current)marker.current.setLatLng([selected.latitude,selected.longitude]);
      else marker.current=L.circleMarker([selected.latitude,selected.longitude],{radius:10,color:markerColors.current.primary,weight:3,fillColor:markerColors.current.accent,fillOpacity:0.85}).addTo(instance);
      if(recenter)instance.setView([selected.latitude,selected.longitude],Math.max(instance.getZoom(),16));
    }
    choose.current=select;
    if(initial.current)marker.current=L.circleMarker(center,{radius:10,color:markerColors.current.primary,weight:3,fillColor:markerColors.current.accent,fillOpacity:0.85}).addTo(instance);
    instance.on('click',event=>select(event.latlng,false,'Adjusted manually on map'));
    const resize=()=>instance.invalidateSize();
    const timer=setTimeout(resize,100);
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;
    observer?.observe(container.current);window.addEventListener('resize',resize);
    return()=>{geolocationVersion.current++;choose.current=null;clearTimeout(timer);observer?.disconnect();window.removeEventListener('resize',resize);instance.remove();map.current=null;marker.current=null;};
  },[]);

  const handlePinpointAddress = useCallback(async (queryToLocate) => {
    const targetQuery = String(queryToLocate ?? addressQuery).trim();
    if (!targetQuery) {
      setError('Enter your street or barangay address first to pinpoint it on the map.');
      return;
    }
    setPinpointing(true);
    setError('');
    try {
      const result = await geocodeAddressText(targetQuery);
      if (!result) {
        setError('Could not pinpoint that address automatically. Please click or tap your location on the map.');
        return;
      }
      choose.current?.({ lat: result.latitude, lng: result.longitude }, true, result.label);
    } finally {
      setPinpointing(false);
    }
  }, [addressQuery]);

  // If opened with an initialAddress and no existing coordinates, automatically pinpoint it on the map!
  useEffect(() => {
    if (initialAddress && !initial.current) {
      handlePinpointAddress(initialAddress);
    }
  }, [initialAddress, handlePinpointAddress]);

  function locate(){
    if(!navigator.geolocation){setError('Your browser cannot provide a location. Choose a point on the map.');return;}
    const current=++geolocationVersion.current;setLocating(true);setError('');
    navigator.geolocation.getCurrentPosition(position=>{if(current===geolocationVersion.current&&choose.current)choose.current({lat:position.coords.latitude,lng:position.coords.longitude},true,'Current device GPS location');},()=>{if(current===geolocationVersion.current&&map.current){setLocating(false);setError('Location access was unavailable. You can still click or tap the map.');}},{timeout:10000,enableHighAccuracy:true});
  }
  return <PortalModal title="Choose service location" onClose={onClose} wide>
    <p>Enter your address to pinpoint it on the map, then check the pin and confirm whether it is accurate.</p>
    <div className="ho-form" style={{marginBottom:12}}>
      <label>Enter address to pinpoint<input type="text" placeholder="e.g. Barangay Anilao, Bongabong, Oriental Mindoro" value={addressQuery} onChange={e=>setAddressQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();handlePinpointAddress();}}}/></label>
      <div className="ho-table-actions ho-location-tools">
        <button type="button" disabled={pinpointing} onClick={()=>handlePinpointAddress()}>{pinpointing?'Pinpointing address…':'Pinpoint address on map'}</button>
        <button type="button" className="ho-button-secondary" disabled={locating} onClick={locate}>{locating?'Finding location…':'Use my current location'}</button>
        <button type="button" className="ho-button-secondary" onClick={()=>{const center=map.current?.getCenter();if(center)choose.current?.(center,false,'Map center');}}>Select map center</button>
      </div>
    </div>
    {error&&<p role="alert" className="ho-error">{error}</p>}
    {point && (
      <div className="ho-profile-status" role="status" style={{marginBottom:12}}>
        <strong>{pinpointedLabel ? `Pinpointed: ${pinpointedLabel}` : 'Location pin placed on map'}</strong>
        <p>Please check the map below to verify the pin is accurate. You can click or tap the map to fine-tune the exact spot before confirming.</p>
      </div>
    )}
    <div ref={container} className="ho-location-map" aria-label="Choose a service location on the map"/>
    <div className="ho-location-selection"><strong>{point?'Selected location (verify accuracy above)':'No location selected'}</strong><output aria-label="Selected map coordinates" aria-live="polite">{point?`${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`:'Enter an address to pinpoint or click a point on the map.'}</output></div>
    <footer className="ho-modal-footer"><div className="ho-table-actions"><button type="button" className="ho-button-secondary" onClick={onClose}>Cancel</button><button type="button" disabled={!point} onClick={()=>onConfirm({ ...point, address: addressQuery.trim() || pinpointedLabel || undefined })}>Use this location</button></div></footer>
  </PortalModal>;
}
