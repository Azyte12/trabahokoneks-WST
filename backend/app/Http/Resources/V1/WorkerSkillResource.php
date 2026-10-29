<?php

namespace App\Http\Resources\V1;

use App\Models\WorkerSkill;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin WorkerSkill */
class WorkerSkillResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return ['worker_skill_id' => (int) $this->worker_skill_id, 'worker_id' => (int) $this->worker_id,
            'category_id' => (int) $this->category_id, 'years_experience' => $this->years_experience];
    }
}
