<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class AccountPaymentController extends Controller
{
    public function profile(Request $request)
    {
        $user = $request->user();
        $worker = $user->role === 'worker' ? DB::table('worker_profiles')
            ->where('user_id', $user->user_id)->first(['bio','base_rate','operating_radius_km','is_available','years_experience','verification_status']) : null;
        return response()->json(['user' => [
            'user_id'=>$user->user_id,'full_name'=>$user->full_name,'email'=>$user->email,
            'contact_number'=>$user->contact_number,'role'=>$user->role
        ],'worker'=>$worker]);
    }

    public function updateProfile(Request $request)
    {
        $user = $request->user();
        $data=$request->validate([
            'full_name'=>['required','string','max:150'],
            'contact_number'=>['nullable','string','max:30'],
            'bio'=>['nullable','string','max:2000'],
            'base_rate'=>['nullable','numeric','min:0','max:1000000'],
            'operating_radius_km'=>['nullable','numeric','min:1','max:200'],
        ]);
        DB::transaction(function () use ($user,$data) {
            DB::table('users')->where('user_id',$user->user_id)->update([
                'full_name'=>$data['full_name'],'contact_number'=>$data['contact_number']??null,
                'updated_at'=>now(),
            ]);
            if ($user->role==='worker') {
                $fields=[];
                foreach (['bio','base_rate','operating_radius_km'] as $field) {
                    if (array_key_exists($field,$data)) $fields[$field]=$data[$field];
                }
                if ($fields) DB::table('worker_profiles')->where('user_id',$user->user_id)
                    ->update($fields+['updated_at'=>now()]);
            }
        });
        return response()->json(['message'=>'Profile updated']);
    }

    public function clientPayments(Request $request)
    {
        abort_unless($request->user()->role==='client',403);
        $clientId=DB::table('client_profiles')->where('user_id',$request->user()->user_id)->value('client_id');
        abort_unless($clientId,422,'Client profile missing.');
        return DB::table('service_requests as sr')
            ->leftJoin('payments as p','p.request_id','=','sr.request_id')
            ->where('sr.client_id',$clientId)
            ->select('sr.request_id','sr.status as request_status','sr.total_amount as quoted_base_rate',
                'p.payment_id','p.payment_method','p.payment_provider','p.amount','p.currency',
                'p.payment_status','p.paid_at')
            ->orderByDesc('sr.created_at')->paginate(20);
    }

    public function workerPayments(Request $request)
    {
        abort_unless($request->user()->role==='worker',403);
        $workerId=DB::table('worker_profiles')->where('user_id',$request->user()->user_id)->value('worker_id');
        abort_unless($workerId,422,'Worker profile missing.');
        return DB::table('service_requests as sr')
            ->leftJoin('payments as p','p.request_id','=','sr.request_id')
            ->where('sr.worker_id',$workerId)
            ->select('sr.request_id','sr.status as request_status','sr.total_amount as quoted_base_rate',
                'p.payment_id','p.payment_method','p.payment_provider','p.amount','p.currency',
                'p.payment_status','p.paid_at')
            ->orderByDesc('sr.created_at')->paginate(20);
    }

    public function adminDocuments(Request $request)
    {
        abort_unless($request->user()->role==='admin',403);
        // Only document metadata. Private file access must be separately authorized.
        return DB::table('worker_documents as wd')
            ->join('worker_profiles as wp','wp.worker_id','=','wd.worker_id')
            ->join('users as u','u.user_id','=','wp.user_id')
            ->select('wd.document_id','wd.worker_id','wd.document_type','wd.review_status',
                'wd.reviewed_at','wd.created_at','u.full_name as worker_name')
            ->orderByDesc('wd.created_at')->paginate(20);
    }
}
