<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class WorkerController extends Controller
{
    public function index(Request $request)
    {
        // Location is the client's default service address, not a hard-coded client location.
        $user = $request->user();
        $client = DB::table('client_profiles')->where('user_id', $user->user_id)->first();
        $location = $client ? DB::table('service_locations')
            ->where('client_id', $client->client_id)
            ->whereNotNull('latitude')->whereNotNull('longitude')
            ->orderByDesc('is_default')->orderBy('location_id')->first() : null;

        // If the client hasn't saved an address, use Bongabong town centre as a *reference*.
        // This does not claim the client's actual whereabouts.
        $originLat = $location ? (float) $location->latitude : 12.75;
        $originLng = $location ? (float) $location->longitude : 121.49;
        $originLabel = $location ? 'Saved service location' : 'Bongabong reference point';

        $weights = DB::table('ranking_settings')->where('is_active', 1)->latest('ranking_setting_id')->first();
        $ratingWeight = (float) ($weights->rating_weight ?? 40);
        $distanceWeight = (float) ($weights->distance_weight ?? 30);
        $jobsWeight = (float) ($weights->completed_jobs_weight ?? 20);
        $experienceWeight = (float) ($weights->experience_weight ?? 10);
        $weightTotal = max(1, $ratingWeight + $distanceWeight + $jobsWeight + $experienceWeight);

        // Aggregate to avoid counting reviews or jobs multiple times after joining skills.
        $workers = DB::table('worker_profiles as wp')
            ->join('users as u', 'u.user_id', '=', 'wp.user_id')
            ->leftJoinSub(
                DB::table('ratings_reviews')->select('worker_id')
                    ->selectRaw('AVG(rating_score) as rating_avg, COUNT(*) as rating_count')
                    ->groupBy('worker_id'),
                'reviews', 'reviews.worker_id', '=', 'wp.worker_id'
            )
            ->leftJoinSub(
                DB::table('service_requests')->where('status', 'Completed')
                    ->select('worker_id')->selectRaw('COUNT(*) as completed_jobs')
                    ->groupBy('worker_id'),
                'jobs', 'jobs.worker_id', '=', 'wp.worker_id'
            )
            ->where('u.role', 'worker')->where('u.account_status', 'active')
            ->select('wp.worker_id', 'u.user_id', 'u.full_name', 'u.profile_photo_path', 'wp.bio',
                'wp.base_rate', 'wp.years_experience', 'wp.verification_status',
                'wp.is_available', 'wp.operating_radius_km', 'wp.latitude', 'wp.longitude',
                'reviews.rating_avg', 'reviews.rating_count', 'jobs.completed_jobs')
            ->get();

        $ids = $workers->pluck('worker_id')->all();
        $skills = DB::table('worker_skills as ws')
            ->join('skill_categories as sc', 'sc.category_id', '=', 'ws.category_id')
            ->whereIn('ws.worker_id', $ids)
            ->where('sc.is_active', 1)
            ->select('ws.worker_id', 'sc.category_id', 'sc.category_name', 'ws.years_experience')
            ->get()->groupBy('worker_id');

        $data = $workers->map(function ($w) use ($request, $skills, $originLat, $originLng,
            $ratingWeight, $distanceWeight, $jobsWeight, $experienceWeight, $weightTotal) {
            $w->skills = $skills->get($w->worker_id, collect())->values();
            $w->avatar_url = $w->profile_photo_path ? route($request->routeIs('api.mobile.v1.*') ? 'api.mobile.v1.profile-photos.show' : 'profile-photos.show', ['user' => $w->user_id, 'v' => substr(hash('sha256', $w->profile_photo_path), 0, 16)]) : null;
            unset($w->profile_photo_path);
            $w->rating_avg = $w->rating_avg === null ? null : round((float) $w->rating_avg, 2);
            $w->rating_count = (int) ($w->rating_count ?? 0);
            $w->completed_jobs = (int) ($w->completed_jobs ?? 0);
            $w->years_experience = (int) ($w->years_experience ?? 0);
            $w->is_available = (bool) $w->is_available;
            $w->latitude = $w->latitude === null ? null : (float) $w->latitude;
            $w->longitude = $w->longitude === null ? null : (float) $w->longitude;
            $w->distance_km = null;

            if ($w->latitude !== null && $w->longitude !== null && abs($w->latitude) <= 90 && abs($w->longitude) <= 180) {
                $rad = M_PI / 180;
                $dlat = ($w->latitude - $originLat) * $rad;
                $dlng = ($w->longitude - $originLng) * $rad;
                $a = sin($dlat / 2) ** 2 + cos($originLat * $rad) * cos($w->latitude * $rad) * sin($dlng / 2) ** 2;
                $w->distance_km = round(6371 * 2 * asin(min(1, sqrt($a))), 2);
            }

            // Scores normalized to 0-100 per factor. Missing data contributes zero.
            // 5/5 rating = 100, 0km distance = 100, 20 jobs = 100, 10 years = 100.
            $ratingScore = $w->rating_avg === null ? 0 : $w->rating_avg / 5 * 100;
            $distanceScore = $w->distance_km === null ? 0 : max(0, (1 - $w->distance_km / 30) * 100);
            $jobsScore = min(100, $w->completed_jobs / 20 * 100);
            $experienceScore = min(100, $w->years_experience / 10 * 100);
            $w->ranking_score = round(($ratingScore * $ratingWeight
                + $distanceScore * $distanceWeight
                + $jobsScore * $jobsWeight
                + $experienceScore * $experienceWeight) / $weightTotal, 1);

            return $w;
        })->sort(function ($a, $b) {
            return ($b->ranking_score <=> $a->ranking_score)
                ?: strcmp($a->full_name, $b->full_name);
        })->values();

        return response()->json([
            'data' => $data,
            'total' => $data->count(),
            'origin' => ['latitude' => $originLat, 'longitude' => $originLng, 'label' => $originLabel],
            'ranking' => ['rating_weight' => $ratingWeight, 'distance_weight' => $distanceWeight,
                'completed_jobs_weight' => $jobsWeight, 'experience_weight' => $experienceWeight,
                'notes' => 'Unrated, missing-location, or missing-history factors score zero. Distance score reaches zero at 30 km.'],
        ]);
    }
}
