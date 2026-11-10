import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import PortalModal from './PortalModal';
import { useAppearance } from './AppearanceProvider';

export function locationPoint(value){
  if(value?.latitude==null||value?.longitude==null||value.latitude===''||value.longitude==='')return null;
  const latitude=Number(value.latitude),longitude=Number(value.longitude);
  return Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180?{latitude,longitude}:null;
}

export default function LocationPickerModal({value,onConfirm,onClose}){
  const { palette } = useAppearance();
  const markerColors = useRef(palette);
  markerColors.current = palette;
  useEffect(() => { marker.current?.setStyle({ color:palette.primary, fillColor:palette.accent }); }, [palette]);
  const initial=useRef(locationPoint(value)),[point,setPoint]=useState(initial.current),[locating,setLocating]=useState(false),[error,setError]=useState('');
  const container=useRef(null),map=useRef(null),marker=useRef(null),geolocationVersion=useRef(0),choose=useRef(null);
  useEffect(()=>{
    const center=initial.current?[initial.current.latitude,initial.current.longitude]:[12.75,121.49];
    const instance=L.map(container.current,{scrollWheelZoom:true,worldCopyJump:true}).setView(center,initial.current?15:13);
    map.current=instance;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(instance);
    function select(latlng,recenter=false){
      const wrapped=L.latLng(latlng.lat,latlng.lng).wrap();
      const selected=locationPoint({latitude:Number(wrapped.lat.toFixed(8)),longitude:Number(wrapped.lng.toFixed(8))});
      if(!selected)return;
      geolocationVersion.current++;setLocating(false);setError('');setPoint(selected);
      if(marker.current)marker.current.setLatLng([selected.latitude,selected.longitude]);
      else marker.current=L.circleMarker([selected.latitude,selected.longitude],{radius:10,color:markerColors.current.primary,weight:3,fillColor:markerColors.current.accent,fillOpacity:0.85}).addTo(instance);
      if(recenter)instance.setView([selected.latitude,selected.longitude],Math.max(instance.getZoom(),16));
    }
    choose.current=select;
    if(initial.current)marker.current=L.circleMarker(center,{radius:10,color:markerColors.current.primary,weight:3,fillColor:markerColors.current.accent,fillOpacity:0.85}).addTo(instance);
    instance.on('click',event=>select(event.latlng));
    const resize=()=>instance.invalidateSize();
    const timer=setTimeout(resize,100);
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;
    observer?.observe(container.current);window.addEventListener('resize',resize);
    return()=>{geolocationVersion.current++;choose.current=null;clearTimeout(timer);observer?.disconnect();window.removeEventListener('resize',resize);instance.remove();map.current=null;marker.current=null;};
  },[]);
  function locate(){
    if(!navigator.geolocation){setError('Your browser cannot provide a location. Choose a point on the map.');return;}
    const current=++geolocationVersion.current;setLocating(true);setError('');
    navigator.geolocation.getCurrentPosition(position=>{if(current===geolocationVersion.current&&choose.current)choose.current({lat:position.coords.latitude,lng:position.coords.longitude},true);},()=>{if(current===geolocationVersion.current&&map.current){setLocating(false);setError('Location access was unavailable. You can still click or tap the map.');}},{timeout:10000,enableHighAccuracy:true});
  }
  return <PortalModal title="Choose service location" onClose={onClose} wide>
    <p>Click or tap the map to place your pin. Zoom in to choose the exact service location.</p>
    <p className="ho-muted">“Use my current location” asks your browser for location permission once. You can choose a map pin without granting access.</p>
    <div className="ho-table-actions ho-location-tools"><button className="ho-button-secondary" disabled={locating} onClick={locate}>{locating?'Finding location…':'Use my current location'}</button><button className="ho-button-secondary" onClick={()=>{const center=map.current?.getCenter();if(center)choose.current?.(center);}}>Select map center</button></div>
    {error&&<p role="alert" className="ho-error">{error}</p>}
    <div ref={container} className="ho-location-map" aria-label="Choose a service location on the map"/>
    <div className="ho-location-selection"><strong>{point?'Selected location':'No location selected'}</strong><output aria-label="Selected map coordinates" aria-live="polite">{point?`${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`:'Click or tap a point to continue.'}</output></div>
    <footer className="ho-modal-footer"><div className="ho-table-actions"><button className="ho-button-secondary" onClick={onClose}>Cancel</button><button disabled={!point} onClick={()=>onConfirm(point)}>Use this location</button></div></footer>
  </PortalModal>;
}
