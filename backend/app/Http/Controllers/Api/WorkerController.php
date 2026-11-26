<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\WorkerMlRecommender;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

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

        // Automatic ranking weights (Admin manual ranking configuration removed).
        $ratingWeight = 40.0;
        $distanceWeight = 30.0;
        $jobsWeight = 20.0;
        $experienceWeight = 10.0;
        $weightTotal = 100.0;

        // Aggregate to avoid counting reviews or jobs multiple times after joining skills.
        $hasSubCols = Schema::hasColumn('users', 'subscription_plan');
        $selectCols = [
            'wp.worker_id', 'u.user_id', 'u.full_name', 'u.profile_photo_path', 'wp.bio',
            'wp.base_rate', 'wp.years_experience', 'wp.verification_status',
            'wp.is_available', 'wp.operating_radius_km', 'wp.latitude', 'wp.longitude',
            'reviews.rating_avg', 'reviews.rating_count', 'jobs.completed_jobs',
        ];
        if ($hasSubCols) {
            $selectCols[] = 'u.subscription_plan';
            $selectCols[] = 'u.subscription_expires_at';
        }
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
            ->select(...$selectCols)
            ->get();

        $ids = $workers->pluck('worker_id')->all();
        $skills = DB::table('worker_skills as ws')
            ->join('skill_categories as sc', 'sc.category_id', '=', 'ws.category_id')
            ->whereIn('ws.worker_id', $ids)
            ->where('sc.is_active', 1)
            ->select('ws.worker_id', 'sc.category_id', 'sc.category_name', 'ws.years_experience')
            ->get()->groupBy('worker_id');

        $categoryStats = DB::table('service_requests as sr')
            ->leftJoin('ratings_reviews as rr', 'rr.request_id', '=', 'sr.request_id')
            ->whereIn('sr.worker_id', $ids)
            ->where('sr.status', 'Completed')
            ->groupBy('sr.worker_id', 'sr.category_id')
            ->select(
                'sr.worker_id',
                'sr.category_id',
                DB::raw('COUNT(DISTINCT sr.request_id) as completed_jobs'),
                DB::raw('AVG(rr.rating_score) as rating_avg'),
                DB::raw('COUNT(rr.review_id) as rating_count')
            )
            ->get()
            ->keyBy(fn ($row) => $row->worker_id.':'.$row->category_id);

        $approvedDocuments = DB::table('worker_documents')
            ->whereIn('worker_id', $ids)
            ->where('review_status', 'Approved')
            ->select('worker_id', 'document_type')
            ->get()->groupBy('worker_id');

        $workerReviews = DB::table('ratings_reviews as rr')
            ->join('service_requests as sr', 'sr.request_id', '=', 'rr.request_id')
            ->join('skill_categories as sc', 'sc.category_id', '=', 'sr.category_id')
            ->whereIn('rr.worker_id', $ids)
            ->select(
                'rr.worker_id',
                'rr.rating_score',
                'rr.review_comment',
                'rr.created_at',
                'sr.category_id',
                'sr.job_description',
                'sc.category_name'
            )
            ->orderByDesc('rr.review_id')
            ->get()
            ->groupBy('worker_id');

        $globalPriorMean = (float) (DB::table('ratings_reviews')->avg('rating_score') ?: 4.35);

        $data = $workers->map(function ($w) use ($request, $skills, $categoryStats, $approvedDocuments, $workerReviews, $globalPriorMean, $originLat, $originLng,
            $ratingWeight, $distanceWeight, $jobsWeight, $experienceWeight, $weightTotal) {
            $w->skills = $skills->get($w->worker_id, collect())->map(function ($skill) use ($w, $categoryStats) {
                $stat = $categoryStats->get($w->worker_id.':'.$skill->category_id);
                $skill->completed_jobs = (int) ($stat->completed_jobs ?? 0);
                $skill->rating_avg = ($stat && $stat->rating_avg !== null) ? round((float) $stat->rating_avg, 2) : null;
                $skill->rating_count = (int) ($stat->rating_count ?? 0);

                return $skill;
            })->values();
            $w->subscription_plan = SubscriptionController::isPro($w) ? 'pro' : 'free';
            unset($w->subscription_expires_at);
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

            // Workers must be verified and approved by an Admin before any ranking is calculated.
            if ($w->verification_status !== 'Verified') {
                $w->background_check_score = null;
                $w->starting_rank_applied = false;
                $w->ranking_score = null;
                $w->ml_profile = null;

                return $w;
            }

            // Train ML recommendation profile from historical client reviews, feedback sentiment, and job history.
            $reviewsForWorker = $workerReviews->get($w->worker_id, collect());
            $w->ml_profile = WorkerMlRecommender::trainWorkerProfile($reviewsForWorker, $globalPriorMean);

            // Background check score (65–100) gives newly verified workers a fair starting rank.
            $docTypes = $approvedDocuments->get($w->worker_id, collect())->pluck('document_type')->all();
            $bgScore = 65.0;
            if (in_array('Background clearance', $docTypes, true)) {
                $bgScore += 15.0;
            }
            if (in_array('Training certificate', $docTypes, true)) {
                $bgScore += 10.0;
            }
            if (in_array('Other supporting document', $docTypes, true)) {
                $bgScore += 5.0;
            }
            $bgScore += min(10.0, $w->years_experience * 2.0);
            $w->background_check_score = round(min(100.0, $bgScore), 1);
            $w->starting_rank_applied = $w->rating_count === 0;

            // Blended rating score: new workers start with their background check score;
            // as client reviews arrive, actual ratings blend with and overtake the initial background score.
            $rawRatingScore = $w->rating_avg === null ? null : ($w->rating_avg / 5) * 100;
            $ratingScore = $rawRatingScore === null
                ? $w->background_check_score
                : (($w->background_check_score * 2) + ($rawRatingScore * $w->rating_count)) / (2 + $w->rating_count);

            $distanceScore = $w->distance_km === null ? 0 : max(0, (1 - $w->distance_km / 30) * 100);
            $jobsScore = min(100, ($w->background_check_score * 0.5) + ($w->completed_jobs / 20 * 100));
            $experienceScore = min(100, max($w->background_check_score * 0.5, $w->years_experience / 10 * 100));
            $w->ranking_score = round(($ratingScore * $ratingWeight
                + $distanceScore * $distanceWeight
                + $jobsScore * $jobsWeight
                + $experienceScore * $experienceWeight) / $weightTotal, 1);

            return $w;
        })->sort(function ($a, $b) {
            return (($b->ranking_score !== null) <=> ($a->ranking_score !== null))
                ?: ($b->ranking_score <=> $a->ranking_score)
                ?: strcmp($a->full_name, $b->full_name);
        })->values();

        return response()->json([
            'data' => $data,
            'total' => $data->count(),
            'origin' => ['latitude' => $originLat, 'longitude' => $originLng, 'label' => $originLabel],
            'ranking' => ['mode' => 'automatic', 'rating_weight' => $ratingWeight, 'distance_weight' => $distanceWeight,
                'completed_jobs_weight' => $jobsWeight, 'experience_weight' => $experienceWeight,
                'notes' => 'Ranking is automatic after Admin verification. Newly verified workers receive a background-check starting rank until client reviews accumulate.'],
        ]);
    }
}
