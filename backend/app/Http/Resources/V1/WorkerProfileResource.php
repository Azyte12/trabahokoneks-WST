<?php

namespace App\Http\Resources\V1;

use App\Models\WorkerProfile;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin WorkerProfile */
class WorkerProfileResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $detail = $request->routeIs('api.v1.worker-profiles.show', 'api.v1.auth.me');

        return [
            'worker_id' => (int) $this->worker_id,
            'user_id' => (int) $this->user_id,
            'full_name' => $this->user_full_name,
            'base_rate' => $this->base_rate,
            'years_experience' => $this->years_experience,
            'verification_status' => $this->verification_status,
            'is_available' => (bool) $this->is_available,
            'bio' => $this->when($detail, $this->bio),
            $this->mergeWhen($detail, [
                'operating_radius_km' => $this->operating_radius_km,
                'latitude' => $this->latitude,
                'longitude' => $this->longitude,
            ]),
            $this->mergeWhen($detail && $request->user()->role === 'admin', [
                'created_at' => $this->created_at,
                'updated_at' => $this->updated_at,
            ]),
            'links' => ['self' => route('api.v1.worker-profiles.show', ['workerProfile' => $this->worker_id])],
            'user' => new WorkerUserResource($this->whenLoaded('user')),
            'skills' => SkillCategoryResource::collection($this->whenLoaded('skillCategories')),
        ];
    }
}
