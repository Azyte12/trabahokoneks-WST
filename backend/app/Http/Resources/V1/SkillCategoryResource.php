<?php

namespace App\Http\Resources\V1;

use App\Models\SkillCategory;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin SkillCategory */
class SkillCategoryResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'category_id' => (int) $this->category_id,
            'category_name' => $this->category_name,
            'description' => $this->description,
            'is_active' => (bool) $this->is_active,
        ];
    }
}
