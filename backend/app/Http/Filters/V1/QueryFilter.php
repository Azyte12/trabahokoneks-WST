<?php

namespace App\Http\Filters\V1;

use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

abstract class QueryFilter
{
    protected Builder $builder;

    /** @var array<string, string> */
    protected array $sortable = [];

    public function __construct(protected Request $request) {}

    public function apply(Builder $builder): Builder
    {
        $rules = $this->rules();
        $values = Validator::make(array_intersect_key($this->request->query(), $rules), $rules)->validate();
        $this->builder = $builder;
        foreach ($values as $name => $value) {
            if ($value !== null && $value !== '') {
                $this->{$name}($value);
            }
        }

        return $this->builder;
    }

    /** @return array<string, list<string|Closure>> */
    abstract protected function rules(): array;

    protected function sort(string $value): void
    {
        $columns = [];
        foreach (explode(',', $value) as $attribute) {
            $attribute = trim($attribute);
            $descending = str_starts_with($attribute, '-');
            $name = $descending ? substr($attribute, 1) : $attribute;
            if (! isset($this->sortable[$name]) || isset($columns[$name])) {
                continue;
            }
            $columns[$name] = true;
            $this->builder->orderBy($this->sortable[$name], $descending ? 'desc' : 'asc');
        }
    }

    protected function dateRangeRule(): Closure
    {
        return static function (string $attribute, mixed $value, Closure $fail): void {
            $dates = explode(',', $value);
            $valid = count($dates) <= 2;
            foreach ($dates as $date) {
                if (! preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)
                    || ! checkdate((int) substr($date, 5, 2), (int) substr($date, 8, 2), (int) substr($date, 0, 4))) {
                    $valid = false;
                }
            }
            if (! $valid || (count($dates) === 2 && $dates[0] > $dates[1])) {
                $fail('The '.$attribute.' filter must be a date or an ordered date range in YYYY-MM-DD format.');
            }
        };
    }

    /** @param list<string> $allowed */
    protected function listRule(array $allowed): Closure
    {
        return static function (string $attribute, mixed $value, Closure $fail) use ($allowed): void {
            if (array_diff(array_map('trim', explode(',', $value)), $allowed) !== []) {
                $fail('The '.$attribute.' filter must contain only: '.implode(', ', $allowed).'.');
            }
        };
    }

    protected function dateRange(string $column, string $value): void
    {
        $dates = explode(',', $value);
        $this->builder->whereDate($column, '>=', $dates[0])->whereDate($column, '<=', $dates[1] ?? $dates[0]);
    }

    protected function text(Builder $builder, string $column, string $value): Builder
    {
        $column = $builder->getQuery()->getGrammar()->wrap($column);
        $pattern = strtr($value, ['!' => '!!', '%' => '!%', '_' => '!_', '*' => '%']);

        return $builder->whereRaw($column." LIKE ? ESCAPE '!'", [$pattern]);
    }
}
