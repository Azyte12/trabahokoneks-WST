import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import LocationPickerModal from './LocationPickerModal';
import WorkerOnboardingPanel from './WorkerOnboardingPanel';
import api from '../api/axios';
import L from 'leaflet';

const mockMap={setView:jest.fn().mockReturnThis(),on:jest.fn(),remove:jest.fn(),invalidateSize:jest.fn(),getZoom:()=>13,getCenter:()=>({lat:12.75,lng:121.49})};
const mockMarker={addTo:jest.fn().mockReturnThis(),setLatLng:jest.fn().mockReturnThis()};
jest.mock('leaflet',()=>({__esModule:true,default:{map:jest.fn(()=>mockMap),tileLayer:jest.fn(()=>({addTo:jest.fn()})),circleMarker:jest.fn(()=>mockMarker),latLng:jest.fn((lat,lng)=>({wrap:()=>({lat,lng})}))}}));
jest.mock('../api/axios',()=>({get:jest.fn(),put:jest.fn()}));
function choosePoint(latitude,longitude){const handler=mockMap.on.mock.calls.find(([name])=>name==='click')[1];act(()=>handler({latlng:{lat:latitude,lng:longitude}}));}
beforeEach(()=>{jest.clearAllMocks();L.map.mockReturnValue(mockMap);L.tileLayer.mockReturnValue({addTo:jest.fn()});L.circleMarker.mockReturnValue(mockMarker);L.latLng.mockImplementation((lat,lng)=>({wrap:()=>({lat,lng})}));mockMap.setView.mockReturnValue(mockMap);mockMarker.addTo.mockReturnValue(mockMarker);});

test('clicking the map selects coordinates without typing and confirmation returns the chosen point',()=>{
  const confirm=jest.fn();render(<LocationPickerModal value={{latitude:'',longitude:''}} onClose={jest.fn()} onConfirm={confirm}/>);
  expect(screen.getByRole('button',{name:'Use this location'})).toBeDisabled();
  choosePoint(12.77012345,121.50123456);
  expect(screen.getByLabelText('Selected map coordinates')).toHaveTextContent('12.770123, 121.501235');
  fireEvent.click(screen.getByRole('button',{name:'Use this location'}));
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({latitude:12.77012345,longitude:121.50123456}));
});

test('cancelling a different map point does not change the saved form location',()=>{
  const confirm=jest.fn(),close=jest.fn();render(<LocationPickerModal value={{latitude:12.75,longitude:121.49}} onClose={close} onConfirm={confirm}/>);
  choosePoint(12.8,121.55);fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  expect(close).toHaveBeenCalledTimes(1);expect(confirm).not.toHaveBeenCalled();
});

test('selecting the map center works without device-location permission',()=>{
  const confirm=jest.fn();render(<LocationPickerModal value={null} onClose={jest.fn()} onConfirm={confirm}/>);
  fireEvent.click(screen.getByRole('button',{name:'Select map center'}));fireEvent.click(screen.getByRole('button',{name:'Use this location'}));
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({latitude:12.75,longitude:121.49}));
});

test('entering an address pinpoints it on the map and lets the user confirm accuracy',async()=>{
  const confirm=jest.fn();render(<LocationPickerModal value={null} onClose={jest.fn()} onConfirm={confirm}/>);
  fireEvent.change(screen.getByLabelText('Enter address to pinpoint'),{target:{value:'Barangay Anilao, Bongabong, Oriental Mindoro'}});
  fireEvent.click(screen.getByRole('button',{name:'Pinpoint address on map'}));
  expect(await screen.findByText(/Pinpointed: Barangay Anilao, Bongabong, Oriental Mindoro/)).toBeInTheDocument();
  expect(screen.getByLabelText('Selected map coordinates')).toHaveTextContent('12.718500, 121.481200');
  fireEvent.click(screen.getByRole('button',{name:'Use this location'}));
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({latitude:12.7185,longitude:121.4812,address:'Barangay Anilao, Bongabong, Oriental Mindoro'}));
});

test('a Worker can save the chosen map point through the existing onboarding API',async()=>{
  const data={worker:{verification_status:'Pending',is_available:false,bio:'Local services',base_rate:500,operating_radius_km:10,years_experience:2,latitude:null,longitude:null},skills:[1],categories:[{category_id:1,category_name:'Electrical'}],documents:[],is_complete:false,has_approved_identity:false};
  api.get.mockResolvedValue({data});api.put.mockResolvedValue({data:{message:'Profile saved.'}});
  render(<WorkerOnboardingPanel/>);await screen.findByText('Verification: Pending');
  fireEvent.click(screen.getByRole('button',{name:'Edit service profile'}));
  expect(screen.queryByLabelText('Service latitude')).not.toBeInTheDocument();expect(screen.getByRole('button',{name:'Save service profile'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Choose location on map'}));
  choosePoint(12.75123,121.49321);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Use this location'}));
  fireEvent.click(screen.getByRole('button',{name:'Save service profile'}));
  await waitFor(()=>expect(api.put).toHaveBeenCalledWith('/api/worker/onboarding',expect.objectContaining({latitude:12.75123,longitude:121.49321,skills:[1]})));
});
