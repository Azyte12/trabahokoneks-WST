import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import AdminVerificationPanel from './AdminVerificationPanel';
import api from '../api/axios';

jest.mock('../api/axios',()=>({get:jest.fn(),post:jest.fn(),patch:jest.fn()}));
const row={worker_id:11,full_name:'Alice',email:'alice@example.test',verification_status:'Pending',account_status:'active',document_count:1};
const details={worker:{worker_id:11,verification_status:'Pending',bio:'Local electrical services',base_rate:500,operating_radius_km:10,years_experience:2,latitude:12.75,longitude:121.49},user:{full_name:'Alice',email:'alice@example.test',contact_number:'09123456789',account_status:'active'},skills:[{category_id:1,category_name:'Electrical Repair',is_active:true}],documents:[{document_id:1,document_type:'Government ID',review_status:'Pending',created_at:'2026-10-25 01:00:00',file_available:true}],is_complete:true,review_version:'a'.repeat(64)};
const listing={data:[row],from:1,to:1,total:1,last_page:1,next_page_url:null};
beforeEach(()=>{jest.clearAllMocks();api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/admin/verifications'?listing:details}));});

test('verification uses a table with ten rows and fetches the next server page',async()=>{
  api.get.mockImplementation((url,options)=>Promise.resolve({data:options.params.page===1?{data:Array.from({length:10},(_,index)=>({...row,worker_id:index+1,full_name:`Applicant ${index+1}`})),from:1,to:10,total:11,last_page:2,next_page_url:'page2'}:{data:[row],from:11,to:11,total:11,last_page:2,next_page_url:null}}));
  render(<AdminVerificationPanel/>);
  const table=screen.getByRole('table',{name:'Worker profiles and verification documents'});
  await screen.findByText('Applicant 10');
  expect(within(table).getAllByRole('row')).toHaveLength(11);
  fireEvent.click(within(screen.getByRole('navigation',{name:'Worker verification pagination'})).getByRole('button',{name:'Next'}));
  expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();
  await waitFor(()=>expect(api.get).toHaveBeenLastCalledWith('/api/admin/verifications',expect.objectContaining({params:expect.objectContaining({page:2})})));
});

test('Verify opens profile and documents in one modal and submits a single decision',async()=>{
  api.post.mockResolvedValue({data:{message:'Worker profile and documents reviewed successfully.'}});
  render(<AdminVerificationPanel/>);
  fireEvent.click(await screen.findByRole('button',{name:'Verify Alice'}));
  const modal=await screen.findByRole('dialog',{name:'Review Alice'});
  expect(within(modal).getByText('Local electrical services')).toBeInTheDocument();
  expect(within(modal).getByText('Electrical Repair')).toBeInTheDocument();
  expect(within(modal).getByText('Government ID')).toBeInTheDocument();
  fireEvent.change(within(modal).getByLabelText('Decision reason'),{target:{value:'Identity and documents inspected'}});
  fireEvent.click(within(modal).getByRole('button',{name:'Approve documents & verify'}));
  await waitFor(()=>expect(api.post).toHaveBeenCalledWith('/api/admin/verifications/11/review',{verification_status:'Verified',reason:'Identity and documents inspected',review_version:'a'.repeat(64)}));
  expect(await screen.findByRole('status')).toHaveTextContent('Worker profile and documents reviewed successfully.');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.patch).not.toHaveBeenCalled();
});

test('incomplete profiles cannot be approved and closing returns focus to the table action',async()=>{
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/admin/verifications'?listing:{...details,is_complete:false,documents:[]}}));
  render(<AdminVerificationPanel/>);
  const action=await screen.findByRole('button',{name:'Verify Alice'});action.focus();fireEvent.click(action);
  const modal=await screen.findByRole('dialog',{name:'Review Alice'});
  fireEvent.change(within(modal).getByLabelText('Decision reason'),{target:{value:'Profile needs more details'}});
  expect(within(modal).getByRole('button',{name:'Approve documents & verify'})).toBeDisabled();
  expect(within(modal).getByText('No documents uploaded.')).toBeInTheDocument();
  fireEvent.keyDown(document,{key:'Escape'});
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(action).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();
});

test('a changed application requires reloading instead of silently approving stale documents',async()=>{
  api.post.mockRejectedValue({response:{status:409,data:{message:'This application changed. Reload it.'}}});
  render(<AdminVerificationPanel/>);fireEvent.click(await screen.findByRole('button',{name:'Verify Alice'}));
  const modal=await screen.findByRole('dialog',{name:'Review Alice'});
  fireEvent.change(within(modal).getByLabelText('Decision reason'),{target:{value:'Documents were inspected'}});
  fireEvent.click(within(modal).getByRole('button',{name:'Approve documents & verify'}));
  expect(await within(modal).findByRole('alert')).toHaveTextContent('This application changed. Reload it.');
  expect(within(modal).getByRole('button',{name:'Approve documents & verify'})).toBeDisabled();
  expect(within(modal).getByRole('button',{name:'Reload current details'})).toBeEnabled();
});

test('private document previews are fetched only after View is clicked',async()=>{
  const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
  URL.createObjectURL=jest.fn(()=>'blob:private-document');URL.revokeObjectURL=jest.fn();
  try{
    api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/admin/verifications'?listing:url.includes('/download')?new Blob(['%PDF-1.4'],{type:'application/pdf'}):details}));
    const view=render(<AdminVerificationPanel/>);fireEvent.click(await screen.findByRole('button',{name:'Verify Alice'}));
    const modal=await screen.findByRole('dialog',{name:'Review Alice'});
    expect(api.get.mock.calls.some(([url])=>url.includes('/download'))).toBe(false);
    fireEvent.click(within(modal).getByRole('button',{name:'View'}));
    const preview=await within(modal).findByTitle('Government ID preview');
    expect(preview).toHaveAttribute('src','blob:private-document');
    expect(preview).not.toHaveAttribute('sandbox');
    expect(api.get).toHaveBeenCalledWith('/api/documents/1/download',{responseType:'blob'});
    view.unmount();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private-document');
  }finally{URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;}
});
