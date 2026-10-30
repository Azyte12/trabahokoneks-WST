<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CommunicationController extends Controller
{
    private function participant(Request $request, int $requestId): object
    {
        abort_unless(in_array($request->user()->role, ['client', 'worker'], true), 403);
        $booking = DB::table('service_requests as sr')
            ->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')
            ->join('worker_profiles as wp', 'wp.worker_id', '=', 'sr.worker_id')
            ->where('sr.request_id', $requestId)->first(['sr.*', 'cp.user_id as client_user_id', 'wp.user_id as worker_user_id']);
        abort_unless($booking, 404);
        abort_unless(in_array((int) $request->user()->user_id, [(int) $booking->client_user_id, (int) $booking->worker_user_id], true), 403);

        return $booking;
    }

    public function conversations(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()->role, ['client', 'worker'], true), 403);
        $latestMessages = DB::table('booking_messages')->select('request_id')->selectRaw('MAX(id) as message_id')->groupBy('request_id');
        $query = DB::table('service_requests as sr')
            ->join('client_profiles as cp', 'cp.client_id', '=', 'sr.client_id')
            ->join('worker_profiles as wp', 'wp.worker_id', '=', 'sr.worker_id')
            ->join('users as cu', 'cu.user_id', '=', 'cp.user_id')
            ->join('users as wu', 'wu.user_id', '=', 'wp.user_id')
            ->leftJoinSub($latestMessages, 'latest_messages', 'latest_messages.request_id', '=', 'sr.request_id')
            ->leftJoin('booking_messages as latest_message', 'latest_message.id', '=', 'latest_messages.message_id');
        $column = $request->user()->role === 'client' ? 'cp.user_id' : 'wp.user_id';

        return response()->json($query->where($column, $request->user()->user_id)
            ->select('sr.request_id', 'sr.status', 'sr.job_description', 'cu.full_name as client_name', 'wu.full_name as worker_name',
                'latest_message.body as last_message', 'latest_message.created_at as last_message_at')
            ->selectRaw('COALESCE(latest_message.created_at, sr.created_at) as last_activity_at')
            ->selectSub($this->messageNotifications($request)->selectRaw('COUNT(*)')->whereColumn('related_request_id', 'sr.request_id'), 'unread_count')
            ->orderByDesc('last_activity_at')->orderByDesc('sr.request_id')->paginate(10))->header('Cache-Control', 'no-store');
    }

    public function messages(Request $request, int $requestId): JsonResponse
    {
        $this->participant($request, $requestId);
        $cutoff = (int) $this->messageNotifications($request)->where('related_request_id', $requestId)->max('notification_id');

        $page = DB::table('booking_messages as m')->join('users as u', 'u.user_id', '=', 'm.sender_id')
            ->where('m.request_id', $requestId)->select('m.id', 'm.body', 'm.created_at', 'u.full_name as sender_name')
            ->orderByDesc('m.id')->paginate(30);

        return response()->json($page->toArray() + ['read_through_notification_id' => $cutoff])->header('Cache-Control', 'no-store');
    }

    /** @return Builder<Notification> */
    private function messageNotifications(Request $request): Builder
    {
        return Notification::query()->where('user_id', $request->user()->user_id)->where('notification_type', 'message')->where('is_read', false);
    }

    public function readMessages(Request $request, int $requestId): JsonResponse
    {
        $this->participant($request, $requestId);
        $data = $request->validate(['through_notification_id' => ['required', 'integer', 'min:0']]);
        $this->messageNotifications($request)->where('related_request_id', $requestId)
            ->where('notification_id', '<=', $data['through_notification_id'])->update(['is_read' => true, 'read_at' => now()]);

        return $this->ok('Conversation marked as read.');
    }

    public function send(Request $request, int $requestId): JsonResponse
    {
        $booking = $this->participant($request, $requestId);
        $data = $request->validate(['body' => ['required', 'string', 'max:3000']]);
        DB::transaction(function () use ($request, $requestId, $booking, $data): void {
            DB::table('booking_messages')->insert([
                'request_id' => $requestId, 'sender_id' => $request->user()->user_id,
                'body' => $data['body'], 'created_at' => now(), 'updated_at' => now(),
            ]);
            $recipient = (int) $booking->client_user_id === (int) $request->user()->user_id ? $booking->worker_user_id : $booking->client_user_id;
            Notification::create([
                'user_id' => $recipient, 'notification_type' => 'message', 'title' => 'New booking message',
                'message' => 'You have a new message for request #'.$requestId.'.', 'related_request_id' => $requestId,
            ]);
        });

        return $this->success('Message sent.', statusCode: 201);
    }

    public function notifications(Request $request): JsonResponse
    {
        $query = Notification::where('user_id', $request->user()->user_id);
        $unread = (clone $query)->where('is_read', false)->count();

        return response()->json($query->orderByDesc('notification_id')->paginate(10)->toArray() + ['unread_count' => $unread])
            ->header('Cache-Control', 'no-store');
    }

    public function markRead(Request $request, int $notificationId): JsonResponse
    {
        $notification = Notification::where('user_id', $request->user()->user_id)->findOrFail($notificationId);
        if (! $notification->is_read) {
            $notification->update(['is_read' => true, 'read_at' => now()]);
        }

        return $this->ok('Notification marked as read.');
    }

    public function readAll(Request $request): JsonResponse
    {
        Notification::where('user_id', $request->user()->user_id)->where('is_read', false)->update(['is_read' => true, 'read_at' => now()]);

        return $this->ok('Notifications marked as read.');
    }
}
